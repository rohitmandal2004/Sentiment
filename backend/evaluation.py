"""
backend/evaluation.py
---------------------
Model evaluation utilities comparing VADER (baseline) against the Hugging Face
Transformer model on `data/labeled_sample.csv`.

If the user has filled in the `human_label` column (`positive` / `neutral` /
`negative`), evaluation uses those gold human labels. If `human_label` is still
empty, it falls back to approximate star-rating labels (1-2=negative, 3=neutral,
4-5=positive) and clearly flags this in the response so the UI reminds the user
to fill `data/labeled_sample.csv`.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    precision_recall_fscore_support,
)

from backend.database import DB_PATH, load_cached_reviews
from backend.nlp_pipeline import (
    analyze_vader,
    detect_language,
    get_hf_model,
    get_multilingual_hf_model,
    normalize_hinglish_text,
)
from data.load_data import LABELED_SAMPLE_CSV, clean_review_text

LABELS_ORDER = ["positive", "neutral", "negative"]
VALID_HUMAN_LABELS = set(LABELS_ORDER)

# Curated Hinglish food-delivery benchmark used to compare English vs Multilingual
# model accuracy whenever `labeled_sample.csv` contains fewer than 10 Hinglish rows.
HINGLISH_BENCHMARK = [
    ("Khana bahut tasty aur garam tha, rider bhi time pe aaya!", "positive"),
    ("Delivery bahut late thi aur khana bilkul thanda ho gaya yaar.", "negative"),
    ("App ekdum bakwas hai, payment pe baar baar crash hota hai.", "negative"),
    ("Mast discount mila aaj, price bhi kaafi kam tha aur taste accha tha.", "positive"),
    ("Customer support ne koi help nahi ki, refund bhi nahi diya.", "negative"),
    ("Order theek thaak tha, time pe aaya aur khana normal tha.", "neutral"),
    ("Bhai bahut jaldi delivery kar di, packaging bhi ekdum mast thi.", "positive"),
    ("Paisa barbaad ho gaya, stale food bheja aur quantity bahut kam thi.", "negative"),
    ("Rider ne call nahi uthaya aur 50 minute der kar di.", "negative"),
    ("Support agent ne turant refund de diya, bahut accha response tha.", "positive"),
    ("App update ke baad login bilkul nahi ho raha, bekar glitch hai.", "negative"),
    ("Khana average tha, na zyada accha na zyada bura.", "neutral"),
    ("Offer lagake sasta pada, aur pizza bhi garam aur fresh aaya.", "positive"),
    ("Kya ghatiya service hai, ek ghante wait karne ke baad order cancel.", "negative"),
    ("Thik hai bhai, normal delivery time aur standard price.", "neutral"),
    ("Bohot hi bekar experience, thanda khana aur extra charges.", "negative"),
    ("Swiggy se order kiya tha, rider polite tha aur khana lajawab tha.", "positive"),
    ("Delivery partner jaldi aa gaya lekin khana thoda thanda tha.", "neutral"),
]


def rating_to_approx_label(rating: int) -> str:
    """Approximate sentiment label from 1-5 star rating (noisy proxy only)."""
    if rating >= 4:
        return "positive"
    if rating <= 2:
        return "negative"
    return "neutral"


def tag_error_type(text: str) -> str:
    """
    Heuristically categorize why an NLP model likely misread a review:
      - sarcasm: positive-sounding phrases used sarcastically in a complaint
      - negation: negation words like 'not', 'never', "n't" flipping meaning
      - mixed opinion: contrast conjunctions ('but', 'however', 'though', 'yet')
    """
    t = (text or "").lower()

    sarcasm_cues = [
        "oh great",
        "five star",
        "best service ever",
        "best app update ever",
        "love how",
        "truly ",
        "brilliant ",
        "thanks ",
        "yeah right",
    ]
    if any(cue in t for cue in sarcasm_cues) and any(
        neg in t for neg in ["cold", "wait", "crash", "late", "stale", "squished", "closed", "fee", "dinner"]
    ):
        return "sarcasm"

    if re.search(r"\b(not|never|no|neither|without|hardly)\b|n't\b", t):
        return "negation"

    if re.search(r"\b(but|however|although|though|yet|even though)\b", t):
        return "mixed opinion"

    return "other"


def _compute_metrics(y_true: list[str], y_pred: list[str]) -> dict[str, Any]:
    """Calculate accuracy, macro precision/recall/F1, and 3x3 confusion matrix."""
    acc = float(accuracy_score(y_true, y_pred))
    prec, rec, f1, _ = precision_recall_fscore_support(
        y_true,
        y_pred,
        labels=LABELS_ORDER,
        average="macro",
        zero_division=0,
    )
    cm = confusion_matrix(y_true, y_pred, labels=LABELS_ORDER).tolist()

    per_class_p, per_class_r, per_class_f1, support = precision_recall_fscore_support(
        y_true,
        y_pred,
        labels=LABELS_ORDER,
        average=None,
        zero_division=0,
    )
    per_class = {
        lbl: {
            "precision": round(float(p), 3),
            "recall": round(float(r), 3),
            "f1": round(float(f), 3),
            "support": int(s),
        }
        for lbl, p, r, f, s in zip(LABELS_ORDER, per_class_p, per_class_r, per_class_f1, support)
    }

    return {
        "accuracy": round(acc, 4),
        "precision": round(float(prec), 4),
        "recall": round(float(rec), 4),
        "f1": round(float(f1), 4),
        "labels_order": LABELS_ORDER,
        "confusion_matrix": cm,
        "per_class": per_class,
    }


def _collect_failures(
    eval_df: pd.DataFrame,
    pred_col: str,
    model_label: str,
    limit: int = 12,
) -> list[dict[str, Any]]:
    """Collect misclassified reviews tagged by error type (sarcasm/negation/mixed opinion)."""
    mismatches = eval_df[eval_df["true_label"] != eval_df[pred_col]].copy()
    if len(mismatches) == 0:
        return []

    mismatches["error_type"] = mismatches["review_text"].apply(tag_error_type)
    # Prioritize the three classic NLP failure categories first
    priority = {"sarcasm": 0, "negation": 1, "mixed opinion": 2, "other": 3}
    mismatches["_prio"] = mismatches["error_type"].map(priority).fillna(3)
    mismatches = mismatches.sort_values("_prio")

    # Pick diverse examples across error types
    selected: list[dict[str, Any]] = []
    for err_type in ["sarcasm", "negation", "mixed opinion", "other"]:
        sub = mismatches[mismatches["error_type"] == err_type].head(4)
        for _, row in sub.iterrows():
            selected.append(
                {
                    "model": model_label,
                    "app_name": row["app_name"],
                    "review_text": row["review_text"],
                    "rating": int(row["rating"]),
                    "true_label": row["true_label"],
                    "predicted_label": row[pred_col],
                    "error_type": row["error_type"],
                }
            )
            if len(selected) >= limit:
                return selected
    return selected[:limit]


def evaluate_models(
    sample_csv: Path = LABELED_SAMPLE_CSV,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """
    Evaluate VADER vs Hugging Face on `data/labeled_sample.csv`.
    Reuses cached predictions from SQLite when the review IDs match, and runs
    inference only for any uncached rows.
    """
    if not sample_csv.exists():
        raise FileNotFoundError(
            f"Labeled sample file not found at {sample_csv}. Run data/load_data.py first."
        )

    sample_df = pd.read_csv(sample_csv, encoding="utf-8")
    total_rows = int(len(sample_df))
    if total_rows == 0:
        raise ValueError("labeled_sample.csv is empty.")

    # Normalize human_label entries
    if "human_label" in sample_df.columns:
        sample_df["human_label_clean"] = (
            sample_df["human_label"].astype("string").fillna("").str.strip().str.lower()
        )
    else:
        sample_df["human_label_clean"] = ""

    valid_human_mask = sample_df["human_label_clean"].isin(VALID_HUMAN_LABELS)
    human_filled_count = int(valid_human_mask.sum())

    if human_filled_count > 0:
        eval_df = sample_df[valid_human_mask].copy()
        eval_df["true_label"] = eval_df["human_label_clean"]
        evaluation_source = "human_labels"
        source_note = (
            f"Evaluated using {human_filled_count} manually labeled reviews from "
            "data/labeled_sample.csv."
        )
    else:
        eval_df = sample_df.copy()
        eval_df["true_label"] = eval_df["rating"].astype(int).apply(rating_to_approx_label)
        evaluation_source = "star_rating_proxy"
        source_note = (
            "The `human_label` column in data/labeled_sample.csv is still empty. "
            "Showing approximate evaluation using star ratings (1-2=negative, 3=neutral, "
            "4-5=positive). Remember: star ratings are only approximate labels!"
        )

    # Match against cached predictions in SQLite where possible
    cached_df = load_cached_reviews(db_path=db_path)
    cached_by_text = (
        cached_df.drop_duplicates(subset=["cleaned_text"])
        .set_index("cleaned_text")[["vader_label", "hf_label"]]
        .to_dict("index")
        if len(cached_df) > 0
        else {}
    )

    cleaned_texts = [
        str(row.get("cleaned_text") or clean_review_text(str(row["review_text"])))
        for _, row in eval_df.iterrows()
    ]

    vader_preds: list[str] = []
    hf_preds: list[str] = []
    missing_indices: list[int] = []
    missing_texts: list[str] = []

    for i, ctext in enumerate(cleaned_texts):
        if ctext in cached_by_text:
            vader_preds.append(cached_by_text[ctext]["vader_label"])
            hf_preds.append(cached_by_text[ctext]["hf_label"])
        else:
            vader_preds.append(analyze_vader(ctext)["label"])
            hf_preds.append("")
            missing_indices.append(i)
            missing_texts.append(ctext)

    if missing_texts:
        hf_model = get_hf_model()
        batch_out = hf_model.predict_batch(missing_texts)
        for idx, pred in zip(missing_indices, batch_out):
            hf_preds[idx] = pred["label"]

    eval_df["vader_pred"] = vader_preds
    eval_df["hf_pred"] = hf_preds

    y_true = eval_df["true_label"].tolist()
    vader_metrics = _compute_metrics(y_true, vader_preds)
    hf_metrics = _compute_metrics(y_true, hf_preds)

    vader_failures = _collect_failures(eval_df, "vader_pred", "VADER", limit=12)
    hf_failures = _collect_failures(eval_df, "hf_pred", "Hugging Face", limit=12)

    # Feature 5 + Step 4: Per-language accuracy (English, Hinglish, Hindi, Mixed) with sample sizes
    if "language" in eval_df.columns and bool((eval_df["language"].astype(str).str.strip() != "").any()):
        eval_df["language"] = [
            (str(exp).strip().lower() if str(exp).strip().lower() in {"english", "hinglish", "hindi", "mixed"} else detect_language(t))
            for exp, t in zip(eval_df["language"].tolist(), cleaned_texts)
        ]
    else:
        eval_df["language"] = [detect_language(t) for t in cleaned_texts]
    eng_df = eval_df[eval_df["language"] == "english"]
    hin_df = eval_df[eval_df["language"].isin(["hinglish", "hindi", "mixed"])]

    if len(hin_df) >= 8:
        hin_texts = [normalize_hinglish_text(clean_review_text(str(t))) for t in hin_df["review_text"].tolist()]
        hin_true = hin_df["true_label"].tolist()
        hin_en_preds = hin_df["hf_pred"].tolist()
        hin_vader_preds = hin_df["vader_pred"].tolist()
        hin_langs = hin_df["language"].tolist()
        hin_source = "dataset_hinglish"
    else:
        hin_texts = [normalize_hinglish_text(t) for t, _ in HINGLISH_BENCHMARK]
        hin_true = [lbl for _, lbl in HINGLISH_BENCHMARK]
        hf_model = get_hf_model()
        hin_en_preds = [p["label"] for p in hf_model.predict_batch(hin_texts)]
        hin_vader_preds = [analyze_vader(t)["label"] for t in hin_texts]
        hin_langs = [detect_language(t) for t in hin_texts]
        hin_source = "hinglish_benchmark"

    multi_model = get_multilingual_hf_model()
    hin_multi_preds = [p["label"] for p in multi_model.predict_batch(hin_texts)]

    eng_en_acc = round(float(accuracy_score(eng_df["true_label"], eng_df["hf_pred"])), 4) if len(eng_df) > 0 else 0.0
    eng_vader_acc = round(float(accuracy_score(eng_df["true_label"], eng_df["vader_pred"])), 4) if len(eng_df) > 0 else 0.0
    hin_en_acc = round(float(accuracy_score(hin_true, hin_en_preds)), 4)
    hin_vader_acc = round(float(accuracy_score(hin_true, hin_vader_preds)), 4)
    hin_multi_acc = round(float(accuracy_score(hin_true, hin_multi_preds)), 4)

    drop_pct = round((eng_en_acc - hin_en_acc) * 100, 1)
    if drop_pct > 0:
        lang_finding = (
            f"English RoBERTa accuracy drops by {drop_pct}% on Hinglish/Hindi reviews "
            f"({eng_en_acc * 100:.1f}% on n={len(eng_df)} English vs {hin_en_acc * 100:.1f}% on n={len(hin_texts)} Hinglish/mixed). "
            f"Multilingual XLM-RoBERTa achieves {hin_multi_acc * 100:.1f}% on those same reviews."
        )
    else:
        lang_finding = (
            f"English RoBERTa achieved {eng_en_acc * 100:.1f}% on English (n={len(eng_df)}) and "
            f"{hin_en_acc * 100:.1f}% on Hinglish/Hindi (n={len(hin_texts)}); "
            f"Multilingual XLM-RoBERTa achieved {hin_multi_acc * 100:.1f}%."
        )

    rows: list[dict[str, Any]] = [
        {
            "language": "English",
            "language_code": "english",
            "count": int(len(eng_df)),
            "vader_accuracy": eng_vader_acc,
            "english_hf_accuracy": eng_en_acc,
            "multilingual_hf_accuracy": None,
        },
        {
            "language": "Hinglish / Hindi",
            "language_code": "hinglish",
            "count": int(len(hin_texts)),
            "vader_accuracy": hin_vader_acc,
            "english_hf_accuracy": hin_en_acc,
            "multilingual_hf_accuracy": hin_multi_acc,
        },
    ]

    # Separate fine-grained breakdown across detected non-English categories
    sub_rows: list[dict[str, Any]] = []
    for code, display in (("hinglish", "Hinglish (Roman Hindi)"), ("hindi", "Hindi (Devanagari)"), ("mixed", "Mixed (EN + HI)")):
        idxs = [i for i, lc in enumerate(hin_langs) if lc == code]
        if idxs:
            sub_y = [hin_true[i] for i in idxs]
            sub_rows.append(
                {
                    "language": display,
                    "language_code": code,
                    "count": int(len(idxs)),
                    "vader_accuracy": round(float(accuracy_score(sub_y, [hin_vader_preds[i] for i in idxs])), 4),
                    "english_hf_accuracy": round(float(accuracy_score(sub_y, [hin_en_preds[i] for i in idxs])), 4),
                    "multilingual_hf_accuracy": round(float(accuracy_score(sub_y, [hin_multi_preds[i] for i in idxs])), 4),
                }
            )

    language_comparison = {
        "hinglish_source": hin_source,
        "english_count": int(len(eng_df)),
        "hinglish_count": int(len(hin_texts)),
        "multilingual_model": multi_model.model_name,
        "finding": lang_finding,
        "rows": rows,
        "sub_language_rows": sub_rows,
    }

    # Step 8 food-delivery sub-metrics (aspect detection P/R, aspect-sentiment acc, responsible-party acc)
    food_delivery_metrics = None
    if "aspect" in eval_df.columns and bool((eval_df["aspect"].astype(str).str.strip() != "").any()):
        from backend.eval.evaluator import compute_food_delivery_submetrics

        sub_frame = eval_df.copy()
        sub_frame["eval_text"] = cleaned_texts
        sub_frame["y_true"] = y_true
        food_delivery_metrics = compute_food_delivery_submetrics(
            sub_frame,
            {"vader": vader_preds, "huggingface": hf_preds, "ensemble": None},
        )

    return {
        "evaluation_source": evaluation_source,
        "source_note": source_note,
        "total_sample_rows": total_rows,
        "human_labels_filled": human_filled_count,
        "evaluated_count": int(len(eval_df)),
        "vader": vader_metrics,
        "huggingface": hf_metrics,
        "vader_failures": vader_failures,
        "huggingface_failures": hf_failures,
        "language_comparison": language_comparison,
        "food_delivery_metrics": food_delivery_metrics,
    }
