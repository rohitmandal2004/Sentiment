"""
tests/test_pipeline_stage5.py
-----------------------------
Unit and API tests for Stage 5: Data Pipeline, Validation, Skipped-Rows Report,
Idempotency, and Resumable Background Jobs.
"""

import json
import sys
import time
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import backend.main as main_mod
import backend.pipeline.ingestion as ing
from backend.database import get_connection, init_db
from backend.engine.sentiment_engine import SentimentEngine


def test_encoding_detection_handles_bom_and_cp1252():
    utf8_bom = "\ufeffapp_name,review_text\nSwiggy,Great food\n".encode("utf-8-sig")
    assert ing.detect_csv_encoding(utf8_bom) == "utf-8-sig"

    cp1252_bytes = "app_name,review_text\nSwiggy,Great food \x96 fresh and hot\n".encode("latin-1")
    detected = ing.detect_csv_encoding(cp1252_bytes)
    assert detected in {"cp1252", "latin-1"}


def test_validation_and_skipped_rows_report():
    raw_df = pd.DataFrame(
        [
            {"merchant": "Swiggy", "feedback": "Delivery was very fast and food tasted fresh today", "stars": "5", "date": "2026-06-01"},
            {"merchant": "Swiggy", "feedback": "   ", "stars": "1", "date": "2026-06-01"},  # empty
            {"merchant": "Swiggy", "feedback": "Good food", "stars": "4", "date": "2026-06-02"},  # too short (<5 words)
            {"merchant": "Swiggy", "feedback": "La comida estuvo terrible y la entrega tardó muchísimo tiempo hoy", "stars": "1", "date": "2026-06-03"},  # wrong language (es)
            {"merchant": "Swiggy", "feedback": "Delivery was very fast and food tasted fresh today!", "stars": "bad_star", "date": "not-a-date"},  # duplicate after cleaning!
            {"merchant": "Zomato", "feedback": "Customer support helped quickly with my missing order refund", "stars": "not_a_number", "date": "bad_date"},  # bad rating/date safely coerced!
        ]
    )
    mapping = {"app_name": "merchant", "review_text": "feedback", "rating": "stars", "date": "date"}
    valid_df, report = ing.validate_and_clean_with_report(raw_df, mapping)

    assert report["total"] == 6
    assert report["valid"] == 2
    assert report["skipped"] == 4
    assert report["skipped_by_reason"]["empty"] == 1
    assert report["skipped_by_reason"]["too short"] == 1
    assert report["skipped_by_reason"]["wrong language"] == 1
    assert report["skipped_by_reason"]["duplicate"] == 1
    # Bad rating/date on row 6 did not crash and fell back cleanly
    assert int(valid_df.iloc[1]["rating"]) == 3


def test_resumable_job_skips_already_cached_reviews(tmp_path, monkeypatch):
    tmp_db = tmp_path / "stage5_resume.db"
    tmp_uploads = tmp_path / "uploads"
    monkeypatch.setattr(ing, "UPLOADS_DIR", tmp_uploads)
    init_db(tmp_db)

    csv_lines = ["app_name,review_text,rating,date"]
    for i in range(6):
        csv_lines.append(f"QuickEats,Food arrived hot and fresh with polite rider order {i},5,2026-07-01")
    raw_bytes = ("\n".join(csv_lines)).encode("utf-8")

    ds, _, _ = ing.create_dataset_record(
        raw_bytes=raw_bytes,
        filename="resume_test.csv",
        name="Resume Test",
        domain="food_delivery",
        db_path=tmp_db,
    )
    ing.update_dataset_mapping(
        ds["id"],
        {"app_name": "app_name", "review_text": "review_text", "rating": "rating", "date": "date"},
        db_path=tmp_db,
    )

    eng = SentimentEngine(db_path=tmp_db)
    # Run job #1
    job1 = ing.create_job_record(ds["id"], db_path=tmp_db)
    ing.run_dataset_analysis_job(job1["id"], ds["id"], db_path=tmp_db, engine=eng)
    j1 = ing.get_job_record(job1["id"], db_path=tmp_db)
    assert j1 is not None and j1["status"] == "completed"
    assert j1["processed_items"] == 6

    # Simulate interruption: remove rows 4..6 from dataset_reviews and clear their ensemble cache
    with get_connection(tmp_db) as conn:
        conn.execute(
            "DELETE FROM dataset_reviews WHERE dataset_id = ? AND review_index > 3",
            (ds["id"],),
        )

    # Track batch lengths sent to eng.predict during resume:
    # Call #1 is the review chunk, which must only contain the 3 missing rows (not all 6!).
    orig_predict = eng.predict
    batch_sizes = []

    def counted_predict(texts, **kwargs):
        batch_sizes.append(len(texts))
        return orig_predict(texts, **kwargs)

    monkeypatch.setattr(eng, "predict", counted_predict)

    job2 = ing.create_job_record(ds["id"], db_path=tmp_db)
    ing.run_dataset_analysis_job(job2["id"], ds["id"], db_path=tmp_db, engine=eng)
    j2 = ing.get_job_record(job2["id"], db_path=tmp_db)

    assert j2 is not None and j2["status"] == "completed"
    assert batch_sizes[0] == 3
    assert j2["cached_reused"] >= 3
    assert j2["processed_items"] == 6


