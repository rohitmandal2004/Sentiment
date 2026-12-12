"""
tests/test_feature_hinglish.py
------------------------------
Tests for Feature 5: Hinglish/Hindi detection, multilingual XLM-RoBERTa
inference, and English vs Hinglish accuracy comparison on /model-evaluation.
"""

import sys
from pathlib import Path

from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.main import app
from backend.nlp_pipeline import detect_language


def test_hinglish_detection_and_multilingual_comparison():
    assert detect_language("Khana bahut tasty tha aur delivery bhi jaldi aaya!") == "hinglish"
    assert detect_language("Food was hot and the rider arrived early today.") == "english"

    with TestClient(app) as client:
        # Try-It on Hinglish review triggers multilingual XLM-RoBERTa
        res = client.post(
            "/analyze",
            json={"review_text": "Khana bahut thanda tha aur app ekdum bekar crash hota hai yaar."},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["language_detected"] == "hinglish"
        assert body["multilingual_sentiment"] is not None
        assert body["multilingual_sentiment"]["sentiment"] in {"positive", "neutral", "negative"}

        # Model evaluation exposes English vs Hinglish table
        eval_res = client.get("/model-evaluation?refresh=true")
        assert eval_res.status_code == 200
        eval_body = eval_res.json()
        lang_cmp = eval_body.get("language_comparison")
        assert lang_cmp is not None
        assert len(lang_cmp["rows"]) == 2
        assert lang_cmp["rows"][1]["multilingual_hf_accuracy"] is not None
