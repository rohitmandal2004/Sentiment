"""
tests/test_feature_mismatches.py
--------------------------------
Tests for Feature 6: Rating vs Text Mismatch detection and star-rating reliability.
"""

import sys
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.main import app
from backend.nlp_pipeline import compute_rating_mismatches


def test_rating_mismatch_logic():
    df = pd.DataFrame(
        [
            {"id": 1, "app_name": "Swiggy", "rating": 5, "hf_label": "negative", "hf_confidence": 0.92, "original_text": "Cold food and terrible service", "date": "2026-08-01"},
            {"id": 2, "app_name": "Zomato", "rating": 1, "hf_label": "positive", "hf_confidence": 0.89, "original_text": "Fast rider and delicious meal", "date": "2026-08-02"},
            {"id": 3, "app_name": "Blinkit", "rating": 5, "hf_label": "positive", "hf_confidence": 0.95, "original_text": "Great delivery!", "date": "2026-08-03"},
        ]
    )
    res = compute_rating_mismatches(df)
    assert res["strong_mismatch_count"] == 2
    assert res["exact_agreement_pct"] == 33.3
    assert len(res["mismatches"]) == 2


def test_mismatches_endpoint():
    with TestClient(app) as client:
        res = client.get("/mismatches")
        assert res.status_code == 200
        body = res.json()
        assert body["total_reviews"] == 2000
        assert "reliability_summary" in body
        assert "exact_agreement_pct" in body
