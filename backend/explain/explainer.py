"""
backend/explain/explainer.py
----------------------------
Stage 7 Explainability & Dataset Quality Report:
  1. `explain_review(review_id, dataset_id)`:
     Shows why a sentiment label was assigned:
       - Model votes (VADER, Hugging Face RoBERTa, Multilingual XLM-RoBERTa if Hinglish, optional LLM)
       - Matched aspects and exact clause/sentence text
       - Word-level influence combining VADER lexicon scores and leave-one-out
         transformer sensitivity (`delta (p_pos - p_neg)` when dropping each word)
  2. `build_quality_report(dataset_id)`:
     Summarizes uncertain review share, skipped rows share & breakdown,
     language mix, star-rating vs text-sentiment disagreement rate, and a clear
     plain-English warning whenever data quality is poor.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

import pandas as pd

from backend.aggregation.stats import check_date_range_overlap
from backend.core.config import get_settings
from backend.core.security import sanitize_ui_text
from backend.database import DB_PATH, get_connection, init_db
from backend.engine.sentiment_engine import get_sentiment_engine
from backend.nlp_pipeline import (
    _VADER,
    analyze_vader,
    detect_language,
    get_hf_model,
    infer_responsible_party,
    resolve_app_type,
)

_WORD_RE = re.compile(r"[A-Za-z0-9']+")


def _fetch_review_and_aspects(
    review_id: int,
    dataset_id: str,
    db_path: Path = DB_PATH,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Load one stored review row and its matched aspect sentences from SQLite."""
    init_db(db_path)
    with get_connection(db_path) as conn:
        if dataset_id in {"default", "active"}:
            row = conn.execute("SELECT * FROM reviews WHERE id = ?", (review_id,)).fetchone()
            if row is None:
                raise KeyError(f"Review #{review_id} not found in dataset '{dataset_id}'.")
            asp_rows = conn.execute(
                """
                SELECT aspect, sentence_text, sentiment_label, sentiment_score, confidence, responsible_party
                FROM aspect_sentiments WHERE review_id = ?
                """,
                (review_id,),
            ).fetchall()
            review_dict = {
                "review_id": int(row["id"]),
                "app_name": row["app_name"],
                "original_text": row["original_text"],
                "cleaned_text": row["cleaned_text"],
                "rating": int(row["rating"]),
                "date": row["date"],
                "language": row["language"] if "language" in row.keys() else detect_language(row["cleaned_text"]),
                "stored_sentiment": row["hf_label"],
                "stored_confidence": float(row["hf_confidence"]),
                "stored_vader_label": row["vader_label"],
                "stored_vader_compound": float(row["vader_compound"]),
                "stored_model_votes": None,
                "stored_model_version": None,
            }
        else:
            row = conn.execute(
                "SELECT * FROM dataset_reviews WHERE dataset_id = ? AND review_index = ?",
                (dataset_id, review_id),
            ).fetchone()
            if row is None:
                raise KeyError(f"Review #{review_id} not found in dataset '{dataset_id}'.")
            asp_rows = conn.execute(
                """
                SELECT aspect, sentence_text, sentiment_label, sentiment_score, confidence, responsible_party
                FROM dataset_aspect_sentiments WHERE dataset_id = ? AND review_id = ?
                """,
                (dataset_id, review_id),
            ).fetchall()
            review_dict = {
                "review_id": int(row["review_index"]),
                "app_name": row["app_name"],
                "original_text": row["original_text"],
                "cleaned_text": row["cleaned_text"],
                "rating": int(row["rating"]),
                "date": row["date"],
                "language": row["language"],
                "stored_sentiment": row["sentiment_label"],
                "stored_confidence": float(row["confidence"]),
                "stored_uncertain": bool(row["uncertain"]),
                "stored_model_votes": json.loads(row["model_votes_json"] or "{}"),
                "stored_model_version": row["model_version"],
            }

    matched_aspects = [
        {
            "aspect": a["aspect"],
            "responsible_party": a["responsible_party"] if "responsible_party" in a.keys() else infer_responsible_party(a["aspect"], a["sentence_text"]),
            "sentence": sanitize_ui_text(a["sentence_text"]),
            "sentiment": a["sentiment_label"],
            "score": round(float(a["sentiment_score"]), 3),
            "confidence": round(float(a["confidence"]), 3),
        }
        for a in asp_rows
    ]
    return review_dict, matched_aspects


