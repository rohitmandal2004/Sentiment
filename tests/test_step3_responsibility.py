"""
tests/test_step3_responsibility.py
----------------------------------
Tests for Step 3: Responsibility Tagging (`platform`, `delivery_partner`, `restaurant`),
override rules, `platform_score` vs `overall_experience_score`, default platform ranking
with toggle, and `"Where complaints come from"` negative-mention breakdown.
"""

import sys
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import backend.main as main_mod
from backend.nlp_pipeline import (
    ASPECT_DEFAULT_PARTY,
    PLATFORM_ASPECTS,
    compute_party_complaint_breakdown,
    compute_ranking,
    infer_responsible_party,
)


def test_default_party_mapping_and_text_override_rules():
    assert ASPECT_DEFAULT_PARTY["app_experience"] == "platform"
    assert ASPECT_DEFAULT_PARTY["delivery_partner"] == "delivery_partner"
    assert ASPECT_DEFAULT_PARTY["food_quality"] == "restaurant"
    assert PLATFORM_ASPECTS == {"app_experience", "customer_support", "pricing_fees", "offers"}

    # Explicit overrides when text points elsewhere
    assert infer_responsible_party("order_accuracy", "the app charged me twice for one order") == "platform"
    assert infer_responsible_party("customer_support", "the restaurant forgot the sauce packets") == "restaurant"
    assert infer_responsible_party("packaging", "the rider spilled the curry box") == "delivery_partner"
    assert infer_responsible_party("delivery_time", "the restaurant took 45 minutes to pack") == "restaurant"


def test_platform_vs_overall_score_and_default_ranking():
    # AppA: great platform aspects (app/support/fees), weak restaurant food
    # AppB: weak platform aspects (crashes/fees/no refund), great restaurant food
    reviews = []
    aspects = []
    rid = 1
    for _ in range(15):
        reviews.append(
            {
                "id": rid,
                "app_name": "AppA",
                "hf_label": "positive",
                "hf_signed_score": 0.6,
                "rating": 4,
            }
        )
        aspects.append({"review_id": rid, "app_name": "AppA", "aspect": "app_experience", "sentiment_label": "positive", "sentiment_score": 0.9, "responsible_party": "platform"})
        aspects.append({"review_id": rid, "app_name": "AppA", "aspect": "food_quality", "sentiment_label": "negative", "sentiment_score": -0.8, "responsible_party": "restaurant"})
        rid += 1

        reviews.append(
            {
                "id": rid,
                "app_name": "AppB",
                "hf_label": "positive",
                "hf_signed_score": 0.6,
                "rating": 4,
            }
        )
        aspects.append({"review_id": rid, "app_name": "AppB", "aspect": "app_experience", "sentiment_label": "negative", "sentiment_score": -0.9, "responsible_party": "platform"})
        aspects.append({"review_id": rid, "app_name": "AppB", "aspect": "food_quality", "sentiment_label": "positive", "sentiment_score": 0.9, "responsible_party": "restaurant"})
        aspects.append({"review_id": rid, "app_name": "AppB", "aspect": "packaging", "sentiment_label": "positive", "sentiment_score": 0.9, "responsible_party": "restaurant"})
        rid += 1

    r_df = pd.DataFrame(reviews)
    a_df = pd.DataFrame(aspects)

    # Default (platform): AppA beats AppB because AppA platform score >> AppB platform score
    plat_ranked = compute_ranking(r_df, a_df, score_mode="platform")
    assert plat_ranked[0]["app_name"] == "AppA"
    assert plat_ranked[0]["platform_score"] > plat_ranked[1]["platform_score"]

    # Toggle to overall: AppB catches up / leads because 2 positive restaurant aspects boost overall score
    overall_ranked = compute_ranking(r_df, a_df, score_mode="overall")
    assert overall_ranked[0]["app_name"] == "AppB"
    assert overall_ranked[0]["overall_experience_score"] > overall_ranked[1]["overall_experience_score"]

    # Party complaints breakdown
    party_b = compute_party_complaint_breakdown("AppB", a_df)
    assert party_b["total_negative_mentions"] == 15
    assert party_b["dominant_complaint_party"] == "platform"


def test_step3_responsibility_and_score_toggle_in_api():
    main_mod.reset_rate_limiter()
    with TestClient(main_mod.app) as client:
        r_plat = client.get("/api/v1/ranking")
        assert r_plat.status_code == 200
        j_plat = r_plat.json()
        assert j_plat["score_mode"] == "platform"
        top = j_plat["rankings"][0]
        assert "platform_score" in top
        assert "overall_experience_score" in top
        assert "platform_score_details" in top
        assert "overall_experience_score_details" in top
        assert "party_complaints" in top

        r_ov = client.get("/api/v1/ranking?score_mode=overall")
        assert r_ov.status_code == 200
        assert r_ov.json()["score_mode"] == "overall"

        r_bad = client.get("/api/v1/ranking?score_mode=invalid")
        assert r_bad.status_code == 400

        detail = client.get("/api/v1/apps/Swiggy").json()
        assert "party_complaints" in detail
        assert len(detail["party_complaints"]["parties"]) == 3
        assert detail["party_complaints"]["total_negative_mentions"] > 0

        # Explain endpoint also surfaces responsible_party on matched aspects
        exp = client.get("/api/v1/reviews/1/explain").json()
        for ma in exp["matched_aspects"]:
            assert ma["responsible_party"] in {"platform", "delivery_partner", "restaurant"}

