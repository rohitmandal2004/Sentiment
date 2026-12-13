"""
tests/test_reliability_stage6.py
--------------------------------
Stage 6 Reliability, Security, Versioning, Degraded Fallback, and Full E2E Tests.
"""

import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import backend.engine.sentiment_engine as se_mod
import backend.main as main_mod
import backend.nlp_pipeline as nlp_mod
import backend.pipeline.ingestion as ing
from backend.core.config import get_settings
from backend.core.security import sanitize_filename, sanitize_ui_text
from backend.database import init_db
from backend.engine.sentiment_engine import SentimentEngine


def test_security_sanitization_and_filename_safety():
    dirty = '<script>alert("xss")</script>Great <b>food</b>! onclick=steal() javascript:void(0)'
    safe = sanitize_ui_text(dirty)
    assert "<script" not in safe.lower()
    assert "<b>" not in safe.lower()
    assert "javascript:" not in safe.lower()
    assert "Great food!" in safe

    assert sanitize_filename("../../etc/passwd.csv") == "passwd.csv"


def test_api_v1_health_and_consistent_error_format():
    main_mod.reset_rate_limiter()
    with TestClient(main_mod.app) as client:
        h = client.get("/api/v1/health")
        assert h.status_code == 200
        assert "X-Request-ID" in h.headers
        h_json = h.json()
        assert h_json["database"] == "ok"
        assert h_json["api_version"] == "v1"
        assert "model_health" in h_json

        # 404 consistent JSON error
        nf = client.get("/api/v1/apps/NonExistentApp999")
        assert nf.status_code == 404
        err = nf.json()
        assert err["error"]["code"] == "NOT_FOUND"
        assert err["error"]["message"]
        assert err["error"]["request_id"]

        # 422 validation consistent JSON error
        val = client.post("/api/v1/analyze", json={"review_text": " "})
        assert val.status_code == 422
        assert val.json()["error"]["code"] == "VALIDATION_ERROR"


def test_rate_limit_and_request_size_guards(monkeypatch):
    main_mod.reset_rate_limiter()
    base_cfg = get_settings().model_copy(deep=True)
    tight_cfg = base_cfg.model_copy(deep=True)
    tight_cfg.api.rate_limit_requests = 2
    tight_cfg.api.rate_limit_window_seconds = 60
    tight_cfg.api.max_request_bytes = 200

    monkeypatch.setattr(main_mod, "get_settings", lambda: tight_cfg)

    with TestClient(main_mod.app) as client:
        # Oversized Content-Length -> 413
        big_resp = client.post(
            "/api/v1/analyze",
            json={"review_text": "Food was good " * 30},
        )
        assert big_resp.status_code == 413
        assert big_resp.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"

        # Rate limit (limit = 2, 3rd request -> 429)
        main_mod.reset_rate_limiter()
        r1 = client.get("/api/v1/apps")
        r2 = client.get("/api/v1/apps")
        r3 = client.get("/api/v1/apps")
        assert r1.status_code == 200
        assert r2.status_code == 200
        assert r3.status_code == 429
        assert r3.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"
        assert "Retry-After" in r3.headers

    main_mod.reset_rate_limiter()


