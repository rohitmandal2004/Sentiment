"""
tests/test_feature_upload.py
----------------------------
Tests for Feature 1: CSV Upload (validation, 10-row preview, background job,
progress polling, dashboard integration, and sample-data restore).
"""

import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.main import app


def test_csv_upload_preview_validation_and_background_job():
    # Food delivery CSV with optional `city` and omitting optional `rating` / `date`
    csv_lines = ["app_name,review_text,city"]
    for i in range(6):
        csv_lines.append(f"QuickBite,Delivery was super fast and food tasted very fresh today order {i},Mumbai")
    for i in range(6):
        csv_lines.append(f"MealDash,App crashed at payment and customer support gave no refund order {i},Bengaluru")
    sample_csv_bytes = ("\n".join(csv_lines)).encode("utf-8")

    with TestClient(app) as client:
        # 1. Bad file extension -> 400
        res_bad_ext = client.post(
            "/upload-csv/preview",
            files={"file": ("notes.txt", b"hello", "text/plain")},
        )
        assert res_bad_ext.status_code == 400

        # 2. Missing required column -> 400
        res_bad_cols = client.post(
            "/upload-csv/preview",
            files={"file": ("bad.csv", b"foo,bar\n1,2\n", "text/csv")},
        )
        assert res_bad_cols.status_code == 400

        # 3. Valid preview (returns <= 10 rows)
        res_prev = client.post(
            "/upload-csv/preview",
            files={"file": ("custom.csv", sample_csv_bytes, "text/csv")},
        )
        assert res_prev.status_code == 200
        prev = res_prev.json()
        assert prev["total_rows"] == 12
        assert len(prev["preview_rows"]) == 10
        assert set(prev["apps_detected"]) == {"QuickBite", "MealDash"}

        # 4. Upload and poll background job
        res_up = client.post(
            "/upload-csv",
            files={"file": ("custom.csv", sample_csv_bytes, "text/csv")},
        )
        assert res_up.status_code == 200
        job_id = res_up.json()["job_id"]

        final_status = None
        for _ in range(60):
            st = client.get(f"/upload-status/{job_id}").json()
            if st["status"] in {"completed", "failed"}:
                final_status = st
                break
            time.sleep(0.25)

        assert final_status is not None
        assert final_status["status"] == "completed"
        assert final_status["progress"] == 100
        assert final_status["cleaned_count"] == 12

        # 5. Verify dashboard endpoints now reflect uploaded dataset
        apps_res = client.get("/apps").json()
        assert apps_res["is_sample_data"] is False
        assert {a["app_name"] for a in apps_res["apps"]} == {"QuickBite", "MealDash"}

        # 6. Restore built-in 2000-review sample dataset cleanly
        restore_res = client.post("/reset-sample-data")
        assert restore_res.status_code == 200
        assert restore_res.json()["total_reviews"] == 2000