_ORIG_CREATE_DS = ing.create_dataset_record
_ORIG_GET_DS = ing.get_dataset_record
_ORIG_UPDATE_MAP = ing.update_dataset_mapping
_ORIG_CREATE_JOB = ing.create_job_record
_ORIG_GET_JOB = ing.get_job_record
_ORIG_RUN_JOB = ing.run_dataset_analysis_job


def test_stage5_api_upload_preview_mapping_analyze_idempotency(tmp_path, monkeypatch):
    tmp_db = tmp_path / "stage5_endpoints.db"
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

    csv_content = "\n".join(
        [
            "merchant,feedback,stars,review_date",
            "QuickBite,Food was hot and fresh and delivery rider arrived early,5,2026-08-01",
            "QuickBite,Great discount offer and cheap meal deal for dinner,5,2026-08-02",
            "QuickBite,Packaging was neat and taste of biryani was amazing,5,2026-08-03",
            "SlowDash,Delivery was terribly late and food quality became cold,1,2026-08-04",
            "SlowDash,App crashed twice during payment and support gave no refund,1,2026-08-05",
            "SlowDash,short,2,2026-08-06",  # will be skipped as 'too short'
        ]
    ).encode("utf-8")

    with TestClient(main_mod.app) as client:
        # 1. Upload CSV -> POST /datasets
        r1 = client.post(
            "/datasets",
            files={"file": ("orders.csv", csv_content, "text/csv")},
            data={"name": "August Orders", "domain": "food_delivery"},
        )
        assert r1.status_code == 200
        ds = r1.json()
        assert ds["reused_existing"] is False
        assert ds["row_counts"]["total"] == 6
        assert ds["column_mapping"]["app_name"] == "merchant"
        assert ds["column_mapping"]["review_text"] == "feedback"
        ds_id = ds["id"]

        # 2. Preview -> GET /datasets/{id}/preview
        r_prev = client.get(f"/datasets/{ds_id}/preview")
        assert r_prev.status_code == 200
        prev = r_prev.json()
        assert prev["total_rows"] == 6
        assert len(prev["preview_rows"]) == 6
        assert prev["auto_mapping"]["app_name"] == "merchant"

        # 3. Confirm mapping -> POST /datasets/{id}/mapping
        r_map = client.post(
            f"/datasets/{ds_id}/mapping",
            json={
                "app_name": "merchant",
                "review_text": "feedback",
                "rating": "stars",
                "date": "review_date",
            },
        )
        assert r_map.status_code == 200
        mapped = r_map.json()
        assert mapped["status"] == "mapped"
        assert mapped["row_counts"] == {"total": 6, "valid": 5, "skipped": 1}
        assert mapped["skipped_report"]["skipped_by_reason"]["too short"] == 1

        # 4. Start background analyze job -> POST /datasets/{id}/analyze
        r_an = client.post(f"/datasets/{ds_id}/analyze")
        assert r_an.status_code == 200
        job_id = r_an.json()["job_id"]

        final_job = None
        for _ in range(40):
            j_res = client.get(f"/jobs/{job_id}").json()
            if j_res["status"] in {"completed", "failed"}:
                final_job = j_res
                break
            time.sleep(0.2)

        assert final_job is not None
        assert final_job["status"] == "completed"
        assert final_job["progress"] == 100.0
        assert final_job["processed_items"] == 5

        # 5. Idempotency: upload identical CSV again -> returns existing completed dataset!
        r2 = client.post(
            "/datasets",
            files={"file": ("orders_copy.csv", csv_content, "text/csv")},
            data={"name": "August Orders Copy", "domain": "food_delivery"},
        )
        assert r2.status_code == 200
        ds2 = r2.json()
        assert ds2["id"] == ds_id
        assert ds2["reused_existing"] is True
        assert ds2["status"] == "completed"