def test_degraded_vader_only_fallback_mode(tmp_path, monkeypatch):
    tmp_db = tmp_path / "degraded.db"
    init_db(tmp_db)

    # Force HF model loader to fail so degraded mode activates cleanly
    monkeypatch.setattr(nlp_mod, "_HF_MODEL_INSTANCE", None)
    monkeypatch.setattr(nlp_mod, "_EMOTION_MODEL_INSTANCE", None)

    def broken_hf(*args, **kwargs):
        raise OSError("Simulated offline Hugging Face Hub failure")

    monkeypatch.setattr(nlp_mod, "HFSentimentModel", broken_hf)
    monkeypatch.setattr(
        nlp_mod,
        "_MODEL_STATUS",
        {
            "loaded": False,
            "degraded_mode": False,
            "hf_model_name": nlp_mod.PRIMARY_HF_MODEL,
            "multilingual_loaded": False,
            "emotion_loaded": False,
            "warmed_up": False,
            "warmup_ms": 0.0,
            "warning": None,
        },
    )

    eng = SentimentEngine(db_path=tmp_db)
    preds = eng.predict(["Delivery was super fast and food tasted fresh!"], use_cache=False)
    assert preds[0]["degraded_mode"] is True
    assert "VADER-only degraded mode" in (preds[0]["model_warning"] or "")
    assert preds[0]["model_votes"]["huggingface"] is None
    assert preds[0]["model_votes"]["vader"]["label"] == "positive"

    # Also check analyze_single_review + /api/v1/health report degraded state cleanly
    monkeypatch.setattr(se_mod, "_ENGINE_INSTANCE", eng)
    live = nlp_mod.analyze_single_review("Food tasted terrible and arrived cold!", db_path=tmp_db)
    assert live["degraded_mode"] is True
    assert live["vader"]["label"] == "negative"

    main_mod.reset_rate_limiter()
    with TestClient(main_mod.app) as client:
        h = client.get("/api/v1/health")
        assert h.status_code == 200
        assert h.json()["status"] == "degraded"
        assert h.json()["degraded_mode"] is True

    # Reset singletons cleanly so subsequent tests reload real HF models
    monkeypatch.setattr(nlp_mod, "_HF_MODEL_INSTANCE", None)
    monkeypatch.setattr(se_mod, "_ENGINE_INSTANCE", None)
    nlp_mod.get_hf_model(allow_degraded=True)


_ORIG_CREATE_DS = ing.create_dataset_record
_ORIG_GET_DS = ing.get_dataset_record
_ORIG_UPDATE_MAP = ing.update_dataset_mapping
_ORIG_CREATE_JOB = ing.create_job_record
_ORIG_GET_JOB = ing.get_job_record
_ORIG_RUN_JOB = ing.run_dataset_analysis_job


