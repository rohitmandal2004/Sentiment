"""
tests/test_feature_emotion.py
-----------------------------
Tests for Feature 2: Emotion Detection (`j-hartmann/emotion-english-distilroberta-base`),
per-app emotion breakdown, per-feature dominant emotion, and Try-It emotion output.
"""

import sys
from pathlib import Path

from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.main import app
from backend.nlp_pipeline import EMOTION_LABELS


def test_emotion_detection_in_detail_and_analyze():
    with TestClient(app) as client:
        detail = client.get("/apps/Swiggy").json()
        assert "emotion_breakdown" in detail
        emotions = {e["emotion"] for e in detail["emotion_breakdown"]}
        assert emotions == set(EMOTION_LABELS)
        for feat in detail["features"]:
            assert feat["dominant_emotion"] in set(EMOTION_LABELS)

        res = client.post(
            "/analyze",
            json={"review_text": "I am furious because the delivery was 60 minutes late and food was ice cold!"},
        )
        assert res.status_code == 200
        body = res.json()
        assert "emotion" in body
        assert body["emotion"]["label"] in set(EMOTION_LABELS)
        assert body["detected_features"][0]["dominant_emotion"] in set(EMOTION_LABELS)
