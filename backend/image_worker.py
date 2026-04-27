from __future__ import annotations

import io
import os
import time
import logging
import base64
import secrets
import hashlib
import hmac
import json
import re
import math
import random
from urllib.parse import quote_plus
from uuid import uuid4
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from collections import defaultdict, deque
from threading import Lock

import httpx
import torch
import jwt
from dotenv import load_dotenv
from diffusers import AutoPipelineForInpainting, AutoPipelineForText2Image, EulerDiscreteScheduler
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from PIL import Image
from PIL import ImageDraw

try:
    from .exporter import export_cbz, export_pdf
    from .layout_engine import find_bubble_coordinates
    from .omost_engine import generate_omost_plan
    from .orchestrator import generate_story
    from .storydiffusion_csa import patch_unet_attention_with_consistency
    from .tuning_profiles import resolve_consistency_strength, resolve_style_profile
except ImportError:
    from exporter import export_cbz, export_pdf
    from layout_engine import find_bubble_coordinates
    from omost_engine import generate_omost_plan
    from orchestrator import generate_story
    from storydiffusion_csa import patch_unet_attention_with_consistency
    from tuning_profiles import resolve_consistency_strength, resolve_style_profile


load_dotenv(Path(__file__).resolve().parents[1] / ".env")
logger = logging.getLogger(__name__)


class GenerateImageRequest(BaseModel):
    prompt: str
    negative_prompt: str = ""
    width: int = 1024
    height: int = 1024
    num_inference_steps: int = 8
    guidance_scale: float = 2.0
    seed: int | None = None
    reference_image_paths: list[str] = Field(default_factory=list)
    composition_hints: dict[str, Any] = Field(default_factory=dict)
    style_profile: str = "mythic"
    consistency_profile: str = "standard"
    genre_hint: str | None = None
    image_model: str | None = None


class InpaintRequest(BaseModel):
    image_path: str
    prompt: str
    mask_rect: dict[str, int] = Field(default_factory=dict)
    mask_image_path: str | None = None
    negative_prompt: str = ""
    guidance_scale: float = 4.0
    num_inference_steps: int = 25
    seed: int | None = None


class LayoutRequest(BaseModel):
    image_path: str
    speaker_face_index: int = 0


class StoryRequest(BaseModel):
    prompt: str
    style_profile: str = "mythic"
    consistency_profile: str = "standard"
    max_panels: int = 0
    image_model: str | None = None


class ExportRequest(BaseModel):
    image_paths: list[str]
    output_name: str = "folklore_story"
    metadata: dict[str, Any] = Field(default_factory=dict)


class UploadMaskRequest(BaseModel):
    image_base64: str


class AuthTokenRequest(BaseModel):
    username: str
    password: str


class AuthRegisterRequest(BaseModel):
    username: str
    password: str


class AuthRefreshRequest(BaseModel):
    refresh_token: str


class AuthTokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    role: str
    token_type: str = "bearer"
    expires_at: int


class GenerateImageResponse(BaseModel):
    image_path: str
    image_url: str
    width: int
    height: int
    seed: int
    generation_provider: str | None = None
    generation_notice: str | None = None


class StoryboardResponse(BaseModel):
    script: dict[str, Any]
    visual_style: str
    panels: list[dict[str, Any]]


class StoryDiffusionAdapter:
    """Adapter layer for StoryDiffusion-style consistency hooks."""

    def __init__(self) -> None:
        self.enabled = True

    def inject_consistent_self_attention(
        self,
        pipe: AutoPipelineForText2Image,
        reference_images: list[Image.Image],
        consistency_strength: float,
    ) -> AutoPipelineForText2Image:
        if not self.enabled:
            return pipe

        patch_unet_attention_with_consistency(pipe.unet, reference_images, strength=consistency_strength)
        return pipe