def _compute_word_highlights(cleaned_text: str, max_words: int = 28) -> list[dict[str, Any]]:
    """
    Score word-level influence using:
      1. VADER lexicon polarity for each word
      2. Transformer leave-one-word-out sensitivity: how much `(p_pos - p_neg)`
         changes when that word is removed from the sentence.
    Falls back cleanly to VADER-only scores in degraded mode.
    """
    tokens = _WORD_RE.findall(cleaned_text)
    if not tokens:
        return []

    hf_model = get_hf_model(allow_degraded=True)
    # Deduplicate tokens while keeping order and limiting batch size cleanly
    unique_tokens: list[tuple[int, str]] = []
    seen_lower: set[str] = set()
    for idx, tok in enumerate(tokens):
        low = tok.lower()
        if low in seen_lower or len(low) <= 1:
            continue
        seen_lower.add(low)
        unique_tokens.append((idx, tok))
        if len(unique_tokens) >= max_words:
            break

    base_score = 0.0
    perturbed_scores: list[float] = []
    if hf_model is not None and unique_tokens:
        perturbed_texts = []
        for idx, _ in unique_tokens:
            kept = [t for j, t in enumerate(tokens) if j != idx]
            perturbed_texts.append(" ".join(kept) if kept else cleaned_text)
        preds = hf_model.predict_batch([cleaned_text] + perturbed_texts, batch_size=32)
        base_score = float(preds[0]["signed_score"])
        perturbed_scores = [float(p["signed_score"]) for p in preds[1:]]

    highlights: list[dict[str, Any]] = []
    for i, (_, tok) in enumerate(unique_tokens):
        vader_val = float(_VADER.lexicon.get(tok.lower(), 0.0))
        if hf_model is not None and i < len(perturbed_scores):
            # Positive delta => removing `tok` made sentiment MORE negative => `tok` pushes positive!
            tr_inf = round(base_score - perturbed_scores[i], 4)
        else:
            tr_inf = 0.0

        # Combined influence blends normalized VADER score and transformer delta
        norm_vader = max(-1.0, min(1.0, vader_val / 4.0))
        combined = tr_inf if hf_model is not None else norm_vader
        if abs(norm_vader) > 0 and hf_model is not None:
            combined = 0.7 * tr_inf + 0.3 * norm_vader

        if combined >= 0.08 or (abs(tr_inf) < 0.05 and vader_val >= 0.8):
            direction = "positive"
        elif combined <= -0.08 or (abs(tr_inf) < 0.05 and vader_val <= -0.8):
            direction = "negative"
        else:
            direction = "neutral"

        highlights.append(
            {
                "word": tok,
                "vader_score": round(vader_val, 3),
                "transformer_influence": round(tr_inf, 4),
                "influence": round(combined, 4),
                "direction": direction,
            }
        )

    highlights.sort(key=lambda h: abs(h["influence"]), reverse=True)
    return highlights


