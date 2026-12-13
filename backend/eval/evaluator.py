"""
backend/eval/evaluator.py
-------------------------
Stage 1 evaluation framework for SpiceMeter / VibeCheck.

Features:
- Loads config from config/settings.yaml (zero magic numbers).
- Loads data/labeled_sample.csv (review_text, human_label, optional tag & aspect labels).
- Splits deterministically into 60% dev set and 40% locked test set (never tunes on test).
- Evaluates VADER, Hugging Face primary model, and Ensemble (once built in Stage 2).
- Reports accuracy, macro-F1, per-class precision/recall/F1, and 3x3 confusion matrix.
- Computes slice accuracy separately for:
    mixed, negation, sarcasm, short (< 8 words), and hinglish.
- Evaluates tests/golden_set.csv and saves timestamped JSON reports in eval/results/.
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from importlib.metadata import PackageNotFoundError, version as pkg_version
from pathlib import Path
from typing import Any

import pandas as pd
import yaml
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    precision_recall_fscore_support,
)
from sklearn.model_selection import train_test_split

from backend.nlp_pipeline import (
    analyze_vader,
    apply_negation_adjustment,
    detect_aspects_in_clause,
    detect_language,
    get_hf_model,
    get_multilingual_hf_model,
    infer_responsible_party,
    split_into_clauses,
)
from data.load_data import clean_review_text

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
DEFAULT_CONFIG_PATH = ROOT_DIR / "config" / "settings.yaml"
LABELS_ORDER = ["positive", "neutral", "negative"]
VALID_LABELS = set(LABELS_ORDER)
SLICE_TAGS = ["mixed", "negation", "sarcasm", "short", "hinglish"]


def load_eval_config(config_path: Path = DEFAULT_CONFIG_PATH) -> dict[str, Any]:
    """Read evaluation and model settings from config/settings.yaml."""
    with open(config_path, "r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def _rating_to_approx_label(rating: Any) -> str:
    try:
        val = int(float(rating))
    except (TypeError, ValueError):
        return "neutral"
    if val >= 4:
        return "positive"
    if val <= 2:
        return "negative"
    return "neutral"


def extract_review_tags(text: str, explicit_tag: str = "", short_max_words: int = 8) -> set[str]:
    """
    Return the set of difficulty slice tags for a review:
    {'mixed', 'negation', 'sarcasm', 'short', 'hinglish'}.
    Uses explicit `tag` column entries first, plus automatic structural checks.
    """
    tags: set[str] = set()
    raw_tag = str(explicit_tag or "").strip().lower()
    if raw_tag and raw_tag != "nan":
        for part in re.split(r"[,;|/]+", raw_tag):
            p = part.strip()
            if p in {"mixed", "mixed opinion", "mixed_opinion"}:
                tags.add("mixed")
            elif p in SLICE_TAGS:
                tags.add(p)

    # Structural detectors ensure slices work even if `tag` is omitted in labeled_sample.csv
    cleaned = str(text or "").strip()
    if cleaned and len(cleaned.split()) < short_max_words:
        tags.add("short")

    if detect_language(cleaned) in {"hinglish", "hindi", "mixed"}:
        tags.add("hinglish")

    lower = cleaned.lower()
    if re.search(r"\b(not|never|no|neither|without|hardly|nahi|nhi)\b|n't\b", lower):
        tags.add("negation")
    if re.search(r"\b(but|however|although|though|yet|even though|lekin|par|magar)\b", lower):
        tags.add("mixed")

    sarcasm_cues = [
        "oh great", "five star", "best service ever", "best app update ever",
        "love how", "yeah right", "brilliant", "thanks a lot", "genius interface",
    ]
    if any(cue in lower for cue in sarcasm_cues) and any(
        neg in lower for neg in ["cold", "wait", "crash", "late", "stale", "squished", "fee", "cancel", "hour"]
    ):
        tags.add("sarcasm")

    return tags


def load_labeled_dataset(csv_path: Path, short_max_words: int = 8) -> tuple[pd.DataFrame, str]:
    """
    Load a CSV dataset for evaluation.
    Returns (dataframe, label_source) where label_source is either
    'human_labels' or 'approx_star_rating_proxy'.
    """
    if not csv_path.exists():
        raise FileNotFoundError(f"Evaluation dataset not found: {csv_path}")

    df = pd.read_csv(csv_path)
    text_col = "review_text" if "review_text" in df.columns else "cleaned_text"
    if text_col not in df.columns:
        raise ValueError(f"{csv_path} must contain a 'review_text' column.")

    df = df.copy()
    df["eval_text"] = df[text_col].astype("object").fillna("").astype(str).map(clean_review_text)
    df = df[df["eval_text"].str.len() > 0].copy()

    if "human_label" in df.columns:
        df["human_label_norm"] = (
            df["human_label"].astype("object").fillna("").astype(str).str.strip().str.lower()
        )
        labeled = df[df["human_label_norm"].isin(VALID_LABELS)].copy()
    else:
        labeled = pd.DataFrame()

    if len(labeled) > 0:
        labeled["y_true"] = labeled["human_label_norm"]
        label_source = "human_labels"
        target_df = labeled
    elif "rating" in df.columns:
        target_df = df.copy()
        target_df["y_true"] = target_df["rating"].apply(_rating_to_approx_label)
        label_source = "approx_star_rating_proxy"
    else:
        raise ValueError(f"{csv_path} has no valid 'human_label' values and no 'rating' fallback.")

    tag_col = (
        target_df["tag"].astype("object").fillna("").astype(str)
        if "tag" in target_df.columns
        else pd.Series([""] * len(target_df), index=target_df.index)
    )
    target_df["slice_tags"] = [
        sorted(extract_review_tags(txt, tg, short_max_words=short_max_words))
        for txt, tg in zip(target_df["eval_text"], tag_col)
    ]

    # Preserve optional Step 8 food-delivery evaluation columns if provided
    for opt_col in ("aspect_labels", "aspect", "aspect_sentiment", "responsible_party", "language"):
        if opt_col not in target_df.columns:
            target_df[opt_col] = ""
        else:
            target_df[opt_col] = (
                target_df[opt_col].astype("object").fillna("").astype(str).str.strip().str.lower()
            )

    return target_df.reset_index(drop=True), label_source


def split_dev_test(
    df: pd.DataFrame,
    dev_ratio: float = 0.60,
    seed: int = 42,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """
    Deterministically split dataset into dev (60%) and locked test (40%).
    Stratifies by `y_true` whenever each class has >= 2 examples.
    """
    if len(df) < 5:
        return df.copy(), df.iloc[0:0].copy()

    class_counts = df["y_true"].value_counts()
    can_stratify = len(class_counts) > 1 and int(class_counts.min()) >= 2
    stratify_col = df["y_true"] if can_stratify else None

    dev_df, test_df = train_test_split(
        df,
        train_size=dev_ratio,
        random_state=seed,
        stratify=stratify_col,
    )
    return dev_df.reset_index(drop=True), test_df.reset_index(drop=True)


def compute_classification_metrics(y_true: list[str], y_pred: list[str]) -> dict[str, Any]:
    """Compute accuracy, macro-F1, per-class precision/recall/F1, and confusion matrix."""
    if not y_true:
        return {
            "count": 0,
            "accuracy": 0.0,
            "macro_f1": 0.0,
            "per_class": {},
            "labels_order": LABELS_ORDER,
            "confusion_matrix": [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
        }

    acc = float(accuracy_score(y_true, y_pred))
    macro_p, macro_r, macro_f1, _ = precision_recall_fscore_support(
        y_true, y_pred, labels=LABELS_ORDER, average="macro", zero_division=0
    )
    per_p, per_r, per_f1, support = precision_recall_fscore_support(
        y_true, y_pred, labels=LABELS_ORDER, average=None, zero_division=0
    )
    cm = confusion_matrix(y_true, y_pred, labels=LABELS_ORDER).tolist()

    return {
        "count": len(y_true),
        "accuracy": round(acc, 4),
        "macro_precision": round(float(macro_p), 4),
        "macro_recall": round(float(macro_r), 4),
        "macro_f1": round(float(macro_f1), 4),
        "per_class": {
            lbl: {
                "precision": round(float(p), 4),
                "recall": round(float(r), 4),
                "f1": round(float(f), 4),
                "support": int(s),
            }
            for lbl, p, r, f, s in zip(LABELS_ORDER, per_p, per_r, per_f1, support)
        },
        "labels_order": LABELS_ORDER,
        "confusion_matrix": cm,
    }


def compute_slice_metrics(
    df: pd.DataFrame,
    predictions_by_model: dict[str, list[str]],
) -> dict[str, dict[str, Any]]:
    """Evaluate accuracy separately for mixed, negation, sarcasm, short, and hinglish slices."""
    slices: dict[str, dict[str, Any]] = {}
    y_true_all = df["y_true"].tolist()

    for tag in SLICE_TAGS:
        indices = [i for i, tags in enumerate(df["slice_tags"]) if tag in tags]
        if not indices:
            slices[tag] = {"count": 0}
            continue

        slice_true = [y_true_all[i] for i in indices]
        entry: dict[str, Any] = {"count": len(indices)}
        for model_key, preds in predictions_by_model.items():
            if preds is None:
                entry[f"{model_key}_accuracy"] = None
                continue
            slice_pred = [preds[i] for i in indices]
            entry[f"{model_key}_accuracy"] = round(float(accuracy_score(slice_true, slice_pred)), 4)
        slices[tag] = entry

    return slices


def _predict_models(texts: list[str], batch_size: int = 32) -> tuple[dict[str, list[str] | None], dict[str, Any] | None, dict[str, str]]:
    """Run VADER, Hugging Face, and Stage 2 SentimentEngine ensemble."""
    vader_preds = [analyze_vader(t)["label"] for t in texts]

    hf_model = get_hf_model()
    hf_raw = hf_model.predict_batch(texts, batch_size=batch_size)
    hf_preds = [r["label"] for r in hf_raw]

    ensemble_preds: list[str] | None = None
    ensemble_raw: list[dict[str, Any]] | None = None
    ensemble_version = "pending_stage_2"
    try:
        from backend.engine.sentiment_engine import get_sentiment_engine

        engine = get_sentiment_engine(reset=True)
        ensemble_raw = engine.predict(texts, use_cache=False)
        # Use raw_label for 3-class macro-F1/confusion matrix comparison;
        # uncertain rate and decided_accuracy are reported alongside it.
        ensemble_preds = [r["raw_label"] for r in ensemble_raw]
        ensemble_version = engine.model_version
    except ImportError:
        ensemble_preds = None

    versions = {
        "vader": _safe_pkg_version("vaderSentiment"),
        "huggingface": hf_model.model_name,
        "transformers": _safe_pkg_version("transformers"),
        "ensemble": ensemble_version,
    }
    return {
        "vader": vader_preds,
        "huggingface": hf_preds,
        "ensemble": ensemble_preds,
    }, ensemble_raw, versions


def _safe_pkg_version(name: str) -> str:
    try:
        return pkg_version(name)
    except PackageNotFoundError:
        return "unknown"


def _evaluate_frame(df: pd.DataFrame, batch_size: int) -> tuple[dict[str, Any], dict[str, str]]:
    texts = df["eval_text"].tolist()
    y_true = df["y_true"].tolist()
    preds_map, ensemble_raw, versions = _predict_models(texts, batch_size=batch_size)

    models_report: dict[str, Any] = {}
    for model_key, preds in preds_map.items():
        if preds is None:
            models_report[model_key] = {
                "status": "pending_stage_2",
                "note": "Ensemble model will be evaluated once Stage 2 SentimentEngine is implemented.",
            }
        else:
            metrics = compute_classification_metrics(y_true, preds)
            if model_key == "ensemble" and ensemble_raw is not None:
                from backend.eval.calibration import build_calibration_table

                uncertain_indices = [i for i, r in enumerate(ensemble_raw) if r.get("uncertain")]
                decided_indices = [i for i, r in enumerate(ensemble_raw) if not r.get("uncertain")]
                decided_acc = (
                    round(
                        float(
                            accuracy_score(
                                [y_true[i] for i in decided_indices],
                                [preds[i] for i in decided_indices],
                            )
                        ),
                        4,
                    )
                    if decided_indices
                    else None
                )
                metrics["uncertain_count"] = len(uncertain_indices)
                metrics["uncertain_pct"] = round((len(uncertain_indices) / len(y_true)) * 100, 2) if y_true else 0.0
                metrics["decided_count"] = len(decided_indices)
                metrics["decided_accuracy"] = decided_acc
                metrics["calibration"] = build_calibration_table(
                    [float(r["confidence"]) for r in ensemble_raw],
                    y_true,
                    preds,
                )
            models_report[model_key] = metrics

    slice_report = compute_slice_metrics(df, preds_map)
    food_metrics = compute_food_delivery_submetrics(df, preds_map, batch_size=batch_size)
    return {"models": models_report, "slices": slice_report, "food_delivery_metrics": food_metrics}, versions


def compute_food_delivery_submetrics(
    df: pd.DataFrame,
    preds_map: dict[str, list[str] | None],
    batch_size: int = 32,
) -> dict[str, Any]:
    """
    Compute Step 8 food-delivery evaluation metrics when labeled columns exist:
      - Aspect detection precision, recall, F1
      - Aspect-sentiment accuracy (with negation + contrast splitting)
      - Responsible-party accuracy (`platform`, `delivery_partner`, `restaurant`)
      - Accuracy & macro-F1 split by `language` (`english`, `hinglish`, `hindi`, `mixed`)
    """
    has_aspect_col = "aspect" in df.columns and bool((df["aspect"].astype(str).str.strip() != "").any())
    has_party_col = (
        "responsible_party" in df.columns
        and bool((df["responsible_party"].astype(str).str.strip() != "").any())
    )

    tp = fp = fn = 0
    aspect_eval_rows = 0
    clause_jobs: list[dict[str, Any]] = []
    party_total = 0
    party_correct = 0

    if has_aspect_col:
        for idx, row in df.iterrows():
            raw_true_asp = str(row.get("aspect", "") or "").strip().lower()
            if not raw_true_asp:
                continue
            aspect_eval_rows += 1
            true_aspects = {a.strip() for a in raw_true_asp.split("|") if a.strip()}
            text = str(row.get("eval_text", "") or "")
            clauses = split_into_clauses(text)

            pred_aspects_to_clauses: dict[str, list[str]] = {}
            for clause in clauses:
                for asp in detect_aspects_in_clause(clause):
                    pred_aspects_to_clauses.setdefault(asp, []).append(clause)

            pred_aspects = set(pred_aspects_to_clauses.keys())
            tp += len(true_aspects & pred_aspects)
            fp += len(pred_aspects - true_aspects)
            fn += len(true_aspects - pred_aspects)

            # Evaluate aspect-sentiment and responsible-party on the primary ground-truth aspect
            ordered_true = [a.strip() for a in raw_true_asp.split("|") if a.strip()]
            primary_asp = ordered_true[0] if ordered_true else ""
            true_asp_sent = str(row.get("aspect_sentiment", "") or "").strip().lower()
            true_party = str(row.get("responsible_party", "") or "").strip().lower()
            matched_clauses = pred_aspects_to_clauses.get(primary_asp) if primary_asp else None
            if matched_clauses:
                first_clause = matched_clauses[0]
                if true_asp_sent in VALID_LABELS:
                    clause_jobs.append(
                        {
                            "clause": first_clause,
                            "true_sentiment": true_asp_sent,
                        }
                    )
                if has_party_col and true_party:
                    party_total += 1
                    pred_party = infer_responsible_party(primary_asp, first_clause)
                    if pred_party == true_party:
                        party_correct += 1

    asp_prec = round(tp / (tp + fp), 4) if (tp + fp) > 0 else 0.0
    asp_rec = round(tp / (tp + fn), 4) if (tp + fn) > 0 else 0.0
    asp_f1 = round((2 * asp_prec * asp_rec) / (asp_prec + asp_rec), 4) if (asp_prec + asp_rec) > 0 else 0.0

    # Batch-score matched clauses for aspect-sentiment accuracy
    asp_sent_correct = 0
    if clause_jobs:
        hf_model = get_hf_model()
        clause_preds = hf_model.predict_batch([c["clause"] for c in clause_jobs], batch_size=batch_size)
        for job, pred in zip(clause_jobs, clause_preds):
            _, adj_label = apply_negation_adjustment(job["clause"], pred["signed_score"], pred["label"])
            if adj_label == job["true_sentiment"]:
                asp_sent_correct += 1

    asp_sent_acc = round(asp_sent_correct / len(clause_jobs), 4) if clause_jobs else None
    party_acc = round(party_correct / party_total, 4) if party_total > 0 else None

    # Language-split accuracy (using explicit `language` column if populated, else detect_language)
    langs: list[str] = []
    explicit_lang_col = df["language"].tolist() if "language" in df.columns else [""] * len(df)
    for txt, exp in zip(df["eval_text"].tolist(), explicit_lang_col):
        cleaned_exp = str(exp or "").strip().lower()
        langs.append(cleaned_exp if cleaned_exp in {"english", "hinglish", "hindi", "mixed"} else detect_language(txt))

    y_true_all = df["y_true"].tolist()
    texts_all = df["eval_text"].tolist()

    # Run multilingual model on non-English subset for fair comparison
    non_en_idxs = [i for i, lc in enumerate(langs) if lc in {"hinglish", "hindi", "mixed"}]
    multi_preds_by_idx: dict[int, str] = {}
    if non_en_idxs:
        multi_model = get_multilingual_hf_model()
        m_out = multi_model.predict_batch([texts_all[i] for i in non_en_idxs], batch_size=batch_size)
        for idx_i, pred in zip(non_en_idxs, m_out):
            multi_preds_by_idx[idx_i] = pred["label"]

    language_split: dict[str, dict[str, Any]] = {}
    for lang_key in ("english", "hinglish", "hindi", "mixed"):
        idxs = [i for i, lc in enumerate(langs) if lc == lang_key]
        if not idxs:
            continue
        sub_y = [y_true_all[i] for i in idxs]
        entry: dict[str, Any] = {"count": len(idxs)}
        for m_key in ("vader", "huggingface", "ensemble"):
            preds = preds_map.get(m_key)
            if preds is None:
                entry[f"{m_key}_accuracy"] = None
                entry[f"{m_key}_macro_f1"] = None
            else:
                sub_p = [preds[i] for i in idxs]
                entry[f"{m_key}_accuracy"] = round(float(accuracy_score(sub_y, sub_p)), 4)
                _, _, mf1, _ = precision_recall_fscore_support(
                    sub_y, sub_p, labels=LABELS_ORDER, average="macro", zero_division=0
                )
                entry[f"{m_key}_macro_f1"] = round(float(mf1), 4)
        if idxs and all(i in multi_preds_by_idx for i in idxs):
            sub_mp = [multi_preds_by_idx[i] for i in idxs]
            entry["multilingual_accuracy"] = round(float(accuracy_score(sub_y, sub_mp)), 4)
        else:
            entry["multilingual_accuracy"] = None
        language_split[lang_key] = entry

    return {
        "aspect_detection": {
            "evaluated_rows": aspect_eval_rows,
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "precision": asp_prec,
            "recall": asp_rec,
            "f1": asp_f1,
        },
        "aspect_sentiment": {
            "matched_count": len(clause_jobs),
            "correct": asp_sent_correct,
            "accuracy": asp_sent_acc,
        },
        "responsible_party": {
            "matched_count": party_total,
            "correct": party_correct,
            "accuracy": party_acc,
        },
        "language_split": language_split,
    }


def run_full_evaluation(
    config_path: Path = DEFAULT_CONFIG_PATH,
    save_json: bool = True,
) -> dict[str, Any]:
    """
    Execute Stage 1 evaluation on:
      1. data/labeled_sample.csv split into 60% dev and 40% locked test set
      2. tests/golden_set.csv tricky benchmark
    Saves timestamped JSON + latest.json under eval/results/.
    """
    cfg = load_eval_config(config_path)
    eval_cfg = cfg["evaluation"]
    model_cfg = cfg["models"]

    batch_size = int(model_cfg.get("batch_size", 32))
    short_max = int(eval_cfg.get("short_review_max_words", 8))

    labeled_path = ROOT_DIR / eval_cfg["labeled_sample_path"]
    labeled_df, labeled_source = load_labeled_dataset(labeled_path, short_max_words=short_max)
    dev_df, test_df = split_dev_test(
        labeled_df,
        dev_ratio=float(eval_cfg["dev_ratio"]),
        seed=int(eval_cfg["split_seed"]),
    )

    dev_eval, versions = _evaluate_frame(dev_df, batch_size=batch_size)
    test_eval, _ = _evaluate_frame(test_df, batch_size=batch_size)
    full_eval, _ = _evaluate_frame(labeled_df, batch_size=batch_size)

    golden_path = ROOT_DIR / eval_cfg["golden_set_path"]
    golden_eval = None
    golden_count = 0
    if golden_path.exists():
        golden_df, golden_source = load_labeled_dataset(golden_path, short_max_words=short_max)
        golden_count = len(golden_df)
        golden_res, _ = _evaluate_frame(golden_df, batch_size=batch_size)
        golden_eval = {
            "path": eval_cfg["golden_set_path"],
            "count": golden_count,
            "label_source": golden_source,
            **golden_res,
        }

    now = datetime.now(timezone.utc)
    report: dict[str, Any] = {
        "timestamp_utc": now.isoformat(),
        "config_version": cfg.get("config_version", "1.0.0"),
        "model_versions": versions,
        "dataset": {
            "path": eval_cfg["labeled_sample_path"],
            "label_source": labeled_source,
            "total_rows": len(labeled_df),
            "dev_rows": len(dev_df),
            "locked_test_rows": len(test_df),
            "dev_ratio": eval_cfg["dev_ratio"],
            "test_ratio": eval_cfg["test_ratio"],
            "split_seed": eval_cfg["split_seed"],
        },
        "dev": dev_eval,
        "locked_test": test_eval,
        "overall": full_eval,
        "golden_set": golden_eval,
    }

    if save_json:
        results_dir = ROOT_DIR / eval_cfg["results_dir"]
        results_dir.mkdir(parents=True, exist_ok=True)
        stamp = now.strftime("%Y%m%d_%H%M%S")
        out_path = results_dir / f"eval_{stamp}.json"
        latest_path = results_dir / "latest.json"
        payload = json.dumps(report, indent=2)
        out_path.write_text(payload, encoding="utf-8")
        latest_path.write_text(payload, encoding="utf-8")
        report["saved_to"] = str(out_path.relative_to(ROOT_DIR))

    return report
