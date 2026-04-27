from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class TuningProfile:
    num_inference_steps: int
    guidance_scale: float
    negative_prompt_suffix: str


STYLE_PROFILES: dict[str, TuningProfile] = {
    "mythic": TuningProfile(
        num_inference_steps=8,
        guidance_scale=2.4,
        negative_prompt_suffix="lowres, blurry, flat lighting, washed colors",
    ),
    "noir": TuningProfile(
        num_inference_steps=10,
        guidance_scale=3.2,
        negative_prompt_suffix="oversaturated, modern clean aesthetic, overexposed",
    ),
    "manga": TuningProfile(
        num_inference_steps=9,
        guidance_scale=2.8,
        negative_prompt_suffix="photorealism, painterly color bleeding, muddy contrast",
    ),
    "cinematic": TuningProfile(
        num_inference_steps=12,
        guidance_scale=3.8,
        negative_prompt_suffix="flat composition, weak rim light, low dynamic range",
    ),
}

CONSISTENCY_PROFILES: dict[str, float] = {
    "standard": 0.08,
    "strict": 0.14,
    "ultra": 0.2,
}

STYLE_ALIASES: dict[str, str] = {
    "comic-superhero": "mythic",
    "manga-japanese": "manga",
    "franco-belgian": "cinematic",
    "cartoon": "mythic",
    "watercolor": "cinematic",
    "retro-pixel": "manga",
    "horror": "noir",
    "scifi-neon": "cinematic",
}


def resolve_style_profile(style_profile: str) -> TuningProfile:
    normalized = style_profile.lower().strip()
    canonical = STYLE_ALIASES.get(normalized, normalized)
    return STYLE_PROFILES.get(canonical, STYLE_PROFILES["mythic"])


def resolve_consistency_strength(consistency_profile: str) -> float:
    return CONSISTENCY_PROFILES.get(consistency_profile.lower(), CONSISTENCY_PROFILES["standard"])
