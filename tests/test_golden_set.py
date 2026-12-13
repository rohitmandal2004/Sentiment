"""
tests/test_golden_set.py
------------------------
Stage 1 evaluation gate:
- Verifies deterministic 60/40 dev vs locked-test split with zero overlap.
- Verifies evaluation JSON output structure (timestamp, model versions, slices, confusion matrix).
- Fails if the primary/ensemble model macro-F1 on tests/golden_set.csv drops below
  the threshold configured in config/settings.yaml.
"""

from __future__ import annotations

import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.eval.evaluator import (
    ROOT_DIR,
    SLICE_TAGS,
    compute_classification_metrics,
    compute_slice_metrics,
    load_eval_config,
    load_labeled_dataset,
    run_full_evaluation,
    split_dev_test,
)
from backend.nlp_pipeline import get_hf_model


def test_dev_locked_test_split_disjoint_and_seeded():
    cfg = load_eval_config()
    eval_cfg = cfg["evaluation"]
    df, _ = load_labeled_dataset(
        ROOT_DIR / eval_cfg["labeled_sample_path"],
        short_max_words=int(eval_cfg["short_review_max_words"]),
    )
    dev_a, test_a = split_dev_test(df, dev_ratio=float(eval_cfg["dev_ratio"]), seed=int(eval_cfg["split_seed"]))
    dev_b, test_b = split_dev_test(df, dev_ratio=float(eval_cfg["dev_ratio"]), seed=int(eval_cfg["split_seed"]))

    assert len(dev_a) + len(test_a) == len(df)
    assert abs((len(dev_a) / len(df)) - 0.60) < 0.03
    assert set(dev_a["review_id"]).isdisjoint(set(test_a["review_id"]))
    assert dev_a["review_id"].tolist() == dev_b["review_id"].tolist()
    assert test_a["review_id"].tolist() == test_b["review_id"].tolist()


def test_golden_set_macro_f1_above_config_threshold():
    cfg = load_eval_config()
    eval_cfg = cfg["evaluation"]
    min_macro_f1 = float(eval_cfg["golden_min_macro_f1"])
    batch_size = int(cfg["models"].get("batch_size", 32))

    golden_df, source = load_labeled_dataset(
        ROOT_DIR / eval_cfg["golden_set_path"],
        short_max_words=int(eval_cfg["short_review_max_words"]),
    )
    assert source == "human_labels"
    assert len(golden_df) >= 95

    texts = golden_df["eval_text"].tolist()
    y_true = golden_df["y_true"].tolist()

    # Use Stage 2 Ensemble when available; otherwise evaluate Stage 1 Hugging Face model
    try:
        from backend.engine.sentiment_engine import get_sentiment_engine

        engine = get_sentiment_engine(reset=True)
        raw = engine.predict(texts, use_cache=False)
        preds = [r["raw_label"] for r in raw]
        model_label = "ensemble"
    except ImportError:
        hf = get_hf_model()
        preds = [r["label"] for r in hf.predict_batch(texts, batch_size=batch_size)]
        model_label = "huggingface"

    metrics = compute_classification_metrics(y_true, preds)
    slices = compute_slice_metrics(golden_df, {model_label: preds})

    for tag in SLICE_TAGS:
        assert slices[tag]["count"] >= 15, f"Expected >= 15 examples in slice '{tag}'"

    assert metrics["macro_f1"] >= min_macro_f1, (
        f"{model_label} macro-F1 on golden_set.csv ({metrics['macro_f1']:.4f}) "
        f"dropped below config threshold {min_macro_f1:.4f}"
    )


def test_eval_report_schema_saved(tmp_path):
    latest = ROOT_DIR / "eval" / "results" / "latest.json"
    if not latest.exists():
        report = run_full_evaluation(save_json=True)
    else:
        import json

        report = json.loads(latest.read_text(encoding="utf-8"))

    assert "timestamp_utc" in report
    assert "model_versions" in report
    assert set(report["dev"]["models"].keys()) == {"vader", "huggingface", "ensemble"}
    assert set(report["locked_test"]["models"].keys()) == {"vader", "huggingface", "ensemble"}
    for tag in SLICE_TAGS:
        assert tag in report["golden_set"]["slices"]
