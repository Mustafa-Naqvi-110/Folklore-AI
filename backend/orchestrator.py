from __future__ import annotations

import re
import os
import json
import urllib.request
import urllib.error
from typing import Any

from pydantic import BaseModel, Field


class DialogueLine(BaseModel):
    character: str
    text: str


class Panel(BaseModel):
    panel_id: int
    camera: str
    visual_description: str
    speech: str
    caption: str
    dialogue: list[DialogueLine] = Field(default_factory=list)


class ScriptPayload(BaseModel):
    title: str
    genre: str
    panels: list[Panel]


def _clean_text(value: str) -> str:
    text = re.sub(r"\s+", " ", value or "").strip()
    return text


def _split_sentences(value: str) -> list[str]:
    text = _clean_text(value)
    if not text:
        return []
    parts = re.split(r"(?<=[.!?])\s+", text)
    return [part.strip() for part in parts if part.strip()]


def _split_style_and_story(prompt: str) -> tuple[str, str]:
    # Supports "style || story" input, with graceful fallback to a single story prompt.
    if "||" in prompt:
        left, right = prompt.split("||", 1)
        style_prompt = _clean_text(left)
        story_prompt = _clean_text(right)
        if style_prompt and story_prompt:
            return style_prompt, story_prompt
    return "retro american comic print, bold inking, halftone dots", _clean_text(prompt)


def _extract_subject(story_prompt: str) -> str:
    lowered = story_prompt.lower()
    if "monkey" in lowered:
        return "Miko the monkey"
    if "detective" in lowered:
        return "The detective"
    if "robot" in lowered:
        return "The robot"
    return "The protagonist"


def _infer_genre(prompt: str) -> str:
    lowered = prompt.lower()
    if any(token in lowered for token in ["jungle", "animal", "forest", "nature"]):
        return "Adventure Fable"
    if any(token in lowered for token in ["space", "planet", "robot", "future"]):
        return "Sci-Fi"
    if any(token in lowered for token in ["magic", "dragon", "myth", "kingdom"]):
        return "Fantasy"
    if any(token in lowered for token in ["crime", "detective", "mystery"]):
        return "Mystery"
    return "Comic Drama"


def _derive_title(prompt: str) -> str:
    sentences = _split_sentences(prompt)
    base = sentences[0] if sentences else prompt
    base = re.sub(r"[^a-zA-Z0-9\s]", "", base).strip()
    words = [w for w in base.split() if w]
    if not words:
        return "Untitled Story"
    return " ".join(words[:6]).title()


def _build_visual_style(prompt: str) -> str:
    lowered = prompt.lower()
    if "jungle" in lowered:
        return "old-school comic print, halftone texture, warm paper tones, bold black ink lines"
    return "retro comic print, halftone texture, expressive ink outlines, page-ready composition"


def _truncate(text: str, max_chars: int) -> str:
    cleaned = _clean_text(text)
    if len(cleaned) <= max_chars:
        return cleaned
    return cleaned[: max_chars - 1].rstrip() + "..."


