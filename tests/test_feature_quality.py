"""
tests/test_feature_quality.py
-----------------------------
Tests for Feature 7: 'possibly low-quality' review flags (never 'fake')
and the `exclude_low_quality` toggle across /apps and /ranking.
"""

import sys
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.main import app
from backend.nlp_pipeline import flag_low_quality_reviews


def test_low_quality_heuristics():
    df = pd.DataFrame(
        [
            {"app_name": "Swiggy", "original_text": "GOOD GOOD GOOD FOOD!!!", "cleaned_text": "GOOD GOOD GOOD FOOD!!!"},
            {"app_name": "Swiggy", "original_text": "Best delivery app ever used", "cleaned_text": "Best delivery app ever used"},
            {"app_name": "Zomato", "original_text": "Food arrived warm and the rider was polite during dinner rush.", "cleaned_text": "Food arrived warm and the rider was polite during dinner rush."},
            {"app_name": "Blinkit", "original_text": "Same copy paste template review across apps", "cleaned_text": "Same copy paste template review across apps"},
            {"app_name": "Zepto", "original_text": "Same copy paste template review across apps", "cleaned_text": "Same copy paste template review across apps"},
        ]
    )
    flagged = flag_low_quality_reviews(df)
    assert flagged.loc[0, "is_low_quality"] == 1
    assert "possibly low-quality" in flagged.loc[0, "quality_flag_reason"]
    assert "fake" not in flagged.loc[0, "quality_flag_reason"].lower()
    assert flagged.loc[1, "is_low_quality"] == 1  # very short
    assert flagged.loc[2, "is_low_quality"] == 0  # genuine detailed review
    assert flagged.loc[3, "is_low_quality"] == 1  # duplicated across users/apps
    assert flagged.loc[4, "is_low_quality"] == 1


def test_exclude_low_quality_filter_in_api():
    with TestClient(app) as client:
        all_apps = client.get("/apps").json()
        filtered_apps = client.get("/apps?exclude_low_quality=true").json()
        assert "low_quality_count" in all_apps
        assert filtered_apps["total_reviews"] <= all_apps["total_reviews"]

        rank_filtered = client.get("/ranking?exclude_low_quality=true").json()
        assert rank_filtered["exclude_low_quality"] is True
        assert "rank_change" in rank_filtered["rankings"][0]
        assert "score_change" in rank_filtered["rankings"][0]
