"""
tests/test_explain_stage7.py
----------------------------
Tests for Stage 7: Per-Review Explainability, Dataset Quality Report,
and Dynamic Evaluation Metrics.
"""

import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import backend.main as main_mod
from backend.database import get_connection, init_db
from backend.explain.explainer import build_quality_report


def test_review_explain_endpoint_and_word_highlights():
    main_mod.reset_rate_limiter()
    with TestClient(main_mod.app) as client:
        # Valid review #1 from default dataset
        res = client.get("/api/v1/reviews/1/explain")
        assert res.status_code == 200
        body = res.json()
        assert body["review_id"] == 1
        assert body["sentiment"] in {"positive", "neutral", "negative", "uncertain"}
        assert 0.0 <= body["confidence"] <= 1.0
        assert isinstance(body["uncertain"], bool)
        assert "vader" in body["model_votes"]
        assert body["model_version"]
        assert isinstance(body["matched_aspects"], list)
        assert len(body["word_highlights"]) > 0
        first_hl = body["word_highlights"][0]
        assert {"word", "vader_score", "transformer_influence", "influence", "direction"}.issubset(
            first_hl.keys()
        )
        assert "Predicted" in body["plain_english_explanation"]

        # Missing review -> 404 consistent JSON error
        missing = client.get("/api/v1/reviews/999999/explain")
        assert missing.status_code == 404
        assert missing.json()["error"]["code"] == "NOT_FOUND"


def test_app_detail_includes_stage7_per_review_fields():
    main_mod.reset_rate_limiter()
    with TestClient(main_mod.app) as client:
        detail = client.get("/api/v1/apps/Swiggy")
        assert detail.status_code == 200
        data = detail.json()
        pos_reviews = data["top_positive_reviews"]
        assert len(pos_reviews) > 0
        sample = pos_reviews[0]
        for required_key in (
            "sentiment",
            "confidence",
            "uncertain",
            "model_votes",
            "matched_aspects",
            "model_version",
        ):
            assert required_key in sample


def test_quality_report_default_and_poor_warning(tmp_path):
    main_mod.reset_rate_limiter()
    with TestClient(main_mod.app) as client:
        res = client.get("/api/v1/datasets/default/quality-report")
        assert res.status_code == 200
        qr = res.json()
        assert qr["dataset_id"] == "default"
        assert qr["valid_rows"] == 2000
        assert "uncertain_share_pct" in qr
        assert "skipped_share_pct" in qr
        assert len(qr["language_mix"]) >= 1
        assert "rating_disagreement_rate_pct" in qr
        assert qr["quality_status"] in {"good", "fair", "poor"}

        # Check /model-evaluation attaches latest_evaluation_json without hardcoding
        eval_res = client.get("/api/v1/model-evaluation").json()
        assert "latest_evaluation_json" in eval_res
        if eval_res["latest_evaluation_json"] is not None:
            assert "locked_test" in eval_res["latest_evaluation_json"]

    # Synthetic poor-quality dataset triggers clear plain-English warnings
    tmp_db = tmp_path / "poor_quality.db"
    init_db(tmp_db)
    with get_connection(tmp_db) as conn:
        conn.execute(
            """
            INSERT INTO datasets (
                id, name, domain, source_filename, file_sha256, encoding,
                column_mapping_json, detected_columns_json, raw_csv_path,
                created_at, status, total_rows, valid_rows, skipped_rows,
                skipped_report_json, config_version, model_version
            ) VALUES (
                'ds_poor', 'Poor CSV', 'food_delivery', 'poor.csv', 'abc', 'utf-8',
                '{}', '[]', '', '2026-12-12T00:00:00Z', 'completed', 20, 6, 14, ?, '1.0.0', 'v1'
            )
            """,
            (json.dumps({"skipped_by_reason": {"too short": 10, "duplicate": 4}}),),
        )
        for i in range(6):
            conn.execute(
                """
                INSERT INTO dataset_reviews (
                    dataset_id, review_index, text_hash, app_name, original_text,
                    cleaned_text, rating, date, language, sentiment_label,
                    confidence, uncertain, signed_score, model_votes_json, model_version, created_at
                ) VALUES (?, ?, ?, 'BadApp', 'Terrible cold food', 'Terrible cold food', 5, '2026-09-01', 'english', ?, 0.42, 1, -0.7, '{}', 'v1', '2026-12-12T00:00:00Z')
                """,
                ("ds_poor", i + 1, f"h{i}", "negative" if i < 4 else "uncertain"),
            )

    poor_qr = build_quality_report("ds_poor", db_path=tmp_db)
    assert poor_qr["quality_status"] == "poor"
    assert poor_qr["skipped_share_pct"] == 70.0
    assert poor_qr["uncertain_share_pct"] == 100.0
    assert poor_qr["rating_disagreement_rate_pct"] > 50.0
    assert poor_qr["warning"] is not None
    assert len(poor_qr["warnings"]) >= 3
