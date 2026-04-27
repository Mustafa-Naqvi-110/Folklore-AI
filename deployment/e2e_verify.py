from __future__ import annotations

import os
import sys
from pathlib import Path

import requests

BASE_URL = os.getenv("BASE_URL", "http://localhost:8000").rstrip("/")
USERNAME = os.getenv("USERNAME", "folklore")
PASSWORD = os.getenv("PASSWORD", "folklore-dev")


def fail(msg: str) -> None:
    print(f"E2E FAIL: {msg}")
    sys.exit(1)


def ok(msg: str) -> None:
    print(f"OK: {msg}")


def main() -> None:
    health = requests.get(f"{BASE_URL}/health", timeout=20)
    if health.status_code != 200:
        fail(f"health status {health.status_code}")
    ok("health")

    token_res = requests.post(
        f"{BASE_URL}/auth/token",
        json={"username": USERNAME, "password": PASSWORD},
        timeout=20,
    )
    if token_res.status_code != 200:
        fail(f"auth/token status {token_res.status_code}: {token_res.text}")

    token_body = token_res.json()
    access = token_body.get("access_token")
    refresh = token_body.get("refresh_token")
    if not access or not refresh:
        fail("missing access or refresh token")
    ok("token issuance")

    refresh_res = requests.post(
        f"{BASE_URL}/auth/refresh",
        json={"refresh_token": refresh},
        timeout=20,
    )
    if refresh_res.status_code != 200:
        fail(f"auth/refresh status {refresh_res.status_code}: {refresh_res.text}")
    access2 = refresh_res.json().get("access_token")
    if not access2:
        fail("refresh response missing access token")
    ok("token refresh and rotation")

    headers = {"Authorization": f"Bearer {access2}", "Content-Type": "application/json"}
    story_res = requests.post(
        f"{BASE_URL}/storyboard",
        json={
            "prompt": "A wandering archivist opens a memory gate in a ruined temple.",
            "style_profile": "mythic",
            "consistency_profile": "strict",
        },
        headers=headers,
        timeout=240,
    )
    if story_res.status_code != 200:
        fail(f"storyboard status {story_res.status_code}: {story_res.text}")

    story_body = story_res.json()
    panels = story_body.get("panels", [])
    if not panels:
        fail("storyboard returned no panels")
    ok("storyboard generation")

    first = panels[0]
    image_path = first.get("image_path")
    image_url = first.get("image_url")
    if not image_path or not Path(image_path).exists():
        fail("first panel image path missing on disk")
    if not image_url:
        fail("first panel image url missing")
    ok("image outputs")

    export_res = requests.post(
        f"{BASE_URL}/export/pdf",
        json={
            "image_paths": [panel.get("image_path") for panel in panels],
            "output_name": "e2e_story",
            "metadata": {"title": "E2E Story"},
        },
        headers=headers,
        timeout=60,
    )
    if export_res.status_code != 200:
        fail(f"export status {export_res.status_code}: {export_res.text}")
    ok("pdf export")

    print("E2E PASS")


if __name__ == "__main__":
    main()
