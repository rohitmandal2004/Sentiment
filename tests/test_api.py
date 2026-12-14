"""
tests/test_api.py
-----------------
Integration tests for every FastAPI endpoint in backend/main.py.
"""

import sys
from pathlib import Path

from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.main import app


def test_all_endpoints():
    with TestClient(app) as client:
        # 1. Health
        res = client.get("/health")
        assert res.status_code == 200
        assert res.json()["total_reviews"] == 2000

        # 2. GET /apps
        res = client.get("/apps")
        assert res.status_code == 200
        apps_data = res.json()
        assert apps_data["is_sample_data"] is True
        assert len(apps_data["apps"]) == 10

        # 3. GET /apps/{name} (valid + case-insensitive + 404)
        res = client.get("/apps/swiggy")
        assert res.status_code == 200
        detail = res.json()
        assert detail["summary"]["app_name"] == "Swiggy"
        assert len(detail["features"]) == 9
        assert len(detail["monthly_trend"]) > 0
        assert len(detail["top_positive_reviews"]) <= 5
        assert len(detail["top_negative_reviews"]) <= 5
        assert len(detail["complaint_keywords"]) > 0

        res_404 = client.get("/apps/UnknownApp")
        assert res_404.status_code == 404

        # 4. GET /compare (2 apps, 3 apps, and invalid 1 app)
        res = client.get("/compare?a=Swiggy&b=Zomato")
        assert res.status_code == 200
        cmp2 = res.json()
        assert len(cmp2["apps"]) == 2
        assert len(cmp2["radar_data"]) == 9

        res3 = client.get("/compare?a=Swiggy&b=Zomato&c=Blinkit")
        assert res3.status_code == 200
        assert len(res3.json()["apps"]) == 3

        res_bad = client.get("/compare?a=Swiggy")
        assert res_bad.status_code == 400

        # 5. GET /ranking
        res = client.get("/ranking")
        assert res.status_code == 200
        rank_data = res.json()
        assert len(rank_data["rankings"]) == 10
        assert rank_data["rankings"][0]["rank"] == 1
        assert "Final Score" in rank_data["formula"]

        # 6. GET /model-evaluation
        res = client.get("/model-evaluation")
        assert res.status_code == 200
        eval_data = res.json()
        assert "vader" in eval_data and "huggingface" in eval_data
        assert eval_data["evaluated_count"] >= 400
        assert eval_data["evaluation_source"] == "human_labels"

        # 7. POST /analyze (valid mixed review + validation error)
        res = client.post(
            "/analyze",
            json={"review_text": "Food was great and fresh, but delivery arrived late and support never replied."},
        )
        assert res.status_code == 200
        analyzed = res.json()
        assert analyzed["sentiment"] in {"positive", "neutral", "negative", "uncertain"}
        assert "uncertain" in analyzed
        assert "model_votes" in analyzed
        assert "vader" in analyzed
        feats = {f["feature"] for f in analyzed["detected_features"]}
        assert "food_quality" in feats
        assert "delivery_time" in feats
        assert "customer_support" in feats

        res_empty = client.post("/analyze", json={"review_text": "  "})
        assert res_empty.status_code == 422
