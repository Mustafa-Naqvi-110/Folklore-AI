from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from ultralytics import YOLO


@dataclass
class FaceBox:
    x1: int
    y1: int
    x2: int
    y2: int
    confidence: float


class BubbleLayoutEngine:
    def __init__(self, yolo_model_path: str = "yolov8n-face.pt") -> None:
        self.yolo_model_path = yolo_model_path
        self._yolo: YOLO | None = None

    @property
    def yolo(self) -> YOLO | None:
        if self._yolo is not None:
            return self._yolo
        try:
            self._yolo = YOLO(self.yolo_model_path)
        except Exception:
            self._yolo = None
        return self._yolo

    def detect_faces(self, image: np.ndarray) -> list[FaceBox]:
        model = self.yolo
        if model is not None:
            results = model.predict(image, verbose=False)
            boxes: list[FaceBox] = []
            for result in results:
                if result.boxes is None:
                    continue
                for b in result.boxes:
                    x1, y1, x2, y2 = (int(v) for v in b.xyxy[0].tolist())
                    conf = float(b.conf[0].item()) if b.conf is not None else 0.0
                    boxes.append(FaceBox(x1=x1, y1=y1, x2=x2, y2=y2, confidence=conf))
            if boxes:
                return boxes

        # OpenCV fallback when YOLO face weights are unavailable.
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        classifier = cv2.CascadeClassifier(
            str(Path(cv2.data.haarcascades) / "haarcascade_frontalface_default.xml")
        )
        detections = classifier.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5)
        return [
            FaceBox(x1=int(x), y1=int(y), x2=int(x + w), y2=int(y + h), confidence=0.45)
            for (x, y, w, h) in detections
        ]

    def _build_empty_space_map(self, image: np.ndarray, faces: list[FaceBox]) -> np.ndarray:
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(gray, 90, 180)
        obstacle = cv2.dilate(edges, np.ones((3, 3), np.uint8), iterations=1)
        obstacle = np.where(obstacle > 0, 255, 0).astype(np.uint8)

        # Mark detected faces as blocked areas so speech bubbles avoid them.
        for face in faces:
            pad = 20
            x1 = max(face.x1 - pad, 0)
            y1 = max(face.y1 - pad, 0)
            x2 = min(face.x2 + pad, image.shape[1] - 1)
            y2 = min(face.y2 + pad, image.shape[0] - 1)
            obstacle[y1:y2, x1:x2] = 255

        free_map = cv2.bitwise_not(obstacle)
        distance = cv2.distanceTransform(free_map, cv2.DIST_L2, 5)
        return distance

    def propose_bubble(
        self,
        image: np.ndarray,
        speaker_face_index: int = 0,
        bubble_size: tuple[int, int] = (220, 120),
    ) -> dict[str, Any]:
        faces = self.detect_faces(image)
        distance_map = self._build_empty_space_map(image, faces)

        _, _, _, max_loc = cv2.minMaxLoc(distance_map)
        center_x, center_y = int(max_loc[0]), int(max_loc[1])

        if faces:
            speaker = faces[min(max(speaker_face_index, 0), len(faces) - 1)]
            sx = (speaker.x1 + speaker.x2) // 2
            sy = speaker.y1
            # Blend highest-empty-space point with speaker locality for natural reading order.
            center_x = int(0.62 * center_x + 0.38 * sx)
            center_y = int(0.62 * center_y + 0.38 * max(sy - 40, 10))

        width, height = bubble_size
        x = int(np.clip(center_x - width // 2, 0, image.shape[1] - width))
        y = int(np.clip(center_y - height // 2, 0, image.shape[0] - height))

        tail = None
        if faces:
            speaker = faces[min(max(speaker_face_index, 0), len(faces) - 1)]
            tail = {
                "x": int((speaker.x1 + speaker.x2) / 2),
                "y": int((speaker.y1 + speaker.y2) / 2),
            }

        return {
            "bubble": {"x": x, "y": y, "width": width, "height": height},
            "tail": tail,
            "faces": [face.__dict__ for face in faces],
        }


layout_engine = BubbleLayoutEngine()


def find_bubble_coordinates(image_path: str, speaker_face_index: int = 0) -> dict[str, Any]:
    image = cv2.imread(image_path)
    if image is None:
        raise FileNotFoundError(f"Could not read panel image: {image_path}")
    return layout_engine.propose_bubble(image, speaker_face_index=speaker_face_index)
