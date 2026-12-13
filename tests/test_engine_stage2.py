"""
tests/test_engine_stage2.py
---------------------------
Unit and integration tests for Stage 2:
- SentimentEngine.predict() interface and fields
- Hinglish multilingual routing
- Calibration (TemperatureScaler + bucket table)
- Uncertain label on disagreement or low confidence
- SQLite caching keyed by (normalized_text + model_version + config_version)
- Optional LLM second opinion with mocked provider, call cap, and missing-key silent skip
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
from unittest.mock import patch

import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.engine.llm_provider import (
    LLMProvider,
    OpenAICompatibleProvider,
    _validate_llm_payload,
    maybe_get_second_opinion,
)
from backend.engine.sentiment_engine import SentimentEngine
from backend.eval.calibration import TemperatureScaler, build_calibration_table


class MockLLMProvider(LLMProvider):
    def __init__(self, configured: bool = True) -> None:
        self._configured = configured
        self.calls = 0

    @property
    def provider_name(self) -> str:
        return "mock:test-llm"

    def is_configured(self) -> bool:
        return self._configured

    def get_second_opinion(self, text: str):
        self.calls += 1
        return {
            "sentiment": "neutral",
            "aspects": [{"aspect": "delivery", "sentiment": "negative"}],
            "reason": "Mixed food praise and late delivery.",
            "cached": False,
        }


def test_predict_interface_and_hinglish_routing(tmp_path):
    db_file = tmp_path / "stage2_test.db"
    engine = SentimentEngine(db_path=db_file)
    results = engine.predict(
        [
            "The food was piping hot, super fresh, and delivery arrived early!",
            "Khana bahut tasty aur garam tha, rider bhi time pe aaya!",
        ]
    )
    assert len(results) == 2

    for item in results:
        assert {"label", "raw_label", "score", "confidence", "uncertain", "model_votes", "model_version"} <= set(item.keys())
        assert item["label"] in {"positive", "neutral", "negative", "uncertain"}
        assert -1.0 <= item["score"] <= 1.0
        assert 0.0 <= item["confidence"] <= 1.0
        assert "vader" in item["model_votes"]
        assert "huggingface" in item["model_votes"]

    # First clear positive English review should agree and not be uncertain
    assert results[0]["label"] == "positive"
    assert results[0]["uncertain"] is False

    # Second Hinglish review should include multilingual XLM-RoBERTa vote
    assert results[1]["language"] == "hinglish"
    assert results[1]["model_votes"]["multilingual_hf"] is not None


def test_uncertain_flag_on_disagreement_or_low_confidence(tmp_path):
    db_file = tmp_path / "stage2_uncertain.db"
    engine = SentimentEngine(db_path=db_file)

    # Disagreement review: sarcastic positive wording + negative timing/complaint
    res = engine.predict(
        ["Food was fresh and delicious, but the delivery rider was 50 minutes late and rude."]
    )[0]
    if res["model_votes"]["vader"]["label"] != res["model_votes"]["huggingface"]["label"] or res["confidence"] < engine.uncertain_threshold:
        assert res["uncertain"] is True
        assert res["label"] == "uncertain"
        assert res["uncertainty_reason"] != ""


def test_sqlite_cache_hit_skips_recompute(tmp_path):
    db_file = tmp_path / "stage2_cache.db"
    engine = SentimentEngine(db_path=db_file)
    text = "Clean packaging and fast rider delivery!"

    first = engine.predict([text], use_cache=True)[0]
    with patch.object(engine, "_get_hf", side_effect=AssertionError("Should hit SQLite cache")):
        second = engine.predict(["  Clean   packaging and fast rider delivery! "], use_cache=True)[0]

    assert first["raw_label"] == second["raw_label"]
    assert first["confidence"] == second["confidence"]
    assert first["model_version"] == second["model_version"]


def test_calibration_scaler_and_bucket_table():
    probs = np.array(
        [
            [0.85, 0.10, 0.05],
            [0.75, 0.15, 0.10],
            [0.10, 0.20, 0.70],
            [0.20, 0.65, 0.15],
        ]
    )
    y_true = ["positive", "positive", "negative", "neutral"]
    scaler = TemperatureScaler()
    t = scaler.fit(probs, y_true)
    assert 0.2 <= t <= 5.0
    cal = scaler.transform(probs)
    assert np.allclose(np.sum(cal, axis=1), 1.0, atol=1e-5)

    table = build_calibration_table(
        confidences=[0.85, 0.75, 0.70, 0.65],
        y_true=y_true,
        y_pred=["positive", "positive", "negative", "neutral"],
        n_bins=5,
    )
    assert table["ece"] >= 0.0
    assert len(table["buckets"]) == 5


def test_llm_second_opinion_mock_and_cap(tmp_path):
    db_file = tmp_path / "stage2_llm.db"
    provider = MockLLMProvider(configured=True)
    budget = {"calls": 0}

    out1 = maybe_get_second_opinion(
        "Great taste but late rider.",
        provider=provider,
        enabled=True,
        job_budget=budget,
        max_calls_per_job=1,
    )
    assert out1 is not None and out1["sentiment"] == "neutral"
    assert budget["calls"] == 1

    # Second call should be blocked by hard per-job cap
    out2 = maybe_get_second_opinion(
        "Another uncertain text.",
        provider=provider,
        enabled=True,
        job_budget=budget,
        max_calls_per_job=1,
    )
    assert out2 is None
    assert provider.calls == 1

    # Missing API key skips silently
    with patch.dict(os.environ, {"OPENAI_API_KEY": "", "LLM_API_KEY": ""}, clear=False):
        real_prov = OpenAICompatibleProvider(db_path=db_file)
        assert real_prov.is_configured() is False
        assert real_prov.get_second_opinion("Test uncertain text") is None

    # Invalid JSON rejected cleanly
    assert _validate_llm_payload('{"sentiment":"invalid","aspects":[],"reason":"x"}') is None
    assert _validate_llm_payload('{"sentiment":"positive","aspects":[{"aspect":"food","sentiment":"positive"}],"reason":"Fresh meal."}') is not None
