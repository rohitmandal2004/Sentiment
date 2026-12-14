"""
tests/test_steps5_8.py
----------------------
End-to-end verification tests for Steps 5–8 of the SpiceMeter food-delivery
narrowing plan:
  - Step 5: Food delivery insights, same-app_type comparisons, calendar `"possible"` labels
  - Step 6: Conditional city & order_type filters (never inventing missing values)
  - Step 7: Quality report domain metrics & non-overlapping date-range blocking
  - Step 8: 400+ labeled evaluation dataset + aspect P/R, party acc & language split
"""

from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.aggregation.stats import DateRangeMismatchError, check_date_range_overlap
from backend.eval.evaluator import run_full_evaluation
from backend.main import _apply_common_filters, _get_available_filter_options, app


def test_step5_insights_and_app_type_isolation():
    with TestClient(app) as client:
        ins_res = client.get("/insights")
        assert ins_res.status_code == 200
        ins = ins_res.json()
        assert len(ins["per_app"]) >= 2
        assert len(ins["peak_complaint_themes"]) >= 1
        assert "restaurant_delivery" in ins["rankings_by_app_type"]
        assert "quick_commerce" in ins["rankings_by_app_type"]
        for app_ins in ins["per_app"]:
            assert "platform_strength" in app_ins
            assert "platform_weakness" in app_ins
            assert app_ins["calendar_effects"]["status"] == "possible"

        # Strict app_type blocks mixing Restaurant Delivery (Swiggy) with Quick Commerce (Blinkit)
        strict_res = client.get("/compare?a=Swiggy&b=Blinkit&strict_app_type=true")
        assert strict_res.status_code == 400
        assert strict_res.json()["error"]["code"] == "APP_TYPE_MISMATCH"

        # Non-strict returns 200 with clear warning
        warn_res = client.get("/compare?a=Swiggy&b=Blinkit")
        assert warn_res.status_code == 200
        assert warn_res.json()["app_type_mismatch"] is True
        assert warn_res.json()["app_type_warning"]

        # Filtering ranking by app_type keeps only that peer group
        rd_rank = client.get("/ranking?app_type=restaurant_delivery")
        assert rd_rank.status_code == 200
        names = {r["app_name"] for r in rd_rank.json()["rankings"]}
        assert names == {"Swiggy", "Zomato", "EatSure", "Magicpin", "EatClub", "Domino's"}


def test_step6_conditional_city_and_order_type_filters():
    no_meta_df = pd.DataFrame(
        [
            {"id": 1, "app_name": "Swiggy", "city": "", "order_type": "", "date": "2026-05-01"},
            {"id": 2, "app_name": "Zomato", "city": "", "order_type": "", "date": "2026-05-02"},
        ]
    )
    opts_empty = _get_available_filter_options(no_meta_df)
    assert opts_empty["has_city"] is False
    assert opts_empty["has_order_type"] is False
    assert opts_empty["cities"] == []
    assert opts_empty["order_types"] == []

    with_meta_df = pd.DataFrame(
        [
            {"id": 1, "app_name": "Swiggy", "city": "Bengaluru", "order_type": "dinner", "date": "2026-05-01"},
            {"id": 2, "app_name": "Zomato", "city": "Mumbai", "order_type": "grocery", "date": "2026-05-02"},
        ]
    )
    opts_rich = _get_available_filter_options(with_meta_df)
    assert opts_rich["has_city"] is True
    assert opts_rich["cities"] == ["Bengaluru", "Mumbai"]
    assert opts_rich["has_order_type"] is True
    assert opts_rich["order_types"] == ["dinner", "grocery"]

    asp_df = pd.DataFrame([{"review_id": 1, "aspect": "delivery_time"}, {"review_id": 2, "aspect": "packaging"}])
    f_r, f_a = _apply_common_filters(with_meta_df, asp_df, city="Bengaluru", order_type="dinner")
    assert len(f_r) == 1
    assert f_r.iloc[0]["app_name"] == "Swiggy"
    assert f_a["review_id"].tolist() == [1]


def test_step7_quality_report_and_date_overlap_blocking():
    with TestClient(app) as client:
        q_res = client.get("/datasets/default/quality-report")
        assert q_res.status_code == 200
        qr = q_res.json()
        assert "reviews_per_app" in qr
        assert "date_range_per_app" in qr
        assert "aspect_coverage_pct" in qr
        assert qr["aspect_coverage_pct"] > 0

    disjoint_df = pd.DataFrame(
        [
            {"app_name": "Swiggy", "date": "2025-01-05"},
            {"app_name": "Swiggy", "date": "2025-02-15"},
            {"app_name": "Zomato", "date": "2026-06-05"},
            {"app_name": "Zomato", "date": "2026-08-20"},
        ]
    )
    try:
        check_date_range_overlap(disjoint_df, enforce=True)
        assert False, "Expected DateRangeMismatchError for disjoint date periods"
    except DateRangeMismatchError as exc:
        assert "Zomato" in str(exc) and "Swiggy" in str(exc)

    overlapping_df = pd.DataFrame(
        [
            {"app_name": "Swiggy", "date": "2026-05-01"},
            {"app_name": "Swiggy", "date": "2026-09-01"},
            {"app_name": "Zomato", "date": "2026-06-01"},
            {"app_name": "Zomato", "date": "2026-10-01"},
        ]
    )
    _, _, overlap_meta = check_date_range_overlap(overlapping_df, enforce=True)
    assert overlap_meta["has_mismatch"] is False
    assert overlap_meta["suggested_common_range"]["start_date"] == "2026-06-01"


def test_step8_expanded_evaluation_and_food_submetrics():
    df = pd.read_csv(PROJECT_ROOT / "data" / "labeled_sample.csv", encoding="utf-8")
    assert len(df) >= 400
    for col in ("human_label", "aspect", "aspect_sentiment", "responsible_party", "language"):
        assert col in df.columns
        assert (df[col].astype(str).str.strip() != "").all()

    hinglish_count = int((df["language"].str.lower() == "hinglish").sum())
    mixed_or_sarcastic = int(
        df["tag"].fillna("").apply(lambda t: ("mixed" in t) or ("sarcasm" in t)).sum()
    )
    assert hinglish_count >= 100
    assert mixed_or_sarcastic >= 60

    report = run_full_evaluation(save_json=False)
    assert report["dataset"]["label_source"] == "human_labels"
    assert report["dataset"]["total_rows"] >= 400
    food_m = report["overall"]["food_delivery_metrics"]
    assert food_m["aspect_detection"]["precision"] > 0.7
    assert food_m["aspect_detection"]["recall"] > 0.7
    assert food_m["aspect_sentiment"]["accuracy"] > 0.65
    assert food_m["responsible_party"]["accuracy"] > 0.75
    assert "english" in food_m["language_split"]
    assert "hinglish" in food_m["language_split"]
