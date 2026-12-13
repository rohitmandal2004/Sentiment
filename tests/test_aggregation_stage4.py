"""
tests/test_aggregation_stage4.py
--------------------------------
Unit and API tests for Stage 4: Fair Aggregation and Ranking.
"""

import sys
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.aggregation.stats import (
    bayesian_shrinkage_interval,
    compare_score_intervals,
    ensure_single_dataset_scope,
    wilson_score_interval,
)
from backend.main import app
from backend.nlp_pipeline import (
    compute_feature_breakdown,
    compute_monthly_trend_with_spikes,
    compute_ranking,
)


def test_wilson_score_interval_known_values():
    # Known exact 95% Wilson CI for 80/100: ~ [71.1%, 86.7%]
    res = wilson_score_interval(successes=80, total=100, z=1.96, scale=100.0)
    assert res["value"] == 80.0
    assert res["review_count"] == 100
    assert 70.5 <= res["lower_bound"] <= 71.5
    assert 86.2 <= res["upper_bound"] <= 87.2

    # Tiny sample: 2/2 raw is 100%, but lower bound must drop drastically
    tiny = wilson_score_interval(successes=2, total=2, z=1.96, scale=100.0)
    assert tiny["value"] == 100.0
    assert tiny["lower_bound"] < 40.0
    assert tiny["upper_bound"] == 100.0


def test_bayesian_shrinkage_pulls_small_sample_and_widens_bounds():
    small = bayesian_shrinkage_interval(
        values=[100.0, 100.0, 100.0],
        global_mean=10.0,
        global_std=50.0,
        prior_strength=20.0,
        z=1.96,
    )
    large = bayesian_shrinkage_interval(
        values=[80.0] * 100 + [60.0] * 100,
        global_mean=10.0,
        global_std=50.0,
        prior_strength=20.0,
        z=1.96,
    )
    # 3*100 + 20*10 = 500 / 23 = 21.74 (much lower than raw 100.0)
    assert abs(small["value"] - 21.74) < 0.05
    assert small["raw_value"] == 100.0
    assert large["value"] > small["value"]

    small_width = small["upper_bound"] - small["lower_bound"]
    large_width = large["upper_bound"] - large["lower_bound"]
    assert small_width > large_width * 2.0


def test_significance_overlap_rule():
    # Heavily overlapping intervals -> not significant
    a = {"value": 32.0, "lower_bound": 24.0, "upper_bound": 40.0}
    b = {"value": 29.0, "lower_bound": 21.0, "upper_bound": 37.0}
    cmp_overlap = compare_score_intervals(a, b, overlap_threshold=0.50)
    assert cmp_overlap["status"] == "not significant"
    assert cmp_overlap["is_significant"] is False
    assert cmp_overlap["overlap_ratio"] >= 0.50

    # Clearly separated intervals -> significant
    c = {"value": 60.0, "lower_bound": 54.0, "upper_bound": 66.0}
    d = {"value": 20.0, "lower_bound": 12.0, "upper_bound": 28.0}
    cmp_sep = compare_score_intervals(c, d, overlap_threshold=0.50)
    assert cmp_sep["status"] == "significant"
    assert cmp_sep["is_significant"] is True
    assert cmp_sep["overlap_ratio"] == 0.0


def test_minimum_feature_threshold_returns_insufficient_data():
    aspects_df = pd.DataFrame(
        [
            {
                "app_name": "TinyApp",
                "aspect": "delivery_time",
                "sentiment_score": 0.9,
                "sentiment_label": "positive",
            }
            for _ in range(4)
        ]
        + [
            {
                "app_name": "TinyApp",
                "aspect": "pricing_fees",
                "sentiment_score": -0.5,
                "sentiment_label": "negative",
            }
            for _ in range(12)
        ]
    )
    fb = compute_feature_breakdown("TinyApp", aspects_df, min_reviews=10)
    assert fb["delivery_time"]["status"] == "insufficient data"
    assert fb["delivery_time"]["score_100"] == "insufficient data"
    assert fb["delivery_time"]["score"]["value"] == "insufficient data"
    assert fb["delivery_time"]["score"]["review_count"] == 4

    assert fb["pricing_fees"]["status"] == "ok"
    assert isinstance(fb["pricing_fees"]["score_100"], float)
    assert fb["pricing_fees"]["score"]["review_count"] == 12


def test_never_mix_datasets_or_domains_in_ranking():
    mixed_reviews = pd.DataFrame(
        [
            {
                "app_name": "AppA",
                "dataset_id": "ds1",
                "domain": "food_delivery",
                "hf_label": "positive",
                "hf_signed_score": 0.8,
                "rating": 5,
            },
            {
                "app_name": "AppB",
                "dataset_id": "ds2",
                "domain": "food_delivery",
                "hf_label": "negative",
                "hf_signed_score": -0.8,
                "rating": 1,
            },
        ]
    )
    mixed_aspects = pd.DataFrame(columns=["app_name", "aspect", "sentiment_score", "sentiment_label"])
    with pytest.raises(ValueError, match="Cannot mix"):
        ensure_single_dataset_scope(mixed_reviews, mixed_aspects)
    with pytest.raises(ValueError, match="Cannot mix"):
        compute_ranking(mixed_reviews, mixed_aspects)

    # Scoped by dataset_id succeeds cleanly
    scoped = compute_ranking(mixed_reviews, mixed_aspects, dataset_id="ds1", domain="food_delivery")
    assert len(scoped) == 1
    assert scoped[0]["app_name"] == "AppA"


def test_rolling_window_trend_and_documented_spike_rule():
    rows = []
    for idx, month in enumerate(["2026-01", "2026-02", "2026-03", "2026-04"]):
        for i in range(10):
            is_neg = (month == "2026-04" and i < 8) or (month != "2026-04" and i < 1)
            rows.append(
                {
                    "app_name": "RollApp",
                    "date": f"{month}-10",
                    "hf_label": "negative" if is_neg else "positive",
                    "hf_signed_score": -0.7 if is_neg else 0.7,
                    "preprocessed_tokens": "late rider" if is_neg else "great food",
                }
            )
    df = pd.DataFrame(rows)
    trend, meta = compute_monthly_trend_with_spikes(df, "RollApp")
    assert len(trend) == 4
    assert "rolling_avg_sentiment" in trend[0]
    assert "positive_rate" in trend[0]
    assert "lower_bound" in trend[0]["positive_rate"]
    assert "rule" in meta and "rolling_window_months" in meta
    assert meta["alerts"][0]["month"] == "2026-04"


def test_stage4_fields_in_api_endpoints():
    with TestClient(app) as client:
        apps_resp = client.get("/apps")
        assert apps_resp.status_code == 200
        apps_json = apps_resp.json()
        first_app = apps_json["apps"][0]
        assert "positive_rate" in first_app
        assert {"value", "lower_bound", "upper_bound", "review_count"}.issubset(
            first_app["positive_rate"].keys()
        )
        assert {"value", "lower_bound", "upper_bound", "review_count"}.issubset(
            first_app["sentiment_score"].keys()
        )

        rank_resp = client.get("/ranking")
        assert rank_resp.status_code == 200
        rank_json = rank_resp.json()
        assert "pairwise_significance" in rank_json
        top = rank_json["rankings"][0]
        assert {"value", "lower_bound", "upper_bound", "review_count"}.issubset(
            top["score_details"].keys()
        )
        assert "significance_vs_next" in top
        assert "significance_note" in top