def explain_review(
    review_id: int,
    dataset_id: str = "default",
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """
    Build a full Stage 7 explainability payload for one review, showing:
      - sentiment, confidence, uncertain flag, model votes, model version
      - matched aspects with exact sentence/clause
      - word-level VADER + transformer highlights & plain-English summary
    """
    rev, matched_aspects = _fetch_review_and_aspects(review_id, dataset_id, db_path=db_path)
    cleaned = rev["cleaned_text"]

    engine = get_sentiment_engine()
    ens = engine.predict([cleaned], use_cache=True)[0]
    highlights = _compute_word_highlights(cleaned)

    top_pos = [h for h in highlights if h["direction"] == "positive"][:5]
    top_neg = [h for h in highlights if h["direction"] == "negative"][:5]

    votes = ens.get("model_votes") or rev.get("stored_model_votes") or {}
    vader_lbl = (votes.get("vader") or {}).get("label", analyze_vader(cleaned)["label"])
    hf_vote = votes.get("huggingface")
    hf_lbl = hf_vote.get("label") if isinstance(hf_vote, dict) else "unavailable (degraded)"

    pos_words_str = ", ".join(h["word"] for h in top_pos[:3]) or "none"
    neg_words_str = ", ".join(h["word"] for h in top_neg[:3]) or "none"

    explanation = (
        f"Predicted '{ens['label']}' ({round(ens['confidence'] * 100, 1)}% confidence). "
        f"VADER voted '{vader_lbl}' while Transformer voted '{hf_lbl}'. "
        f"Strongest positive words: [{pos_words_str}]; negative words: [{neg_words_str}]."
    )
    if ens.get("uncertain"):
        explanation += f" Flagged as uncertain ({ens.get('uncertainty_reason', 'low consensus')})."

    return {
        "review_id": rev["review_id"],
        "dataset_id": dataset_id,
        "app_name": rev["app_name"],
        "rating": rev["rating"],
        "date": rev["date"],
        "language": rev["language"],
        "text": sanitize_ui_text(rev["original_text"]),
        "sentiment": ens["label"],
        "raw_sentiment": ens.get("raw_label", ens["label"]),
        "confidence": ens["confidence"],
        "score": ens["score"],
        "uncertain": bool(ens["uncertain"]),
        "uncertainty_reason": ens.get("uncertainty_reason", ""),
        "degraded_mode": bool(ens.get("degraded_mode", False)),
        "model_version": ens.get("model_version", ""),
        "model_votes": votes,
        "matched_aspects": matched_aspects,
        "word_highlights": highlights,
        "top_positive_words": top_pos,
        "top_negative_words": top_neg,
        "plain_english_explanation": explanation,
    }


def build_quality_report(
    dataset_id: str = "default",
    reviews_df: pd.DataFrame | None = None,
    meta: dict[str, Any] | None = None,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """
    Compute Stage 7 Dataset Quality Report:
      - share of uncertain reviews
      - skipped rows count, share, and breakdown
      - language mix (English / Hinglish / etc.)
      - star-rating vs text-sentiment disagreement rate
      - plain-English warnings when data quality is poor
    """
    init_db(db_path)
    cfg = get_settings()
    min_full = int(cfg.aggregation.min_reviews_for_full_confidence)

    skipped_breakdown: dict[str, int] = {}
    if dataset_id in {"default", "active"}:
        if reviews_df is None or len(reviews_df) == 0:
            raise KeyError("Active dataset has no loaded reviews.")
        df = reviews_df.copy()
        valid_rows = int(len(df))
        raw_count = int((meta or {}).get("raw_count", valid_rows))
        total_rows = max(raw_count, valid_rows)
        skipped_rows = max(0, total_rows - valid_rows)
        skipped_breakdown = {
            "short_empty_or_duplicates": skipped_rows,
        }
        sentiment_col = "hf_label"
        conf_col = "hf_confidence"
        uncertain_thresh = float(cfg.ensemble.uncertain_confidence_threshold)
        if "uncertain" in df.columns:
            uncertain_count = int((df["uncertain"].astype(bool) | (df[sentiment_col] == "uncertain")).sum())
        else:
            uncertain_count = int(
                ((df[sentiment_col] == "uncertain") | (df[conf_col].astype(float) < uncertain_thresh)).sum()
            )
    else:
        with get_connection(db_path) as conn:
            ds_row = conn.execute("SELECT * FROM datasets WHERE id = ?", (dataset_id,)).fetchone()
            if ds_row is None:
                raise KeyError(f"Dataset '{dataset_id}' not found.")
            rev_rows = conn.execute(
                "SELECT * FROM dataset_reviews WHERE dataset_id = ? ORDER BY review_index ASC",
                (dataset_id,),
            ).fetchall()

        total_rows = int(ds_row["total_rows"])
        valid_rows = int(len(rev_rows)) if rev_rows else int(ds_row["valid_rows"])
        skipped_rows = int(ds_row["skipped_rows"])
        skipped_report = json.loads(ds_row["skipped_report_json"] or "{}")
        skipped_breakdown = skipped_report.get("skipped_by_reason") or {}
        df = pd.DataFrame([dict(r) for r in rev_rows])
        if len(df) > 0:
            uncertain_count = int(
                (df["uncertain"].astype(bool) | (df["sentiment_label"] == "uncertain")).sum()
            )
            sentiment_col = "sentiment_label"
        else:
            uncertain_count = 0
            sentiment_col = "sentiment_label"

    skipped_share_pct = round(skipped_rows / total_rows * 100.0, 1) if total_rows > 0 else 0.0
    uncertain_share_pct = round(uncertain_count / valid_rows * 100.0, 1) if valid_rows > 0 else 0.0

    # Language mix
    if len(df) > 0 and "language" in df.columns:
        lang_counts = Counter(df["language"].fillna("english").astype(str).tolist())
    else:
        lang_counts = Counter()
    language_mix = [
        {
            "language": lang,
            "count": int(cnt),
            "pct": round(cnt / valid_rows * 100.0, 1) if valid_rows > 0 else 0.0,
        }
        for lang, cnt in lang_counts.most_common()
    ]

    # Star-rating vs text-sentiment disagreement
    disagreement_count = 0
    if len(df) > 0 and "rating" in df.columns and sentiment_col in df.columns:
        ratings = pd.to_numeric(df["rating"], errors="coerce").fillna(3)
        labels = df[sentiment_col].astype(str).str.lower()
        disagree_mask = ((ratings >= 4) & (labels == "negative")) | (
            (ratings <= 2) & (labels == "positive")
        )
        disagreement_count = int(disagree_mask.sum())
    disagreement_rate_pct = (
        round(disagreement_count / valid_rows * 100.0, 1) if valid_rows > 0 else 0.0
    )

    warnings: list[str] = []

    # Step 7 Domain Dataset Checks: reviews/date-range per app & aspect coverage share
    aspect_covered_ids: set[int] = set()
    if dataset_id in {"default", "active"}:
        with get_connection(db_path) as conn:
            asp_id_rows = conn.execute("SELECT DISTINCT review_id FROM aspect_sentiments").fetchall()
            aspect_covered_ids = {int(r["review_id"]) for r in asp_id_rows}
    else:
        with get_connection(db_path) as conn:
            asp_id_rows = conn.execute(
                "SELECT DISTINCT review_id FROM dataset_aspect_sentiments WHERE dataset_id = ?",
                (dataset_id,),
            ).fetchall()
            aspect_covered_ids = {int(r["review_id"]) for r in asp_id_rows}

    id_col = "id" if "id" in df.columns else ("review_index" if "review_index" in df.columns else None)
    if len(df) > 0 and id_col:
        covered_total = int(df[id_col].astype(int).isin(aspect_covered_ids).sum())
    else:
        covered_total = 0
    aspect_coverage_pct = round(covered_total / valid_rows * 100.0, 1) if valid_rows > 0 else 0.0

    reviews_per_app: list[dict[str, Any]] = []
    date_range_per_app: dict[str, dict[str, Any]] = {}
    if len(df) > 0 and "app_name" in df.columns:
        for app_n, grp in df.groupby("app_name"):
            app_cnt = int(len(grp))
            app_cov = (
                round(int(grp[id_col].astype(int).isin(aspect_covered_ids).sum()) / app_cnt * 100.0, 1)
                if id_col and app_cnt > 0
                else 0.0
            )
            min_d = str(grp["date"].min())[:10] if "date" in grp.columns else ""
            max_d = str(grp["date"].max())[:10] if "date" in grp.columns else ""
            span_days = 0
            if min_d and max_d:
                try:
                    span_days = int((pd.to_datetime(max_d) - pd.to_datetime(min_d)).days) + 1
                except Exception:
                    span_days = 0
            app_t_key, app_t_lbl = resolve_app_type(str(app_n))
            reviews_per_app.append(
                {
                    "app_name": str(app_n),
                    "app_type": app_t_key,
                    "app_type_label": app_t_lbl,
                    "review_count": app_cnt,
                    "min_date": min_d,
                    "max_date": max_d,
                    "span_days": span_days,
                    "aspect_coverage_pct": app_cov,
                }
            )
            date_range_per_app[str(app_n)] = {
                "min_date": min_d,
                "max_date": max_d,
                "span_days": span_days,
            }

    unequal_counts_warning = None
    if len(reviews_per_app) >= 2:
        counts = [r["review_count"] for r in reviews_per_app]
        max_c, min_c = max(counts), max(1, min(counts))
        if (max_c / float(min_c)) >= 2.5:
            unequal_counts_warning = (
                f"Very unequal review counts across apps (min={min(counts)}, max={max_c}); "
                "comparison may be imbalanced despite Bayesian shrinkage."
            )
            warnings.append(unequal_counts_warning)

    non_overlapping_dates_warning = None
    _, _, date_meta = check_date_range_overlap(df, enforce=False)
    if date_meta.get("has_mismatch"):
        non_overlapping_dates_warning = (
            "Apps cover non-overlapping or very different time periods "
            f"(overlap={date_meta.get('overlap_days', 0)} days out of {date_meta.get('union_days', 0)}); "
            "comparison may be unfair—select a common date range."
        )
        warnings.append(non_overlapping_dates_warning)

    if valid_rows < min_full:
        warnings.append(
            f"Small dataset ({valid_rows} valid reviews < {min_full}); rankings are shrunk toward the mean with wide uncertainty intervals."
        )
    if skipped_share_pct > 25.0:
        warnings.append(
            f"High skipped-row rate ({skipped_share_pct}%); many rows were empty, too short, duplicated, or in an unsupported language."
        )
    if uncertain_share_pct > 20.0:
        warnings.append(
            f"High uncertain-review share ({uncertain_share_pct}%); VADER and Transformer models frequently disagreed or had low confidence."
        )
    if disagreement_rate_pct > 20.0:
        warnings.append(
            f"High star-rating vs text disagreement ({disagreement_rate_pct}%); star ratings should not be trusted as sentiment labels."
        )

    severe = (
        valid_rows < 10
        or skipped_share_pct > 35.0
        or uncertain_share_pct > 35.0
        or disagreement_rate_pct > 30.0
    )
    if severe or len(warnings) >= 2:
        quality_status = "poor"
    elif len(warnings) == 1:
        quality_status = "fair"
    else:
        quality_status = "good"

    return {
        "dataset_id": dataset_id,
        "quality_status": quality_status,
        "total_rows": total_rows,
        "valid_rows": valid_rows,
        "skipped_rows": skipped_rows,
        "skipped_share_pct": skipped_share_pct,
        "skipped_breakdown": skipped_breakdown,
        "uncertain_count": uncertain_count,
        "uncertain_share_pct": uncertain_share_pct,
        "language_mix": language_mix,
        "rating_disagreement_count": disagreement_count,
        "rating_disagreement_rate_pct": disagreement_rate_pct,
        "reviews_per_app": reviews_per_app,
        "date_range_per_app": date_range_per_app,
        "aspect_coverage_pct": aspect_coverage_pct,
        "unequal_counts_warning": unequal_counts_warning,
        "non_overlapping_dates_warning": non_overlapping_dates_warning,
        "suggested_common_range": date_meta.get("suggested_common_range"),
        "warnings": warnings,
        "warning": " ".join(warnings) if warnings else None,
    }
