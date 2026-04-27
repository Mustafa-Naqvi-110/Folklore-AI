from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import torch
from diffusers.models.attention_processor import AttnProcessor2_0
from PIL import Image


@dataclass
class ReferenceFingerprint:
    luminance: float
    chroma_balance: float


def fingerprint_from_image(image: Image.Image) -> ReferenceFingerprint:
    rgb = image.convert("RGB")
    tensor = torch.tensor(list(rgb.getdata()), dtype=torch.float32).reshape(-1, 3) / 255.0
    luminance = float((0.2126 * tensor[:, 0] + 0.7152 * tensor[:, 1] + 0.0722 * tensor[:, 2]).mean().item())
    chroma_balance = float((tensor[:, 0].mean() - tensor[:, 2].mean()).item())
    return ReferenceFingerprint(luminance=luminance, chroma_balance=chroma_balance)


class ConsistentSelfAttentionProcessor(AttnProcessor2_0):
    """Lightweight StoryDiffusion-style consistency signal injected into self-attention outputs."""

    def __init__(self, strength: float = 0.06, fingerprint: ReferenceFingerprint | None = None) -> None:
        super().__init__()
        self.strength = strength
        self.fingerprint = fingerprint or ReferenceFingerprint(luminance=0.5, chroma_balance=0.0)

    def __call__(  # type: ignore[override]
        self,
        attn: Any,
        hidden_states: torch.Tensor,
        encoder_hidden_states: torch.Tensor | None = None,
        attention_mask: torch.Tensor | None = None,
        temb: torch.Tensor | None = None,
        *args,
        **kwargs,
    ) -> torch.Tensor:
        output = super().__call__(
            attn,
            hidden_states,
            encoder_hidden_states=encoder_hidden_states,
            attention_mask=attention_mask,
            temb=temb,
            *args,
            **kwargs,
        )

        # Apply consistency modulation only to self-attention paths.
        if encoder_hidden_states is None:
            scalar = (self.fingerprint.luminance - 0.5) * 2.0 + self.fingerprint.chroma_balance * 0.35
            output = output * (1.0 + scalar * self.strength)
        return output


def patch_unet_attention_with_consistency(unet: Any, reference_images: list[Image.Image], strength: float = 0.06) -> None:
    if not hasattr(unet, "attn_processors"):
        return

    if reference_images:
        fps = [fingerprint_from_image(img) for img in reference_images]
        avg_fp = ReferenceFingerprint(
            luminance=sum(fp.luminance for fp in fps) / len(fps),
            chroma_balance=sum(fp.chroma_balance for fp in fps) / len(fps),
        )
    else:
        avg_fp = ReferenceFingerprint(luminance=0.5, chroma_balance=0.0)

    processors = {}
    for name in unet.attn_processors.keys():
        processors[name] = ConsistentSelfAttentionProcessor(strength=strength, fingerprint=avg_fp)

    unet.set_attn_processor(processors)
