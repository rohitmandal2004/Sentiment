"""
tests/test_feature_topics.py
----------------------------
Tests for Feature 3: Complaint Topic Finder (TF-IDF + KMeans clustering on negative reviews).
"""

import sys
from pathlib import Path

from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.main import app


def test_complaint_topics_per_app():
    with TestClient(app) as client:
        detail = client.get("/apps/BigBasket").json()
        topics = detail.get("complaint_topics", [])
        assert len(topics) >= 2
        for topic in topics:
            assert topic["label"]
            assert topic["review_count"] >= 1
            assert len(topic["example_reviews"]) <= 3
            assert len(topic["all_reviews"]) == topic["review_count"]
