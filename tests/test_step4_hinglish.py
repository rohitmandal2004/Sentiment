"""
tests/test_step4_hinglish.py
---------------------------
Tests for Step 4: 4-way Language Detection (`english`, `hindi`, `hinglish`, `mixed`),
Hinglish spelling normalization (`bohot`/`bahot` -> `bahut`, `nhi` -> `nahi`, etc.),
multilingual XLM-RoBERTa routing across Hindi/Hinglish/mixed, and per-language metrics.
"""

import sys
from pathlib import Path

from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import backend.main as main_mod
from backend.engine.sentiment_engine import SentimentEngine
from backend.nlp_pipeline import detect_language, normalize_hinglish_text


def test_four_way_language_detection_and_normalization():
    assert normalize_hinglish_text("Khana bohot accha tha aur rider nhi late aaya") == "Khana bahut acha tha aur rider nahi late aaya"
    assert normalize_hinglish_text("Packaging bekaar thi aur bill mahenga pada") == "Packaging bekar thi aur bill mehnga pada"

    assert detect_language("Food was piping hot and packaging remained sealed cleanly.") == "english"
    assert detect_language("बहुत अच्छा खाना और समय पर डिलीवरी मिली") == "hindi"
    assert detect_language("Khana bahut swaad aur garam tha, delivery bhi jaldi aaya") == "hinglish"
    assert detect_language("Food arrived very fast and packaging looked great, lekin customer support bilkul unhelpful tha") == "mixed"
    assert detect_language("खाना बहुत bad था और delivery late थी") == "mixed"


def test_multilingual_routing_for_hindi_hinglish_and_mixed(tmp_path):
    eng = SentimentEngine(db_path=tmp_path / "step4_lang.db")
    samples = [
        "खाना बहुत ताजा और स्वादिष्ट था, डिलीवरी समय पर आई।",
        "Bohot ghatiya service aur khaana thanda bheja yaar",
        "Customer support resolved the payment glitch quickly, lekin rider bohot rude tha",
    ]
    preds = eng.predict(samples, use_cache=False)
    assert len(preds) == 3
    assert preds[0]["language"] == "hindi"
    assert preds[1]["language"] == "hinglish"
    assert preds[2]["language"] == "mixed"
    for p in preds:
        assert p["model_votes"]["multilingual_hf"] is not None
        assert "xlm-roberta" in p["model_votes"]["multilingual_hf"]["model"]


def test_model_evaluation_per_language_rows_with_sample_sizes():
    main_mod.reset_rate_limiter()
    with TestClient(main_mod.app) as client:
        res = client.get("/api/v1/model-evaluation?refresh=true")
        assert res.status_code == 200
        lang_cmp = res.json()["language_comparison"]
        assert len(lang_cmp["rows"]) == 2
        assert "sub_language_rows" in lang_cmp
        for row in lang_cmp["rows"] + lang_cmp["sub_language_rows"]:
            assert row["count"] > 0
            assert "vader_accuracy" in row
            assert "english_hf_accuracy" in row
