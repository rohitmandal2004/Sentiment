"""
tests/test_feature_export.py
----------------------------
Tests for Feature 8: CSV and PDF Report Export endpoints.
"""

import sys
from pathlib import Path

from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.main import app


def test_export_csv_and_pdf():
    with TestClient(app) as client:
        csv_res = client.get("/export/csv")
        assert csv_res.status_code == 200
        assert "text/csv" in csv_res.headers["content-type"]
        csv_text = csv_res.content.decode("utf-8-sig")
        assert "app_name,date,rating,hf_label" in csv_text
        assert "Swiggy" in csv_text

        pdf_res = client.get("/export/pdf?exclude_low_quality=true")
        assert pdf_res.status_code == 200
        assert pdf_res.headers["content-type"] == "application/pdf"
        assert pdf_res.content.startswith(b"%PDF-")
        assert len(pdf_res.content) > 5000
