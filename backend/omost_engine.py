from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass
class LocalDescription:
    location: str
    size: str
    description: str


class OmostLayoutEngine:
    """Lightweight Omost-style canvas planner for spatial prompt conditioning."""

    LOCATION_KEYWORDS = {
        "left": "left",
        "right": "right",
        "center": "center",
        "foreground": "foreground",
        "background": "background",
        "top": "top",
        "bottom": "bottom",
    }

    SIZE_KEYWORDS = {
        "close-up": "large",
        "close up": "large",
        "wide": "large",
        "tiny": "small",
        "small": "small",
        "distant": "small",
        "medium": "medium",
        "mid-shot": "medium",
    }

    def _extract_location(self, text: str) -> str:
        lower = text.lower()
        for key, location in self.LOCATION_KEYWORDS.items():
            if key in lower:
                return location
        return "center"

    def _extract_size(self, text: str) -> str:
        lower = text.lower()
        for key, size in self.SIZE_KEYWORDS.items():
            if key in lower:
                return size
        return "medium"

    def plan_panel(self, visual_description: str) -> dict[str, Any]:
        location = self._extract_location(visual_description)
        size = self._extract_size(visual_description)

        canvas_items = [
            LocalDescription(
                location=location,
                size=size,
                description=visual_description,
            )
        ]

        canvas_script = [
            {
                "op": "add_local_description",
                "location": item.location,
                "size": item.size,
                "description": item.description,
            }
            for item in canvas_items
        ]

        spatial_suffix = f"composition: subject {size} at {location}, cinematic comic framing"
        return {
            "canvas_script": canvas_script,
            "spatial_suffix": spatial_suffix,
        }


omost_engine = OmostLayoutEngine()


def generate_omost_plan(visual_description: str) -> dict[str, Any]:
    return omost_engine.plan_panel(visual_description)
