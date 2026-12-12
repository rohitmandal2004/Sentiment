"""
tests/test_feature_spikes.py
----------------------------
Tests for Feature 4: Monthly Sentiment Spike Alerts (> mean + 1.5 * std).
"""

import sys
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.main import app
from backend.nlp_pipeline import compute_monthly_trend_with_spikes


def test_spike_detection_logic_flags_outlier_month():
    # 5 normal months (~10% negative) + 1 clear spike month (90% negative)
    rows = []
    for month_idx, month in enumerate(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"]):
        neg_count = 9 if month == "2026-05" else 1
        for i in range(10):
            is_neg = i < neg_count
            rows.append(
                {
                    "app_name": "TestApp",
                    "date": f"{month}-10",
                    "hf_label": "negative" if is_neg else "positive",
                    "hf_signed_score": -0.8 if is_neg else 0.8,
                    "preprocessed_tokens": "crash payment bug" if is_neg else "fast delivery fresh",
                }
            )
    df = pd.DataFrame(rows)
    trend, spike_meta = compute_monthly_trend_with_spikes(df, "TestApp")
    assert len(trend) == 6
    flagged = [m for m in trend if m["is_spike"]]
    assert len(flagged) == 1
    assert flagged[0]["month"] == "2026-05"
    assert len(spike_meta["alerts"]) == 1
    assert spike_meta["alerts"][0]["top_complaint_words"][0]["word"] in {"crash", "payment", "bug"}


def test_spike_alerts_in_api():
    with TestClient(app) as client:
        detail = client.get("/apps/Swiggy").json()
        assert "spike_alerts" in detail
        assert "threshold_pct" in detail["spike_alerts"]
        assert isinstance(detail["spike_alerts"]["alerts"], list)