class SDXLWorker:
    def __init__(self) -> None:
        self.hf_token = os.getenv("HF_TOKEN")
        self.model_id = os.getenv("SDXL_MODEL_ID", "stabilityai/stable-diffusion-xl-base-1.0")
        self.hf_fallback_model = os.getenv("HF_FALLBACK_MODEL", "stabilityai/stable-diffusion-xl-base-1.0")
        self.replicate_api_token = os.getenv("REPLICATE_API_TOKEN", "").strip()
        self.replicate_model = os.getenv("REPLICATE_MODEL", "black-forest-labs/flux-schnell").strip()
        self.replicate_model_version = os.getenv("REPLICATE_MODEL_VERSION", "").strip()
        self.replicate_timeout_seconds = int(os.getenv("REPLICATE_TIMEOUT_SECONDS", "180"))
        self.together_api_key = os.getenv("TOGETHER_API_KEY", "").strip()
        self.together_image_model = os.getenv("TOGETHER_IMAGE_MODEL", "google/flash-image-2.5").strip()
        self.lightning_lora = os.getenv(
            "SDXL_LIGHTNING_LORA",
            "ByteDance/SDXL-Lightning",
        )
        self.backend_base_url = os.getenv("BACKEND_BASE_URL", "http://localhost:8000").rstrip("/")
        self.output_dir = Path("generated")
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.fast_free_mode = os.getenv("FAST_FREE_MODE", "true").strip().lower() in {"1", "true", "yes"}
        self.fast_image_width = int(os.getenv("FAST_IMAGE_WIDTH", "896"))
        self.fast_image_height = int(os.getenv("FAST_IMAGE_HEIGHT", "512"))
        self.fast_renderer_version = "v4"

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.dtype = torch.float16 if self.device == "cuda" else torch.float32
        self.pipeline = None if self.fast_free_mode else self._load_pipeline()
        self.inpaint_pipeline = None if self.fast_free_mode else self._load_inpaint_pipeline()
        self.storydiffusion = StoryDiffusionAdapter()

    def _public_asset_url(self, file_path: Path) -> str:
        return f"{self.backend_base_url}/assets/generated/{file_path.name}"

    @staticmethod
    def _lerp_color(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
        return (
            int(a[0] + (b[0] - a[0]) * t),
            int(a[1] + (b[1] - a[1]) * t),
            int(a[2] + (b[2] - a[2]) * t),
        )

    @staticmethod
    def _clip_text(text: str, max_len: int = 64) -> str:
        cleaned = " ".join(text.split())
        if len(cleaned) <= max_len:
            return cleaned
        return cleaned[: max_len - 3].rstrip() + "..."

    def _draw_halftone(self, draw: ImageDraw.ImageDraw, width: int, height: int, rng: random.Random, area: tuple[int, int, int, int]) -> None:
        x1, y1, x2, y2 = area
        spacing = 20
        for y in range(y1, y2, spacing):
            for x in range(x1, x2, spacing):
                # Keep dots sparse so the art remains readable.
                if rng.random() < 0.62:
                    continue
                jitter_x = rng.randint(-2, 2)
                jitter_y = rng.randint(-2, 2)
                radius = rng.randint(1, 3)
                alpha = rng.randint(24, 52)
                draw.ellipse(
                    (x + jitter_x - radius, y + jitter_y - radius, x + jitter_x + radius, y + jitter_y + radius),
                    fill=(0, 0, 0, alpha),
                )

    @staticmethod
    def _panel_stage_from_prompt(prompt: str) -> str:
        lowered = prompt.lower()
        if any(token in lowered for token in ["rising", "chase", "climb", "run"]):
            return "rising"
        if any(token in lowered for token in ["turning", "decisive", "reveal", "ambush"]):
            return "turning"
        if any(token in lowered for token in ["resolution", "victory", "aftermath", "ending"]):
            return "resolution"
        return "default"

    def _draw_monkey(self, draw: ImageDraw.ImageDraw, cx: int, cy: int, scale: float) -> None:
        body_w = int(84 * scale)
        body_h = int(112 * scale)
        head_r = int(32 * scale)
        arm_w = int(22 * scale)

        # Body + head + ears.
        draw.ellipse((cx - body_w // 2, cy - body_h, cx + body_w // 2, cy), fill=(110, 69, 40, 255), outline=(18, 12, 10, 255), width=4)
        draw.ellipse((cx - head_r, cy - body_h - head_r * 2 + 14, cx + head_r, cy - body_h + 14), fill=(122, 79, 46, 255), outline=(18, 12, 10, 255), width=4)
        draw.ellipse((cx - head_r - 20, cy - body_h - 42, cx - head_r + 6, cy - body_h - 16), fill=(122, 79, 46, 255), outline=(18, 12, 10, 255), width=3)
        draw.ellipse((cx + head_r - 6, cy - body_h - 42, cx + head_r + 20, cy - body_h - 16), fill=(122, 79, 46, 255), outline=(18, 12, 10, 255), width=3)

        # Face mask + eyes.
        draw.ellipse((cx - 18, cy - body_h - 44, cx + 18, cy - body_h - 10), fill=(225, 191, 151, 255), outline=(18, 12, 10, 255), width=2)
        draw.ellipse((cx - 10, cy - body_h - 36, cx - 4, cy - body_h - 30), fill=(14, 10, 10, 255))
        draw.ellipse((cx + 4, cy - body_h - 36, cx + 10, cy - body_h - 30), fill=(14, 10, 10, 255))

        # Arms climbing a branch.
        draw.rounded_rectangle((cx - body_w // 2 - arm_w, cy - body_h + 24, cx - body_w // 2 + 4, cy - body_h + 80), radius=8, fill=(110, 69, 40, 255), outline=(18, 12, 10, 255), width=3)
        draw.rounded_rectangle((cx + body_w // 2 - 4, cy - body_h + 10, cx + body_w // 2 + arm_w, cy - body_h + 62), radius=8, fill=(110, 69, 40, 255), outline=(18, 12, 10, 255), width=3)

        # Tail curl.
        draw.arc((cx + body_w // 2 - 18, cy - 64, cx + body_w + 64, cy + 40), start=200, end=30, fill=(52, 32, 20, 255), width=6)

    def _draw_robot(self, draw: ImageDraw.ImageDraw, cx: int, cy: int, scale: float) -> None:
        body_w = int(82 * scale)
        body_h = int(104 * scale)
        head_w = int(58 * scale)
        head_h = int(42 * scale)
        draw.rounded_rectangle((cx - body_w // 2, cy - body_h, cx + body_w // 2, cy), radius=10, fill=(112, 130, 148, 255), outline=(16, 18, 22, 255), width=4)
        draw.rounded_rectangle((cx - head_w // 2, cy - body_h - head_h - 8, cx + head_w // 2, cy - body_h - 8), radius=8, fill=(126, 144, 163, 255), outline=(16, 18, 22, 255), width=3)
        draw.rectangle((cx - 16, cy - body_h + 16, cx + 16, cy - body_h + 34), fill=(72, 220, 198, 255), outline=(16, 18, 22, 255), width=2)
        draw.line((cx - body_w // 2 - 18, cy - body_h + 28, cx - body_w // 2, cy - body_h + 28), fill=(16, 18, 22, 255), width=4)
        draw.line((cx + body_w // 2, cy - body_h + 28, cx + body_w // 2 + 18, cy - body_h + 28), fill=(16, 18, 22, 255), width=4)
        draw.ellipse((cx - 18, cy - body_h - head_h + 6, cx - 8, cy - body_h - head_h + 16), fill=(16, 24, 32, 255))
        draw.ellipse((cx + 8, cy - body_h - head_h + 6, cx + 18, cy - body_h - head_h + 16), fill=(16, 24, 32, 255))

    def _draw_detective(self, draw: ImageDraw.ImageDraw, cx: int, cy: int, scale: float) -> None:
        body_w = int(86 * scale)
        body_h = int(112 * scale)
        head_r = int(24 * scale)
        draw.ellipse((cx - body_w // 2, cy - body_h, cx + body_w // 2, cy), fill=(132, 96, 62, 255), outline=(20, 14, 10, 255), width=4)
        draw.ellipse((cx - head_r, cy - body_h - 46, cx + head_r, cy - body_h + 2), fill=(222, 186, 148, 255), outline=(20, 14, 10, 255), width=3)
        draw.polygon(
            [(cx - 40, cy - body_h - 20), (cx + 40, cy - body_h - 20), (cx + 24, cy - body_h - 36), (cx - 24, cy - body_h - 36)],
            fill=(56, 40, 28, 255),
            outline=(20, 14, 10, 255),
        )
        draw.rectangle((cx - 36, cy - body_h + 28, cx + 36, cy - body_h + 42), fill=(78, 54, 34, 255), outline=(20, 14, 10, 255), width=2)

    def _draw_hero(self, draw: ImageDraw.ImageDraw, cx: int, cy: int, scale: float) -> None:
        body_w = int(80 * scale)
        body_h = int(106 * scale)
        head_r = int(22 * scale)
        draw.ellipse((cx - body_w // 2, cy - body_h, cx + body_w // 2, cy), fill=(118, 84, 60, 255), outline=(20, 14, 10, 255), width=4)
        draw.ellipse((cx - head_r, cy - body_h - 44, cx + head_r, cy - body_h), fill=(214, 176, 142, 255), outline=(20, 14, 10, 255), width=3)
        draw.polygon(
            [(cx + 12, cy - body_h + 16), (cx + 62, cy - body_h + 46), (cx + 18, cy - body_h + 70)],
            fill=(204, 56, 44, 230),
            outline=(20, 14, 10, 255),
        )

    @staticmethod
    def _infer_actor(prompt: str) -> str:
        lowered = prompt.lower()
        if "monkey" in lowered or "ape" in lowered:
            return "monkey"
        if "robot" in lowered or "android" in lowered or "cyborg" in lowered:
            return "robot"
        if "detective" in lowered or "noir" in lowered:
            return "detective"
        return "hero"

    def _draw_actor(self, draw: ImageDraw.ImageDraw, actor: str, cx: int, cy: int, scale: float) -> None:
        if actor == "monkey":
            self._draw_monkey(draw, cx, cy, scale)
        elif actor == "robot":
            self._draw_robot(draw, cx, cy, scale)
        elif actor == "detective":
            self._draw_detective(draw, cx, cy, scale)
        else:
            self._draw_hero(draw, cx, cy, scale)

    @staticmethod
    def _actor_name(actor: str) -> str:
        if actor == "monkey":
            return "Miko"
        if actor == "robot":
            return "Unit-7"
        if actor == "detective":
            return "Detective Vale"
        return "The hero"

    def _draw_action_lines(self, draw: ImageDraw.ImageDraw, x: int, y: int, count: int, rng: random.Random) -> None:
        for i in range(count):
            angle = -1.35 + i * (2.7 / max(1, count - 1))
            length = rng.randint(24, 52)
            x2 = int(x + math.cos(angle) * length)
            y2 = int(y + math.sin(angle) * length)
            draw.line((x, y, x2, y2), fill=(20, 14, 10, 210), width=2)

    def _draw_comic_scene(self, draw: ImageDraw.ImageDraw, req: GenerateImageRequest, width: int, height: int, rng: random.Random) -> None:
        lowered = req.prompt.lower()
        panel_stage = self._panel_stage_from_prompt(req.prompt)
        actor = self._infer_actor(req.prompt)
        actor_name = self._actor_name(actor)

        if "jungle" in lowered or "forest" in lowered:
            sky_top = (151, 218, 142)
            sky_bottom = (80, 164, 92)
            ground = (62, 112, 48)
            accent = (242, 184, 62)
        elif "space" in lowered or "planet" in lowered:
            sky_top = (38, 45, 94)
            sky_bottom = (17, 16, 38)
            ground = (48, 50, 79)
            accent = (244, 223, 126)
        else:
            sky_top = (244, 206, 139)
            sky_bottom = (224, 146, 85)
            ground = (126, 92, 57)
            accent = (248, 203, 95)

        for y in range(height):
            t = y / max(1, height - 1)
            color = self._lerp_color(sky_top, sky_bottom, t)
            draw.line((0, y, width, y), fill=(*color, 255))

        horizon = int(height * 0.68)
        draw.rectangle((0, horizon, width, height), fill=(*ground, 255))

        sun_r = max(32, min(width, height) // 10)
        sun_x = int(width * 0.82)
        sun_y = int(height * 0.2)
        draw.ellipse((sun_x - sun_r, sun_y - sun_r, sun_x + sun_r, sun_y + sun_r), fill=(*accent, 240), outline=(25, 20, 12, 255), width=3)
        for ray in range(12):
            a = ray * (math.pi * 2 / 12)
            r1 = sun_r + 8
            r2 = sun_r + 28
            draw.line(
                (
                    int(sun_x + math.cos(a) * r1),
                    int(sun_y + math.sin(a) * r1),
                    int(sun_x + math.cos(a) * r2),
                    int(sun_y + math.sin(a) * r2),
                ),
                fill=(36, 24, 12, 180),
                width=2,
            )

        # Trees and depth layers.
        tree_count = 8 if ("jungle" in lowered or "forest" in lowered) else 5
        for idx in range(tree_count):
            tx = int((idx + 0.7) * width / (tree_count + 1)) + rng.randint(-18, 18)
            trunk_w = rng.randint(12, 20)
            trunk_h = rng.randint(int(height * 0.18), int(height * 0.36))
            base_y = horizon + rng.randint(0, 12)
            draw.rectangle((tx - trunk_w // 2, base_y - trunk_h, tx + trunk_w // 2, base_y), fill=(72, 44, 26, 255), outline=(20, 14, 10, 255), width=2)
            crown_r = rng.randint(28, 48)
            crown_y = base_y - trunk_h
            draw.ellipse((tx - crown_r, crown_y - crown_r, tx + crown_r, crown_y + crown_r), fill=(41, 118, 53, 230), outline=(20, 14, 10, 255), width=2)

        # Stage-specific composition for stronger comic storytelling.
        if panel_stage == "rising":
            cx = int(width * 0.4)
            cy = int(height * 0.67)
            self._draw_actor(draw, actor, cx, cy, 1.0)
            trunk_x = int(width * 0.47)
            draw.rounded_rectangle((trunk_x - 14, int(height * 0.28), trunk_x + 14, horizon + 6), radius=8, fill=(83, 51, 29, 255), outline=(18, 12, 10, 255), width=3)
            draw.rounded_rectangle((cx - 26, cy - 86, trunk_x + 120, cy - 70), radius=8, fill=(76, 47, 27, 255), outline=(18, 12, 10, 255), width=3)
            self._draw_action_lines(draw, cx + 12, cy - 58, 8, rng)
            narrative = f"{actor_name} pushes forward under pressure."
        elif panel_stage == "turning":
            cx = int(width * 0.58)
            cy = int(height * 0.58)
            self._draw_actor(draw, actor, cx, cy, 0.96)
            draw.rounded_rectangle((cx - 120, cy - 80, cx + 132, cy - 62), radius=10, fill=(78, 50, 30, 255), outline=(18, 12, 10, 255), width=3)
            self._draw_action_lines(draw, cx + 18, cy - 70, 9, rng)
            narrative = f"{actor_name} reaches the decisive moment."
        elif panel_stage == "resolution":
            cx = int(width * 0.64)
            cy = int(height * 0.52)
            self._draw_actor(draw, actor, cx, cy, 0.9)
            draw.rounded_rectangle((cx - 144, cy - 88, cx + 160, cy - 70), radius=10, fill=(86, 54, 33, 255), outline=(18, 12, 10, 255), width=3)
            for ray in range(24):
                a = ray * (math.pi * 2 / 24)
                r1 = sun_r + 12
                r2 = sun_r + 48
                draw.line(
                    (
                        int(sun_x + math.cos(a) * r1),
                        int(sun_y + math.sin(a) * r1),
                        int(sun_x + math.cos(a) * r2),
                        int(sun_y + math.sin(a) * r2),
                    ),
                    fill=(33, 22, 12, 180),
                    width=2,
                )
            narrative = f"{actor_name} earns a hard-won resolution."
        else:
            cx = int(width * 0.33)
            cy = int(height * 0.68)
            self._draw_actor(draw, actor, cx, cy, 1.0)
            self._draw_action_lines(draw, cx + 6, cy - 54, 7, rng)
            narrative = f"{actor_name} begins a risky mission."

        # Intentionally keep text out of generated art; UI adds dialogue bubbles when needed.

    def _generate_fast_placeholder(self, req: GenerateImageRequest, seed: int) -> GenerateImageResponse:
        width = max(384, min(1280, self.fast_image_width))
        height = max(384, min(1280, self.fast_image_height))

        rng = random.Random(seed)
        image = Image.new("RGBA", (width, height), "#f6ecd2")
        draw = ImageDraw.Draw(image, "RGBA")

        self._draw_comic_scene(draw, req, width, height, rng)
        self._draw_halftone(draw, width, height, rng, (40, 86, width - 40, height - 48))

        draw.rectangle((14, 14, width - 14, height - 14), outline=(23, 17, 13, 255), width=8)
        draw.rectangle((34, 34, width - 34, height - 34), outline=(23, 17, 13, 220), width=3)

        output_path = self.output_dir / f"panel_{self.fast_renderer_version}_fast_{seed}.png"
        image.convert("RGB").save(output_path)
        return GenerateImageResponse(
            image_path=str(output_path.resolve()),
            image_url=self._public_asset_url(output_path),
            width=image.width,
            height=image.height,
            seed=seed,
            generation_provider="placeholder",
        )

    def _generate_via_pollinations(self, req: GenerateImageRequest, seed: int) -> GenerateImageResponse:
        style_profile = resolve_style_profile(req.style_profile)
        final_prompt, _ = self._build_enhanced_prompts(req, style_profile.negative_prompt_suffix)
        encoded_prompt = quote_plus(final_prompt)
        width = max(512, min(1280, req.width))
        height = max(512, min(1280, req.height))
        endpoint = (
            f"https://image.pollinations.ai/prompt/{encoded_prompt}"
            f"?width={width}&height={height}&seed={seed}&nologo=true&model=flux"
        )

        response = httpx.get(endpoint, timeout=90)
        if response.status_code >= 400:
            raise RuntimeError(f"pollinations generation failed: {response.status_code}")

        output_path = self.output_dir / f"panel_{self.fast_renderer_version}_poll_{seed}.png"
        output_path.write_bytes(response.content)
        image = Image.open(output_path).convert("RGB")
        image.save(output_path)

        return GenerateImageResponse(
            image_path=str(output_path.resolve()),
            image_url=self._public_asset_url(output_path),
            width=image.width,
            height=image.height,
            seed=seed,
            generation_provider="pollinations",
        )

    def _generate_via_together_repo_model(self, req: GenerateImageRequest, seed: int) -> GenerateImageResponse:
        if not self.together_api_key:
            raise RuntimeError("Together API is not configured")

        style_profile = resolve_style_profile(req.style_profile)
        final_prompt, final_negative_prompt = self._build_enhanced_prompts(req, style_profile.negative_prompt_suffix)

        width = max(512, min(1280, req.width))
        height = max(512, min(1280, req.height))

        payload = {
            "model": self.together_image_model,
            "prompt": final_prompt,
            "negative_prompt": final_negative_prompt,
            "width": width,
            "height": height,
            "steps": max(4, req.num_inference_steps),
            "seed": seed,
            "n": 1,
            "response_format": "b64_json",
        }
        headers = {
            "Authorization": f"Bearer {self.together_api_key}",
            "Content-Type": "application/json",
        }

        response = httpx.post(
            "https://api.together.xyz/v1/images/generations",
            json=payload,
            headers=headers,
            timeout=120,
        )
        if response.status_code >= 400:
            raise RuntimeError(f"Together image generation failed: {response.status_code} {response.text}")

        data = response.json()
        images = data.get("data") or []
        if not images:
            raise RuntimeError("Together response did not include image data")

        output_path = self.output_dir / f"panel_repo_{seed}.png"
        b64 = images[0].get("b64_json")
        if b64:
            output_path.write_bytes(base64.b64decode(b64))
        else:
            image_url = images[0].get("url")
            if not image_url:
                raise RuntimeError("Together response missing both b64_json and url")
            image_response = httpx.get(image_url, timeout=120)
            if image_response.status_code >= 400:
                raise RuntimeError(f"Failed to download Together image: {image_response.status_code}")
            output_path.write_bytes(image_response.content)

        image = Image.open(output_path).convert("RGB")
        image.save(output_path)

        return GenerateImageResponse(
            image_path=str(output_path.resolve()),
            image_url=self._public_asset_url(output_path),
            width=image.width,
            height=image.height,
            seed=seed,
            generation_provider="together",
        )

    @staticmethod
    def _retry(max_attempts: int = 3, delay_seconds: float = 0.75):
        def decorator(fn):
            def wrapper(*args, **kwargs):
                last_error: Exception | None = None
                for attempt in range(max_attempts):
                    try:
                        return fn(*args, **kwargs)
                    except Exception as error:  # noqa: BLE001
                        last_error = error
                        if attempt < max_attempts - 1:
                            time.sleep(delay_seconds * (attempt + 1))
                if last_error is not None:
                    raise last_error
                raise RuntimeError("retry wrapper failed unexpectedly")

            return wrapper

        return decorator

    def _generate_via_hf_fallback(self, req: GenerateImageRequest, seed: int, notice: str | None = None) -> GenerateImageResponse:
        if not self.hf_token:
            raise RuntimeError("HF fallback unavailable: HF_TOKEN is not set")

        style_profile = resolve_style_profile(req.style_profile)
        final_prompt, final_negative_prompt = self._build_enhanced_prompts(req, style_profile.negative_prompt_suffix)
        final_steps = max(req.num_inference_steps, style_profile.num_inference_steps)
        final_guidance = max(req.guidance_scale, style_profile.guidance_scale)

        payload = {
            "inputs": final_prompt,
            "parameters": {
                "negative_prompt": final_negative_prompt,
                "guidance_scale": final_guidance,
                "num_inference_steps": final_steps,
                "width": req.width,
                "height": req.height,
                "seed": seed,
            },
        }
        endpoint = f"https://router.huggingface.co/hf-inference/models/{self.hf_fallback_model}"
        headers = {
            "Authorization": f"Bearer {self.hf_token}",
            "Accept": "image/png",
        }

        response = httpx.post(endpoint, headers=headers, json=payload, timeout=120)
        if response.status_code >= 400:
            message = response.text
            try:
                body = response.json()
                if isinstance(body, dict) and body.get("error"):
                    message = str(body["error"])
            except Exception:
                pass
            raise RuntimeError(f"HF fallback failed: {response.status_code} {message}")

        output_path = self.output_dir / f"panel_fallback_{seed}.png"
        output_path.write_bytes(response.content)
        image = Image.open(output_path)
        return GenerateImageResponse(
            image_path=str(output_path.resolve()),
            image_url=self._public_asset_url(output_path),
            width=image.width,
            height=image.height,
            seed=seed,
            generation_provider="huggingface",
            generation_notice=notice,
        )

    def _load_pipeline(self) -> AutoPipelineForText2Image:
        pipe = AutoPipelineForText2Image.from_pretrained(
            self.model_id,
            torch_dtype=self.dtype,
            use_safetensors=True,
            token=self.hf_token,
        )
        pipe.scheduler = EulerDiscreteScheduler.from_config(pipe.scheduler.config)

        try:
            pipe.load_lora_weights(self.lightning_lora, weight_name="sdxl_lightning_8step_lora.safetensors")
        except Exception:
            # The service remains functional if Lightning LoRA is unavailable.
            pass

        pipe = pipe.to(self.device)
        if self.device == "cuda":
            pipe.enable_xformers_memory_efficient_attention()
        return pipe

    def _load_inpaint_pipeline(self) -> AutoPipelineForInpainting:
        inpaint_model_id = os.getenv(
            "SDXL_INPAINT_MODEL_ID",
            "diffusers/stable-diffusion-xl-1.0-inpainting-0.1",
        )
        pipe = AutoPipelineForInpainting.from_pretrained(
            inpaint_model_id,
            torch_dtype=self.dtype,
            use_safetensors=True,
            token=self.hf_token,
        )
        pipe.scheduler = EulerDiscreteScheduler.from_config(pipe.scheduler.config)
        pipe = pipe.to(self.device)
        if self.device == "cuda":
            pipe.enable_xformers_memory_efficient_attention()
        return pipe

    @staticmethod
    def _build_prompt_with_composition(base_prompt: str, composition_hints: dict[str, Any]) -> str:
        cleaned_prompt = re.sub(
            r"\b(?:establishing|rising action|turning point|resolution)\s+(?:panel|frame|shot)\s*:?\s*",
            "",
            base_prompt,
            flags=re.IGNORECASE,
        )
        cleaned_prompt = re.sub(r"\b(?:wide\s+)?establishing\s+shot\b\s*[:\-]?\s*", "", cleaned_prompt, flags=re.IGNORECASE)
        cleaned_prompt = re.sub(r"\s+", " ", cleaned_prompt).strip()
        if not composition_hints:
            return cleaned_prompt
        spatial_suffix = composition_hints.get("spatial_suffix", "")
        return f"{cleaned_prompt}, {spatial_suffix}" if spatial_suffix else cleaned_prompt

    @staticmethod
    def _merge_negative_prompt(base_negative: str, profile_suffix: str) -> str:
        if base_negative.strip() and profile_suffix.strip():
            return f"{base_negative}, {profile_suffix}"
        if profile_suffix.strip():
            return profile_suffix
        return base_negative

    @staticmethod
    def _infer_genre(prompt: str, genre_hint: str | None = None) -> str:
        source = f"{genre_hint or ''} {prompt}".lower()
        if any(token in source for token in ["sci-fi", "science fiction", "space", "cyber", "robot", "future", "alien"]):
            return "sci-fi"
        if any(token in source for token in ["fantasy", "magic", "dragon", "myth", "kingdom", "sorcer", "wizard"]):
            return "fantasy"
        if any(token in source for token in ["horror", "haunted", "ghost", "monster", "creepy", "nightmare"]):
            return "horror"
        if any(token in source for token in ["mystery", "detective", "noir", "crime", "investigation", "thriller"]):
            return "mystery"
        if any(token in source for token in ["romance", "love", "heart", "date", "wedding"]):
            return "romance"
        if any(token in source for token in ["comedy", "funny", "humor", "satire", "parody"]):
            return "comedy"
        if any(token in source for token in ["slice of life", "daily", "school", "family", "coming of age"]):
            return "slice-of-life"
        if any(token in source for token in ["action", "battle", "fight", "chase", "war", "adventure", "quest"]):
            return "action"
        return "mythic"

    @staticmethod
    def _genre_prompt_suffix(genre: str) -> str:
        suffix_map = {
            "sci-fi": "futuristic production design, cinematic neon rim light, advanced tech details, believable metallic materials",
            "fantasy": "mythic worldbuilding, enchanted atmosphere, heroic silhouettes, painterly magical accents",
            "horror": "ominous mood, stark shadows, unsettling composition, atmospheric dread without gore",
            "mystery": "noir framing, dramatic chiaroscuro, investigative tension, rain-soaked city ambience",
            "romance": "emotion-forward staging, warm color harmony, tender facial expressions, graceful body language",
            "comedy": "playful posing, readable visual timing, exaggerated expression beats, lively color accents",
            "slice-of-life": "grounded everyday details, intimate framing, natural lighting, subtle emotional storytelling",
            "action": "dynamic perspective, kinetic motion lines, impact-focused composition, strong silhouettes",
            "mythic": "epic adventure mood, iconic framing, rich environmental storytelling, bold illustrative contrast",
        }
        return suffix_map.get(genre, suffix_map["mythic"])

    def _build_enhanced_prompts(self, req: GenerateImageRequest, profile_negative_suffix: str = "") -> tuple[str, str]:
        base_prompt = self._build_prompt_with_composition(req.prompt, req.composition_hints)
        genre = self._infer_genre(req.prompt, req.genre_hint)
        genre_suffix = self._genre_prompt_suffix(genre)
        secret_sauce = (
            "single polished comic panel, consistent character identity, clean anatomy, crisp inking, "
            "clear focal hierarchy, cinematic depth, readable storytelling, professional color grading"
        )
        enhanced_prompt = ", ".join([base_prompt, genre_suffix, secret_sauce])

        enhanced_negative = self._merge_negative_prompt(req.negative_prompt, profile_negative_suffix)
        artifact_negative = (
            "text, letters, typography, subtitle, speech bubble, word balloon, caption box, banner text, "
            "watermark, logo, blurry, low detail, bad anatomy, extra limbs, deformed face, duplicated character, jpeg artifacts"
        )
        enhanced_negative = self._merge_negative_prompt(enhanced_negative, artifact_negative)
        return enhanced_prompt, enhanced_negative

    @_retry(max_attempts=3, delay_seconds=0.8)
    def _generate_primary(self, req: GenerateImageRequest, seed: int) -> GenerateImageResponse:
        style_profile = resolve_style_profile(req.style_profile)
        consistency_strength = resolve_consistency_strength(req.consistency_profile)

        generator = None
        if self.device == "cuda":
            generator = torch.Generator("cuda").manual_seed(seed)
        else:
            generator = torch.Generator("cpu").manual_seed(seed)

        reference_images: list[Image.Image] = []
        for path in req.reference_image_paths:
            image_path = Path(path)
            if image_path.exists():
                reference_images.append(Image.open(image_path).convert("RGB"))

        patched_pipe = self.storydiffusion.inject_consistent_self_attention(
            self.pipeline,
            reference_images,
            consistency_strength,
        )

        final_prompt, final_negative_prompt = self._build_enhanced_prompts(req, style_profile.negative_prompt_suffix)
        final_steps = max(req.num_inference_steps, style_profile.num_inference_steps)
        final_guidance = max(req.guidance_scale, style_profile.guidance_scale)

        result = patched_pipe(
            prompt=final_prompt,
            negative_prompt=final_negative_prompt,
            width=req.width,
            height=req.height,
            num_inference_steps=final_steps,
            guidance_scale=final_guidance,
            generator=generator,
        )

        image = result.images[0]
        output_path = self.output_dir / f"panel_{seed}.png"
        image.save(output_path)

        return GenerateImageResponse(
            image_path=str(output_path.resolve()),
            image_url=self._public_asset_url(output_path),
            width=image.width,
            height=image.height,
            seed=seed,
        )

    def _generate_via_replicate(self, req: GenerateImageRequest, seed: int) -> GenerateImageResponse:
        if not self.replicate_api_token:
            raise RuntimeError("Replicate API is not configured")

        style_profile = resolve_style_profile(req.style_profile)
        final_prompt, final_negative_prompt = self._build_enhanced_prompts(req, style_profile.negative_prompt_suffix)

        width = max(512, min(1280, req.width))
        height = max(512, min(1280, req.height))
        headers = {
            "Authorization": f"Token {self.replicate_api_token}",
            "Content-Type": "application/json",
        }

        selected_model = (req.image_model or "").strip().lower()
        replicate_model = self.replicate_model
        if selected_model == "flux-1.1-pro":
            replicate_model = "black-forest-labs/flux-1.1-pro"

        def infer_flux_aspect_ratio(target_width: int, target_height: int) -> str:
            candidates = [
                ("1:1", 1.0),
                ("16:9", 16 / 9),
                ("9:16", 9 / 16),
                ("4:3", 4 / 3),
                ("3:4", 3 / 4),
                ("3:2", 3 / 2),
                ("2:3", 2 / 3),
            ]
            ratio = max(1, target_width) / max(1, target_height)
            return min(candidates, key=lambda item: abs(item[1] - ratio))[0]

        if "flux-1.1-pro" in replicate_model:
            model_input: dict[str, Any] = {
                "prompt": final_prompt,
                "aspect_ratio": infer_flux_aspect_ratio(width, height),
                "output_format": "png",
                "safety_tolerance": 2,
                "seed": seed,
            }
        else:
            model_input = {
                "prompt": final_prompt,
                "negative_prompt": final_negative_prompt,
                "seed": seed,
                "num_outputs": 1,
                "output_format": "png",
                "num_inference_steps": max(4, req.num_inference_steps),
                "guidance": max(1.0, req.guidance_scale),
                "width": width,
                "height": height,
            }

        body: dict[str, Any] = {"input": model_input}
        if self.replicate_model_version:
            body["version"] = self.replicate_model_version
            create_url = "https://api.replicate.com/v1/predictions"
        else:
            create_url = f"https://api.replicate.com/v1/models/{replicate_model}/predictions"

        create_response = httpx.post(
            create_url,
            headers=headers,
            json=body,
            timeout=60,
        )
        if create_response.status_code >= 400:
            raise RuntimeError(f"Replicate image generation failed: {create_response.status_code} {create_response.text}")

        prediction = create_response.json()
        get_url = ((prediction.get("urls") or {}).get("get") or "").strip()
        if not get_url:
            raise RuntimeError("Replicate response missing polling URL")

        deadline = time.time() + max(30, self.replicate_timeout_seconds)
        while time.time() < deadline:
            poll = httpx.get(get_url, headers=headers, timeout=30)
            if poll.status_code >= 400:
                raise RuntimeError(f"Replicate polling failed: {poll.status_code} {poll.text}")

            current = poll.json()
            status = str(current.get("status", ""))
            if status == "succeeded":
                output = current.get("output")
                if isinstance(output, list):
                    output = output[0] if output else None
                if not isinstance(output, str) or not output:
                    raise RuntimeError("Replicate succeeded without output URL")

                image_response = httpx.get(output, timeout=120)
                if image_response.status_code >= 400:
                    raise RuntimeError(f"Failed to download Replicate image: {image_response.status_code}")

                output_path = self.output_dir / f"panel_replicate_{seed}.png"
                output_path.write_bytes(image_response.content)
                image = Image.open(output_path).convert("RGB")
                image.save(output_path)

                return GenerateImageResponse(
                    image_path=str(output_path.resolve()),
                    image_url=self._public_asset_url(output_path),
                    width=image.width,
                    height=image.height,
                    seed=seed,
                    generation_provider="replicate",
                )

            if status in {"failed", "canceled"}:
                error_msg = current.get("error") or "unknown replicate error"
                raise RuntimeError(f"Replicate generation {status}: {error_msg}")

            time.sleep(1.2)

        raise RuntimeError("Replicate generation timed out")

    def generate(self, req: GenerateImageRequest) -> GenerateImageResponse:
        seed = req.seed if req.seed is not None else torch.randint(0, 2**31 - 1, (1,)).item()
        requested_flux_pro = (req.image_model or "").strip().lower() == "flux-1.1-pro"
        fallback_notice: str | None = None
        if self.replicate_api_token:
            try:
                return self._generate_via_replicate(req, seed)
            except Exception as error:
                error_text = str(error)
                logger.warning("Replicate generation failed for requested model '%s': %s", req.image_model or self.replicate_model, error_text)
                low_credit = "402" in error_text or "Insufficient credit" in error_text
                if low_credit:
                    fallback_notice = "Replicate credits are low; running fallback generation."
                if low_credit and self.hf_token:
                    try:
                        return self._generate_via_hf_fallback(
                            req,
                            seed,
                            notice=f"Replicate credits are low; using Hugging Face fallback model {self.hf_fallback_model}.",
                        )
                    except Exception as hf_error:
                        logger.warning("Hugging Face fallback failed after Replicate credit error: %s", hf_error)
                        fallback_notice = (
                            f"Replicate credits are low; Hugging Face fallback model {self.hf_fallback_model} "
                            f"is unavailable ({hf_error}). Running fallback generation."
                        )
                if requested_flux_pro and not self.fast_free_mode:
                    raise RuntimeError(f"Flux 1.1 Pro generation failed on Replicate: {error}") from error
                if not self.fast_free_mode:
                    raise

        if requested_flux_pro and not self.replicate_api_token and not self.fast_free_mode:
            raise RuntimeError("Flux 1.1 Pro requires REPLICATE_API_TOKEN in environment")

        if self.fast_free_mode:
            if self.hf_token:
                try:
                    return self._generate_via_hf_fallback(
                        req,
                        seed,
                        notice=fallback_notice or f"Using Hugging Face fallback model {self.hf_fallback_model}.",
                    )
                except Exception as hf_error:
                    logger.warning("Hugging Face fallback failed in fast mode: %s", hf_error)
            if self.together_api_key:
                try:
                    result = self._generate_via_together_repo_model(req, seed)
                    if fallback_notice:
                        result = result.model_copy(update={"generation_notice": fallback_notice})
                    return result
                except Exception:
                    pass
            try:
                result = self._generate_via_pollinations(req, seed)
                if fallback_notice:
                    result = result.model_copy(update={"generation_notice": fallback_notice})
                return result
            except Exception:
                result = self._generate_fast_placeholder(req, seed)
                if fallback_notice:
                    result = result.model_copy(update={"generation_notice": fallback_notice})
                return result
        try:
            return self._generate_primary(req, seed)
        except Exception:
            return self._generate_via_hf_fallback(req, seed)

    def inpaint(self, req: InpaintRequest) -> GenerateImageResponse:
        source_path = Path(req.image_path)
        if not source_path.exists():
            raise FileNotFoundError(f"Input image path does not exist: {source_path}")

        image = Image.open(source_path).convert("RGB")
        width, height = image.size

        mask = Image.new("L", (width, height), 0)
        if req.mask_image_path:
            mask_path = Path(req.mask_image_path)
            if mask_path.exists():
                loaded_mask = Image.open(mask_path).convert("L").resize((width, height))
                mask = loaded_mask
        else:
            x = max(0, req.mask_rect.get("x", 0))
            y = max(0, req.mask_rect.get("y", 0))
            w = max(1, req.mask_rect.get("width", 64))
            h = max(1, req.mask_rect.get("height", 64))
            x2 = min(width, x + w)
            y2 = min(height, y + h)
            for px in range(x, x2):
                for py in range(y, y2):
                    mask.putpixel((px, py), 255)

        seed = req.seed if req.seed is not None else torch.randint(0, 2**31 - 1, (1,)).item()
        if self.device == "cuda":
            generator = torch.Generator("cuda").manual_seed(seed)
        else:
            generator = torch.Generator("cpu").manual_seed(seed)

        if self.fast_free_mode:
            output_path = self.output_dir / f"panel_inpaint_fast_{seed}.png"
            image.save(output_path)
            return GenerateImageResponse(
                image_path=str(output_path.resolve()),
                image_url=self._public_asset_url(output_path),
                width=image.width,
                height=image.height,
                seed=seed,
            )

        result = self.inpaint_pipeline(
            prompt=req.prompt,
            negative_prompt=req.negative_prompt,
            image=image,
            mask_image=mask,
            guidance_scale=req.guidance_scale,
            num_inference_steps=req.num_inference_steps,
            generator=generator,
        )

        out = result.images[0]
        output_path = self.output_dir / f"panel_inpaint_{seed}.png"
        out.save(output_path)

        return GenerateImageResponse(
            image_path=str(output_path.resolve()),
            image_url=self._public_asset_url(output_path),
            width=out.width,
            height=out.height,
            seed=seed,
        )

    def storyboard(
        self,
        prompt: str,
        style_profile: str = "mythic",
        consistency_profile: str = "standard",
        max_panels: int = 0,
        image_model: str | None = None,
    ) -> StoryboardResponse:
        story = generate_story(prompt, max_panels=max_panels)
        script = story.get("script", {})
        visual_style = str(story.get("visual_style", ""))
        panels_payload: list[dict[str, Any]] = []

        panels = script.get("panels", [])
        if isinstance(panels, list) and max_panels > 0:
            panels = panels[: max(1, min(max_panels, 8))]
        genre_hint = str(script.get("genre", ""))

        for panel in panels:
            visual_desc = str(panel.get("visual_description", ""))
            omost = generate_omost_plan(visual_desc)
            generated = self.generate(
                GenerateImageRequest(
                    prompt=f"{visual_desc}, {visual_style}",
                    composition_hints=omost,
                    style_profile=style_profile,
                    consistency_profile=consistency_profile,
                    genre_hint=genre_hint,
                    image_model=image_model,
                )
            )
            layout = find_bubble_coordinates(generated.image_path, 0)

            panels_payload.append(
                {
                    "panel_id": panel.get("panel_id"),
                    "camera": panel.get("camera", ""),
                    "visual_description": visual_desc,
                    "speech": panel.get("speech", ""),
                    "caption": panel.get("caption", ""),
                    "dialogue": panel.get("dialogue", []),
                    "image_path": generated.image_path,
                    "image_url": generated.image_url,
                    "width": generated.width,
                    "height": generated.height,
                    "generation_provider": generated.generation_provider,
                    "generation_notice": generated.generation_notice,
                    "layout": layout,
                    "omost": omost,
                }
            )

        return StoryboardResponse(script=script, visual_style=visual_style, panels=panels_payload)


app = FastAPI(title="FOLKLORE.AI Image Worker", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

Path("generated").mkdir(parents=True, exist_ok=True)
Path("exports").mkdir(parents=True, exist_ok=True)
app.mount("/assets/generated", StaticFiles(directory="generated"), name="generated-assets")
app.mount("/assets/exports", StaticFiles(directory="exports"), name="exports-assets")

API_AUTH_TOKEN = os.getenv("BACKEND_API_KEY", "").strip()
RATE_LIMIT_RPM = int(os.getenv("RATE_LIMIT_RPM", "90"))
AUTH_REQUIRED = os.getenv("REQUIRE_AUTH", "false").strip().lower() in {"1", "true", "yes"}
JWT_SECRET = os.getenv("JWT_SECRET", "").strip()
JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256").strip() or "HS256"
JWT_EXP_MINUTES = int(os.getenv("JWT_EXP_MINUTES", "120"))
JWT_REFRESH_EXP_MINUTES = int(os.getenv("JWT_REFRESH_EXP_MINUTES", "1440"))
JWT_ADMIN_USERNAME = os.getenv("JWT_ADMIN_USERNAME", "").strip()
JWT_ADMIN_PASSWORD = os.getenv("JWT_ADMIN_PASSWORD", "").strip()
JWT_DEFAULT_NEW_USER_ROLE = os.getenv("JWT_DEFAULT_NEW_USER_ROLE", "editor").strip().lower() or "editor"
JWT_USERS_FILE = Path(os.getenv("JWT_USERS_FILE", "generated/users.json").strip() or "generated/users.json")
_rate_limit_lock = Lock()
_request_buckets: dict[str, deque[float]] = defaultdict(deque)
_refresh_store_lock = Lock()
_refresh_tokens: dict[str, dict[str, Any]] = {}
_user_store_lock = Lock()

ROLE_RANK = {
    "viewer": 1,
    "editor": 2,
    "admin": 3,
}

USERNAME_PATTERN = re.compile(r"^[a-zA-Z0-9_.-]{3,32}$")
PASSWORD_MIN_LENGTH = 10


def _canonical_username(username: str) -> str:
    return username.strip().lower()


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _b64url_decode(raw: str) -> bytes:
    padded = raw + ("=" * ((4 - len(raw) % 4) % 4))
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def _hash_password(password: str, *, iterations: int = 310_000) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return f"pbkdf2_sha256${iterations}${_b64url_encode(salt)}${_b64url_encode(digest)}"


def _verify_password(password: str, stored: str) -> bool:
    if not stored:
        return False

    if stored.startswith("pbkdf2_sha256$"):
        parts = stored.split("$")
        if len(parts) != 4:
            return False

        _, iter_raw, salt_raw, digest_raw = parts
        try:
            iterations = int(iter_raw)
            salt = _b64url_decode(salt_raw)
            expected_digest = _b64url_decode(digest_raw)
        except (ValueError, TypeError):
            return False

        derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(derived, expected_digest)

    # Legacy fallback for plain-text credentials from old env/json formats.
    return hmac.compare_digest(password, stored)


def _is_valid_username(username: str) -> bool:
    return bool(USERNAME_PATTERN.fullmatch(username))


def _validate_new_password(password: str) -> str | None:
    if len(password) < PASSWORD_MIN_LENGTH:
        return f"Password must be at least {PASSWORD_MIN_LENGTH} characters."
    if not re.search(r"[A-Z]", password):
        return "Password must include at least one uppercase letter."
    if not re.search(r"[a-z]", password):
        return "Password must include at least one lowercase letter."
    if not re.search(r"\d", password):
        return "Password must include at least one number."
    return None


def _normalize_user_record(payload: dict[str, Any]) -> tuple[dict[str, str], bool] | None:
    role = str(payload.get("role", "viewer")).lower()
    normalized_role = role if role in ROLE_RANK else "viewer"
    created_at = str(payload.get("created_at", datetime.now(tz=timezone.utc).isoformat()))

    if isinstance(payload.get("password_hash"), str) and payload.get("password_hash"):
        return (
            {
                "password_hash": str(payload["password_hash"]),
                "role": normalized_role,
                "created_at": created_at,
            },
            False,
        )

    legacy_password = payload.get("password")
    if isinstance(legacy_password, str) and legacy_password:
        return (
            {
                "password_hash": _hash_password(legacy_password),
                "role": normalized_role,
                "created_at": created_at,
            },
            True,
        )

    return None


def _bootstrap_user_directory() -> dict[str, dict[str, str]]:
    users: dict[str, dict[str, str]] = {}

    users_json = os.getenv("JWT_USERS_JSON", "").strip()
    if users_json:
        try:
            parsed = json.loads(users_json)
            if isinstance(parsed, dict):
                for username, payload in parsed.items():
                    if not isinstance(payload, dict):
                        continue
                    canonical = _canonical_username(str(username))
                    if not canonical:
                        continue
                    normalized = _normalize_user_record(payload)
                    if normalized:
                        users[canonical] = normalized[0]
        except json.JSONDecodeError:
            pass

    if JWT_ADMIN_USERNAME and JWT_ADMIN_PASSWORD:
        users[_canonical_username(JWT_ADMIN_USERNAME)] = {
            "password_hash": _hash_password(JWT_ADMIN_PASSWORD),
            "role": "admin",
            "created_at": datetime.now(tz=timezone.utc).isoformat(),
        }

    return users


def _load_users_from_file() -> tuple[dict[str, dict[str, str]], bool]:
    if not JWT_USERS_FILE.exists():
        return {}, False

    try:
        parsed = json.loads(JWT_USERS_FILE.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {}, False

    if not isinstance(parsed, dict):
        return {}, False

    users: dict[str, dict[str, str]] = {}
    migrated = False
    for username, payload in parsed.items():
        if not isinstance(payload, dict):
            continue
        canonical = _canonical_username(str(username))
        if not canonical:
            continue
        normalized = _normalize_user_record(payload)
        if not normalized:
            continue
        users[canonical] = normalized[0]
        migrated = migrated or normalized[1]

    return users, migrated


def _persist_user_directory(users: dict[str, dict[str, str]]) -> None:
    try:
        JWT_USERS_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = JWT_USERS_FILE.with_suffix(f"{JWT_USERS_FILE.suffix}.tmp")
        tmp.write_text(json.dumps(users, indent=2, sort_keys=True), encoding="utf-8")
        tmp.replace(JWT_USERS_FILE)
    except OSError:
        # Keep service available even if persistence fails in read-only deployments.
        pass


def _load_user_directory() -> dict[str, dict[str, str]]:
    users = _bootstrap_user_directory()
    file_users, migrated = _load_users_from_file()
    users.update(file_users)
    if users and (migrated or not JWT_USERS_FILE.exists()):
        _persist_user_directory(users)
    return users


USER_DIRECTORY: dict[str, dict[str, str]] = _load_user_directory()


def _issue_jwt_access_token(subject: str, role: str) -> tuple[str, int]:
    if not JWT_SECRET:
        raise HTTPException(status_code=503, detail="JWT auth is not configured")

    exp_at = datetime.now(tz=timezone.utc) + timedelta(minutes=JWT_EXP_MINUTES)
    payload = {
        "sub": subject,
        "role": role,
        "jti": str(uuid4()),
        "iat": int(time.time()),
        "exp": int(exp_at.timestamp()),
    }
    token = jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)
    return token, int(exp_at.timestamp())


def _issue_refresh_token(subject: str, role: str) -> tuple[str, int]:
    exp_at = datetime.now(tz=timezone.utc) + timedelta(minutes=JWT_REFRESH_EXP_MINUTES)
    token = secrets.token_urlsafe(48)
    with _refresh_store_lock:
        _refresh_tokens[token] = {
            "sub": subject,
            "role": role,
            "exp": int(exp_at.timestamp()),
            "revoked": False,
        }
    return token, int(exp_at.timestamp())


def issue_auth_pair(subject: str, role: str) -> AuthTokenResponse:
    access_token, access_exp = _issue_jwt_access_token(subject, role)
    refresh_token, _ = _issue_refresh_token(subject, role)
    return AuthTokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        role=role,
        expires_at=access_exp,
    )


def rotate_refresh_token(refresh_token: str) -> AuthTokenResponse:
    with _refresh_store_lock:
        existing = _refresh_tokens.get(refresh_token)
        if not existing or existing.get("revoked"):
            raise HTTPException(status_code=401, detail="Invalid refresh token")
        if int(existing.get("exp", 0)) < int(time.time()):
            existing["revoked"] = True
            raise HTTPException(status_code=401, detail="Refresh token expired")

        existing["revoked"] = True
        subject = str(existing.get("sub", ""))
        role = str(existing.get("role", "viewer"))

    return issue_auth_pair(subject, role)


def validate_access_token(token: str) -> dict[str, Any]:
    if not JWT_SECRET:
        raise HTTPException(status_code=503, detail="JWT auth is not configured")

    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError as error:
        raise HTTPException(status_code=401, detail="Token expired") from error
    except jwt.InvalidTokenError as error:
        raise HTTPException(status_code=401, detail="Invalid token") from error


def _has_required_role(user_role: str, required_role: str) -> bool:
    return ROLE_RANK.get(user_role, 0) >= ROLE_RANK.get(required_role, 999)


def _required_role_for_path(path: str) -> str:
    if path in {"/health"} or path.startswith("/assets/"):
        return "viewer"
    if path in {"/auth/token", "/auth/refresh", "/auth/register"}:
        return "viewer"
    if path in {"/generate", "/inpaint", "/storyboard", "/orchestrate", "/layout", "/mask/upload", "/export/pdf", "/export/cbz"}:
        return "editor"
    return "viewer"


@app.middleware("http")
async def auth_and_rate_limit(request: Request, call_next):
    if request.url.path in {"/health", "/auth/token", "/auth/refresh", "/auth/register"} or request.url.path.startswith("/assets/"):
        return await call_next(request)

    auth_ok = False
    resolved_role = "viewer"
    if API_AUTH_TOKEN:
        provided = request.headers.get("x-api-key", "")
        if provided == API_AUTH_TOKEN:
            auth_ok = True
            resolved_role = "admin"

    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header.split(" ", 1)[1].strip()
        try:
            claims = validate_access_token(token)
            auth_ok = True
            resolved_role = str(claims.get("role", "viewer")).lower()
        except HTTPException:
            auth_ok = False

    # Authentication is optional unless explicitly enabled.
    if AUTH_REQUIRED and (API_AUTH_TOKEN or JWT_SECRET) and not auth_ok:
        return JSONResponse(status_code=401, content={"detail": "Unauthorized"})

    required_role = _required_role_for_path(request.url.path)
    if AUTH_REQUIRED and (API_AUTH_TOKEN or JWT_SECRET) and not _has_required_role(resolved_role, required_role):
        return JSONResponse(status_code=403, content={"detail": "Forbidden"})

    identity = request.headers.get("x-forwarded-for") or request.client.host if request.client else "anon"
    now = time.time()
    with _rate_limit_lock:
        bucket = _request_buckets[identity]
        while bucket and now - bucket[0] > 60.0:
            bucket.popleft()
        if len(bucket) >= RATE_LIMIT_RPM:
            return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded"})
        bucket.append(now)

    return await call_next(request)


@app.post("/auth/token", response_model=AuthTokenResponse)
def create_token(payload: AuthTokenRequest) -> AuthTokenResponse:
    canonical_username = _canonical_username(payload.username)
    with _user_store_lock:
        user_record = USER_DIRECTORY.get(canonical_username)

    if not user_record:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    if not _verify_password(payload.password, user_record.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    return issue_auth_pair(canonical_username, user_record.get("role", "viewer"))


@app.post("/auth/register", response_model=AuthTokenResponse, status_code=201)
def register_account(payload: AuthRegisterRequest) -> AuthTokenResponse:
    canonical_username = _canonical_username(payload.username)
    if not _is_valid_username(canonical_username):
        raise HTTPException(
            status_code=400,
            detail="Username must be 3-32 chars and use only letters, numbers, dots, underscores, or hyphens.",
        )

    password_issue = _validate_new_password(payload.password)
    if password_issue:
        raise HTTPException(status_code=400, detail=password_issue)

    with _user_store_lock:
        if canonical_username in USER_DIRECTORY:
            raise HTTPException(status_code=409, detail="Username already exists")

        assigned_role = JWT_DEFAULT_NEW_USER_ROLE if JWT_DEFAULT_NEW_USER_ROLE in ROLE_RANK else "editor"
        USER_DIRECTORY[canonical_username] = {
            "password_hash": _hash_password(payload.password),
            "role": assigned_role,
            "created_at": datetime.now(tz=timezone.utc).isoformat(),
        }
        _persist_user_directory(USER_DIRECTORY)

    return issue_auth_pair(canonical_username, USER_DIRECTORY[canonical_username]["role"])


@app.post("/auth/refresh", response_model=AuthTokenResponse)
def refresh_token(payload: AuthRefreshRequest) -> AuthTokenResponse:
    return rotate_refresh_token(payload.refresh_token)

worker: SDXLWorker | None = None


def get_worker() -> SDXLWorker:
    global worker
    if worker is None:
        worker = SDXLWorker()
    return worker


@app.get("/health")
def health() -> dict[str, Any]:
    eager_check = os.getenv("HEALTH_EAGER_CHECK", "false").strip().lower() in {"1", "true", "yes"}
    ready = True
    model_id = os.getenv("SDXL_MODEL_ID", "stabilityai/stable-diffusion-xl-base-1.0")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    worker_initialized = worker is not None
    if eager_check:
        try:
            local_worker = get_worker()
            model_id = local_worker.model_id
            device = local_worker.device
            worker_initialized = True
        except Exception:
            ready = False

    return {
        "status": "ok" if ready else "degraded",
        "device": device,
        "model_id": model_id,
        "worker_initialized": worker_initialized,
        "health_eager_check": eager_check,
        "fast_free_mode": os.getenv("FAST_FREE_MODE", "true").strip().lower() in {"1", "true", "yes"},
        "fast_renderer_version": "v4",
        "replicate_available": bool(os.getenv("REPLICATE_API_TOKEN", "").strip()),
        "replicate_model": os.getenv("REPLICATE_MODEL", "black-forest-labs/flux-schnell"),
        "together_available": bool(os.getenv("TOGETHER_API_KEY", "").strip()),
        "together_image_model": os.getenv("TOGETHER_IMAGE_MODEL", "google/flash-image-2.5"),
    }


@app.post("/generate", response_model=GenerateImageResponse)
def generate_image(payload: GenerateImageRequest) -> GenerateImageResponse:
    try:
        return get_worker().generate(payload)
    except Exception as error:
        raise HTTPException(status_code=500, detail=str(error)) from error


@app.post("/inpaint", response_model=GenerateImageResponse)
def inpaint_image(payload: InpaintRequest) -> GenerateImageResponse:
    try:
        return get_worker().inpaint(payload)
    except Exception as error:
        raise HTTPException(status_code=500, detail=str(error)) from error


@app.post("/layout")
def compute_layout(payload: LayoutRequest) -> dict[str, Any]:
    try:
        return find_bubble_coordinates(payload.image_path, payload.speaker_face_index)
    except Exception as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.post("/orchestrate")
def orchestrate_story(payload: StoryRequest) -> dict[str, Any]:
    try:
        return generate_story(payload.prompt, max_panels=payload.max_panels)
    except Exception as error:
        raise HTTPException(status_code=500, detail=str(error)) from error


@app.post("/storyboard", response_model=StoryboardResponse)
def build_storyboard(payload: StoryRequest) -> StoryboardResponse:
    try:
        return get_worker().storyboard(
            payload.prompt,
            payload.style_profile,
            payload.consistency_profile,
            payload.max_panels,
            payload.image_model,
        )
    except Exception as error:
        raise HTTPException(status_code=500, detail=str(error)) from error


@app.post("/export/pdf")
def export_story_pdf(payload: ExportRequest) -> dict[str, Any]:
    try:
        output_path = Path("exports") / f"{payload.output_name}.pdf"
        pdf_path = export_pdf(payload.image_paths, str(output_path), payload.metadata.get("title", "FOLKLORE.AI Story"))
        return {
            "pdf_path": pdf_path,
            "pdf_url": f"{os.getenv('BACKEND_BASE_URL', 'http://localhost:8000').rstrip('/')}/assets/exports/{output_path.name}",
        }
    except Exception as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.post("/export/cbz")
def export_story_cbz(payload: ExportRequest) -> dict[str, Any]:
    try:
        output_path = Path("exports") / f"{payload.output_name}.cbz"
        cbz_path = export_cbz(payload.image_paths, str(output_path), payload.metadata)
        return {
            "cbz_path": cbz_path,
            "cbz_url": f"{os.getenv('BACKEND_BASE_URL', 'http://localhost:8000').rstrip('/')}/assets/exports/{output_path.name}",
        }
    except Exception as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.post("/mask/upload")
def upload_mask(payload: UploadMaskRequest) -> dict[str, str]:
    try:
        encoded = payload.image_base64
        if "," in encoded:
            encoded = encoded.split(",", 1)[1]

        image_bytes = io.BytesIO()
        image_bytes.write(base64.b64decode(encoded))
        image_bytes.seek(0)
        image = Image.open(image_bytes).convert("L")

        mask_name = f"mask_{int(time.time() * 1000)}.png"
        mask_path = Path("generated") / mask_name
        image.save(mask_path)

        base_url = os.getenv("BACKEND_BASE_URL", "http://localhost:8000").rstrip("/")
        return {
            "mask_path": str(mask_path.resolve()),
            "mask_url": f"{base_url}/assets/generated/{mask_name}",
        }
    except Exception as error:
        raise HTTPException(status_code=400, detail=f"Invalid mask upload: {error}") from error


@app.post("/decode-image-bytes")
def decode_image_bytes(raw_bytes: bytes) -> dict[str, Any]:
    # Utility endpoint for debugging image stream payloads from clients.
    image = Image.open(io.BytesIO(raw_bytes))
    return {"width": image.width, "height": image.height, "mode": image.mode}
