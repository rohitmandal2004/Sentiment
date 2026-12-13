"""
tests/test_step2_food_taxonomy.py
--------------------------------
Tests for Step 1 (Food Delivery Domain Cleanup) & Step 2 (Fixed 9-Aspect
Food Delivery Taxonomy with English/Hinglish phrases, negation, and contrast).
"""

import sys
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import backend.main as main_mod
from backend.nlp_pipeline import (
    ASPECT_ORDER,
    analyze_single_review,
    apply_negation_adjustment,
    detect_aspects_in_clause,
    split_into_clauses,
)
from backend.pipeline.ingestion import auto_detect_column_mapping, validate_and_clean_with_report


def test_fixed_nine_food_delivery_aspects_loaded():
    expected = {
        "delivery_time",
        "food_quality",
        "packaging",
        "order_accuracy",
        "delivery_partner",
        "app_experience",
        "customer_support",
        "pricing_fees",
        "offers",
    }
    assert set(ASPECT_ORDER) == expected


def test_english_and_hinglish_phrase_detection():
    samples = [
        ("Rider kept me waiting for 50 minutes and arrived bahut late", "delivery_time"),
        ("Khana bilkul thanda aur stale tha, zero swaad", "food_quality"),
        ("Curry spilled inside bag and box packing gir gaya", "packaging"),
        ("Received galat order and sweet item nahi aaya", "order_accuracy"),
        ("Delivery boy had very rude behaviour and cancelled", "delivery_partner"),
        ("App payment failed after update and tracking freeze", "app_experience"),
        ("Never got my refund from customer support chat, paisa wapas nahi mila", "customer_support"),
        ("Hidden charges and surge delivery fee made bill mehnga", "pricing_fees"),
        ("Zomato gold promo code coupon not working at checkout", "offers"),
    ]
    for text, expected_aspect in samples:
        matched = detect_aspects_in_clause(text)
        assert expected_aspect in matched, f"Expected {expected_aspect} in {matched} for: {text}"


def test_negation_and_contrast_clause_handling():
    clauses = split_into_clauses("Khana bahut fresh tha lekin delivery bahut late thi par price mehnga nahi hai")
    assert len(clauses) == 3

    # Positive flipped negations
    pos_sc1, pos_lbl1 = apply_negation_adjustment("Delivery was not late at all", -0.2, "negative")
    assert pos_lbl1 == "positive" and pos_sc1 > 0

    pos_sc2, pos_lbl2 = apply_negation_adjustment("Delivery late nahi tha aur time pe aaya", -0.1, "neutral")
    assert pos_lbl2 == "positive" and pos_sc2 > 0

    # Negative failure negations stay negative
    neg_sc1, neg_lbl1 = apply_negation_adjustment("I never got my refund from support", 0.1, "neutral")
    assert neg_lbl1 == "negative" and neg_sc1 < 0

    neg_sc2, neg_lbl2 = apply_negation_adjustment("Promo coupon was not working on checkout", 0.2, "positive")
    assert neg_lbl2 == "negative" and neg_sc2 < 0

    # Live analysis splits contrast + negation cleanly
    live = analyze_single_review("Food taste was fresh lekin rider kept me waiting and never got my refund.")
    feats = {f["feature"]: f["sentiment"] for f in live["detected_features"]}
    assert "food_quality" in feats
    assert "delivery_time" in feats or "delivery_partner" in feats
    assert feats.get("customer_support") == "negative"


def test_domain_cleanup_rejects_other_domains_and_keeps_optional_columns():
    cols = ["app_name", "review_text", "rating", "date", "city", "order_type"]
    auto_map = auto_detect_column_mapping(cols)
    assert auto_map["city"] == "city"
    assert auto_map["order_type"] == "order_type"

    raw_df = pd.DataFrame(
        [
            {
                "app_name": "Swiggy",
                "review_text": "Food taste was fresh and delivery arrived fast in Pune",
                "rating": 5,
                "date": "2026-10-01",
            }
        ]
    )
    valid_df, _ = validate_and_clean_with_report(raw_df, auto_detect_column_mapping(list(raw_df.columns)))
    # Never invent city or order_type if omitted
    assert valid_df.iloc[0]["city"] == ""
    assert valid_df.iloc[0]["order_type"] == ""

    main_mod.reset_rate_limiter()
    with TestClient(main_mod.app) as client:
        # Non-food domain rejected cleanly
        bad = client.post(
            "/api/v1/datasets",
            files={"file": ("phones.csv", b"app_name,review_text\nPhoneX,Great battery and crisp display\n", "text/csv")},
            data={"domain": "smartphones"},
        )
        assert bad.status_code == 400
        assert "food delivery" in bad.json()["detail"].lower()

        # Fixed aspects returned & optional suggest endpoint available
        asp_res = client.get("/api/v1/datasets/default/aspects")
        assert asp_res.status_code == 200
        assert len(asp_res.json()["aspects"]) == 9

        sug_res = client.post("/api/v1/datasets/default/aspects/suggest")
        assert sug_res.status_code == 200
        assert "suggestions" in sug_res.json()