def _strip_panel_stage_tags(text: str) -> str:
    cleaned = _clean_text(text)
    # Remove prominent block headers that models often render as text in images
    cleaned = re.sub(
        r"\b(?:establishing|rising action|turning point|resolution|climax|falling action|conclusion)\b(?:\s+(?:panel|shot|beat|scene|frame))?.*?(?:[:\-]+|\]|(?=\b))",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    # Target uppercase prefixes explicitly like "ESTABLISHING PANEL:" or "RISING ACTION:"
    cleaned = re.sub(r"^(?:[A-Z\s]+PANEL|[A-Z\s]+SHOT)\s*:\s*", "", cleaned)
    cleaned = re.sub(r"\b(?:wide\s+)?establishing\s+shot\b\s*[:\-]?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bpanel\s*\d+\s*[:\-]?\s*", "", cleaned, flags=re.IGNORECASE)
    
    # Strip any trailing colons/dashes that are dangling
    cleaned = re.sub(r"^\s*[:\-]+\s*", "", cleaned)
    return _clean_text(cleaned)


def _story_beats(story_prompt: str, max_panels: int) -> list[str]:
    normalized_prompt = _strip_panel_stage_tags(story_prompt)
    sentences = _split_sentences(normalized_prompt)
    if not sentences:
        sentences = ["A character begins a journey with hope and uncertainty."]

    beats: list[str] = []
    if len(sentences) >= max_panels:
        beats = sentences[:max_panels]
    else:
        beats = sentences[:]
        while len(beats) < max_panels:
            beats.append(sentences[-1])
    return beats


def _auto_panel_count(story_prompt: str, requested_panels: int) -> int:
    bounded_requested = max(0, min(requested_panels, 8))
    if bounded_requested >= 1:
        return bounded_requested

    sentences = _split_sentences(story_prompt)
    sentence_count = len(sentences)
    word_count = len(_clean_text(story_prompt).split())

    from_sentences = max(3, min(7, sentence_count)) if sentence_count > 0 else 3
    if word_count < 40:
        from_length = 3
    elif word_count < 80:
        from_length = 4
    elif word_count < 130:
        from_length = 5
    elif word_count < 180:
        from_length = 6
    else:
        from_length = 7

    return max(from_sentences, from_length)


def _dialogue_candidate(beat: str, is_anchor: bool) -> str:
    cleaned = _strip_panel_stage_tags(beat)
    if not cleaned:
        return ""

    quote_match = re.search(r'["“]([^"”]{2,120})["”]', cleaned)
    if quote_match:
        quoted = _clean_text(quote_match.group(1))
        # Keep quotes very short
        if 2 <= len(quoted.split()) <= 8:
            return _truncate(quoted, 28)

    words = cleaned.split()
    has_emphasis = any(token in cleaned for token in ["!", "?"])
    if has_emphasis and len(words) <= 6:
        return _truncate(cleaned, 24)

    if is_anchor and len(words) <= 5:
        return _truncate(cleaned, 24)

    return ""


def _make_panels(prompt: str, max_panels: int = 0) -> list[dict[str, Any]]:
    style_prompt, story_prompt = _split_style_and_story(prompt)
    cleaned_story_prompt = _strip_panel_stage_tags(story_prompt)
    subject = _extract_subject(cleaned_story_prompt)
    target_panels = _auto_panel_count(story_prompt, max_panels)
    beats = _story_beats(cleaned_story_prompt, target_panels)

    stages = [
        {
            "camera": "dynamic medium shot",
        },
        {
            "camera": "dramatic low-angle close shot",
        },
        {
            "camera": "kinetic action shot with depth",
        },
        {
            "camera": "heroic wide shot with depth",
        },
        {
            "camera": "quiet aftermath close shot",
        },
    ]

    panels: list[dict[str, Any]] = []
    dialogue_anchor = max(0, min(target_panels - 1, target_panels // 2))
    max_dialogue_panels = 1 if target_panels <= 6 else 2
    dialogue_panels_used = 0
    for idx in range(target_panels):
        beat = beats[idx] if idx < len(beats) else beats[-1]
        stage = stages[idx % len(stages)]
        concise_beat = _truncate(_strip_panel_stage_tags(beat), 128)
        visual = (
            f"no text overlay, no labels, no captions, no typography, clean scene with NO words, "
            f"{stage['camera']}, {subject}, {concise_beat}, "
            f"high contrast ink, clean cel shading, halftone dots, vertical comic panel composition, "
            f"{style_prompt}"
        )
        is_anchor_or_final = idx == dialogue_anchor or idx == target_panels - 1
        speech = ""
        if dialogue_panels_used < max_dialogue_panels and is_anchor_or_final:
            speech = _dialogue_candidate(concise_beat, is_anchor=idx == dialogue_anchor)

        caption = ""
        dialogue: list[dict[str, str]] = []
        if speech:
            dialogue_panels_used += 1
            dialogue.append({"character": subject, "text": speech})
        panels.append(
            {
                "panel_id": idx + 1,
                "camera": stage["camera"],
                "visual_description": visual,
                "speech": speech,
                "caption": caption,
                "dialogue": dialogue,
            }
        )
    return panels


class NarrativeOrchestrator:
    """Local orchestrator with optional Featherless AI enhancement."""

    def _enhance_with_featherless(self, prompt: str) -> tuple[str, bool]:
        api_key = os.getenv("FEATHERLESS_API_KEY", "").strip()
        if not api_key:
            return prompt, False
            
        try:
            url = "https://api.featherless.ai/v1/chat/completions"
            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json"
            }
            # Leverage Featherless's OpenAI-compatible endpoint with an open weight model
            data = {
                "model": "meta-llama/Meta-Llama-3-8B-Instruct",
                "messages": [
                    {"role": "system", "content": "You are a master comic script writer. The user provides a simple idea. Expand it into a dramatic 5-sentence cinematic summary. Only return the story, no pleasantries."},
                    {"role": "user", "content": f"Make a comic story out of: {prompt}"}
                ],
                "max_tokens": 150
            }
            req = urllib.request.Request(url, data=json.dumps(data).encode("utf-8"), headers=headers)
            with urllib.request.urlopen(req, timeout=10) as response:
                result = json.loads(response.read().decode("utf-8"))
                enhanced = result["choices"][0]["message"]["content"].strip()
                return enhanced if enhanced else prompt, True
        except Exception as e:
            print(f"Featherless API error: {e}")
            return prompt, False

    def generate(self, user_prompt: str, max_panels: int = 0) -> dict[str, Any]:
        prompt = _clean_text(user_prompt)
        style_prompt, story_prompt = _split_style_and_story(prompt)
        
        enhanced_story, utilized_featherless = self._enhance_with_featherless(story_prompt)
        
        genre = _infer_genre(prompt)
        bounded_panels = _auto_panel_count(enhanced_story, max_panels)
        script = ScriptPayload(
            title=_derive_title(enhanced_story),
            genre=genre,
            panels=_make_panels(f"{style_prompt} || {enhanced_story}", max_panels=bounded_panels),
        )
        
        critique = "Local free-mode generation enabled."
        if utilized_featherless:
            critique = "Prompt intelligently enhanced via Featherless AI open-weights inference."

        return {
            "script": script.model_dump(),
            "visual_style": f"{_build_visual_style(enhanced_story)}, {style_prompt}",
            "planning_version": "panel-plan-v4" if utilized_featherless else "panel-plan-v3",
            "critique": critique,
            "approved": True,
            "revision_count": 0,
        }


orchestrator = NarrativeOrchestrator()


def generate_story(user_prompt: str, max_panels: int = 0) -> dict[str, Any]:
    return orchestrator.generate(user_prompt, max_panels=max_panels)