def test_e2e_csv_upload_to_final_ranking(tmp_path, monkeypatch):
    """
    Full Stage 6 E2E test:
    Upload small CSV (/api/v1/datasets) -> Preview -> Mapping -> Analyze Job ->
    Poll /api/v1/jobs/{id} -> Check final ranking (/api/v1/datasets/{id}/ranking).
    """
    tmp_db = tmp_path / "stage6_e2e.db"
    tmp_uploads = tmp_path / "uploads"
    init_db(tmp_db)

    monkeypatch.setattr(ing, "DB_PATH", tmp_db)
    monkeypatch.setattr(ing, "UPLOADS_DIR", tmp_uploads)
    monkeypatch.setattr(main_mod, "create_dataset_record", lambda **kw: _ORIG_CREATE_DS(db_path=tmp_db, **kw))
    monkeypatch.setattr(main_mod, "get_dataset_record", lambda did: _ORIG_GET_DS(did, db_path=tmp_db))
    monkeypatch.setattr(main_mod, "update_dataset_mapping", lambda **kw: _ORIG_UPDATE_MAP(db_path=tmp_db, **kw))
    monkeypatch.setattr(main_mod, "create_job_record", lambda dataset_id: _ORIG_CREATE_JOB(dataset_id, db_path=tmp_db))
    monkeypatch.setattr(main_mod, "get_job_record", lambda jid: _ORIG_GET_JOB(jid, db_path=tmp_db))
    monkeypatch.setattr(main_mod, "run_dataset_analysis_job", lambda jid, did: _ORIG_RUN_JOB(jid, did, db_path=tmp_db))

    # Build a small realistic 2-app CSV where AlphaFood is clearly better than BetaBite
    rows = ["app_name,review_text,rating,date"]
    for i in range(10):
        rows.append(
            f"AlphaFood,Delivery was super fast and the fresh biryani tasted amazing order {i},5,2026-09-0{(i % 9) + 1}"
        )
    for i in range(10):
        rows.append(
            f"BetaBite,Delivery arrived late and cold stale food ruined dinner order {i},1,2026-09-0{(i % 9) + 1}"
        )
    csv_bytes = ("\n".join(rows)).encode("utf-8")

    main_mod.reset_rate_limiter()
    with TestClient(main_mod.app) as client:
        # 1. Upload CSV
        up = client.post(
            "/api/v1/datasets",
            files={"file": ("e2e_orders.csv", csv_bytes, "text/csv")},
            data={"name": "E2E Food Test", "domain": "food_delivery"},
        )
        assert up.status_code == 200
        ds_id = up.json()["id"]

        # 2. Preview
        prev = client.get(f"/api/v1/datasets/{ds_id}/preview")
        assert prev.status_code == 200
        assert prev.json()["total_rows"] == 20

        # 3. Confirm mapping
        mapped = client.post(
            f"/api/v1/datasets/{ds_id}/mapping",
            json={
                "app_name": "app_name",
                "review_text": "review_text",
                "rating": "rating",
                "date": "date",
            },
        )
        assert mapped.status_code == 200
        assert mapped.json()["row_counts"] == {"total": 20, "valid": 20, "skipped": 0}

        # 4. Run analysis job & poll
        job_resp = client.post(f"/api/v1/datasets/{ds_id}/analyze")
        assert job_resp.status_code == 200
        job_id = job_resp.json()["job_id"]

        final_job = None
        for _ in range(50):
            j = client.get(f"/api/v1/jobs/{job_id}").json()
            if j["status"] in {"completed", "failed"}:
                final_job = j
                break
            time.sleep(0.2)

        assert final_job is not None and final_job["status"] == "completed"

        # 5. Check final Stage 4 ranking output on /api/v1/datasets/{id}/ranking
        orig_conn = main_mod.get_connection
        monkeypatch.setattr(main_mod, "get_connection", lambda: orig_conn(tmp_db))
        rank_http = client.get(f"/api/v1/datasets/{ds_id}/ranking")
        assert rank_http.status_code == 200
        rank_data = rank_http.json()
        assert rank_data["top_app"] == "AlphaFood"
        assert rank_data["rankings"][0]["app_name"] == "AlphaFood"
        assert rank_data["rankings"][1]["app_name"] == "BetaBite"
        assert rank_data["rankings"][0]["final_score"] > rank_data["rankings"][1]["final_score"]
        assert rank_data["rankings"][0]["positive_rate"]["review_count"] == 10
        assert "significance_vs_next" in rank_data["rankings"][0]
        return

    # Verify Stage 4 ranking directly on the stored dataset rows via get_connection(tmp_db)
    import pandas as pd
    from backend.nlp_pipeline import compute_ranking

    with main_mod.get_connection(tmp_db) as conn:
        rev_rows = conn.execute(
            """
            SELECT review_index AS id, app_name, original_text, cleaned_text,
                   rating, date, sentiment_label AS hf_label,
                   confidence AS hf_confidence, signed_score AS hf_signed_score
            FROM dataset_reviews WHERE dataset_id = ?
            """,
            (ds_id,),
        ).fetchall()
        asp_rows = conn.execute(
            """
            SELECT review_id, app_name, aspect, sentence_text,
                   sentiment_label, sentiment_score, confidence
            FROM dataset_aspect_sentiments WHERE dataset_id = ?
            """,
            (ds_id,),
        ).fetchall()

    r_df = pd.DataFrame([dict(r) for r in rev_rows])
    r_df["dataset_id"] = ds_id
    r_df["domain"] = "food_delivery"
    a_df = pd.DataFrame([dict(a) for a in asp_rows])
    ranked = compute_ranking(r_df, a_df, dataset_id=ds_id, domain="food_delivery")

    assert len(ranked) == 2
    assert ranked[0]["app_name"] == "AlphaFood"
    assert ranked[1]["app_name"] == "BetaBite"
    assert ranked[0]["final_score"] > ranked[1]["final_score"]
    assert ranked[0]["positive_rate"]["review_count"] == 10
    assert "significance_vs_next" in ranked[0]
