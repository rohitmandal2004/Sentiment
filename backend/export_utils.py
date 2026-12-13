"""
backend/export_utils.py
-----------------------
Generates downloadable CSV and PDF reports for the current AppSense analysis
(respecting the `exclude_low_quality` filter if enabled).
"""

from __future__ import annotations

import io
from typing import Any

import matplotlib
matplotlib.use("Agg")  # Headless rendering for server-side chart images
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from fpdf import FPDF
from fpdf.enums import XPos, YPos

from backend.nlp_pipeline import (
    ASPECT_ORDER,
    RANKING_FORMULA_TEXT,
    compute_feature_breakdown,
    compute_ranking,
)


def _latin1_safe(text: str) -> str:
    """Replace unsupported Unicode symbols so core FPDF fonts render cleanly."""
    cleaned = (
        str(text)
        .replace("—", "-")
        .replace("–", "-")
        .replace("×", "x")
        .replace("★", "*")
        .replace("’", "'")
        .replace("“", '"')
        .replace("”", '"')
    )
    return cleaned.encode("latin-1", "replace").decode("latin-1")


def build_csv_export(reviews_df: pd.DataFrame) -> bytes:
    """Export analyzed reviews with sentiment, emotion, language, and quality flags."""
    export_cols = [
        "app_name",
        "date",
        "rating",
        "hf_label",
        "hf_confidence",
        "hf_signed_score",
        "vader_label",
        "vader_compound",
        "emotion_label",
        "language",
        "is_low_quality",
        "quality_flag_reason",
        "original_text",
    ]
    available = [c for c in export_cols if c in reviews_df.columns]
    csv_str = reviews_df[available].to_csv(index=False)
    return csv_str.encode("utf-8-sig")


def _render_sentiment_chart(ranking: list[dict[str, Any]]) -> io.BytesIO:
    """Render stacked horizontal bar chart of % positive/neutral/negative per app."""
    apps = [r["app_name"] for r in ranking]
    pos = np.array([r["positive_pct"] for r in ranking])
    neu = np.array([r["neutral_pct"] for r in ranking])
    neg = np.array([r["negative_pct"] for r in ranking])

    fig, ax = plt.subplots(figsize=(7.5, 3.2), dpi=150)
    y = np.arange(len(apps))
    ax.barh(y, pos, color="#10b981", label="Positive %")
    ax.barh(y, neu, left=pos, color="#f59e0b", label="Neutral %")
    ax.barh(y, neg, left=pos + neu, color="#f43f5e", label="Negative %")
    ax.set_yticks(y)
    ax.set_yticklabels(apps)
    ax.invert_yaxis()
    ax.set_xlim(0, 100)
    ax.set_xlabel("Percentage of Reviews (%)")
    ax.set_title("Overall Sentiment Breakdown by App")
    ax.legend(loc="lower right", fontsize=8)
    plt.tight_layout()

    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    buf.seek(0)
    return buf


def _render_feature_chart(
    ranking: list[dict[str, Any]],
    aspects_df: pd.DataFrame,
) -> io.BytesIO:
    """Render grouped bar chart of aspect sentiment scores (-100..+100) across apps."""
    apps = [r["app_name"] for r in ranking]
    matrix = []
    for app_name in apps:
        fb = compute_feature_breakdown(app_name, aspects_df)
        matrix.append(
            [
                float(fb[a]["score_100"]) if isinstance(fb[a]["score_100"], (int, float)) else 0.0
                for a in ASPECT_ORDER
            ]
        )

    fig, ax = plt.subplots(figsize=(7.5, 3.4), dpi=150)
    x = np.arange(len(ASPECT_ORDER))
    width = min(0.15, 0.75 / max(1, len(apps)))
    for i, app_name in enumerate(apps):
        offset = (i - (len(apps) - 1) / 2) * width
        ax.bar(x + offset, matrix[i], width=width, label=app_name)

    ax.axhline(0, color="#475569", linewidth=0.8)
    ax.set_xticks(x)
    ax.set_xticklabels([a.title() for a in ASPECT_ORDER], fontsize=8)
    ax.set_ylabel("Aspect Score (-100 to +100)")
    ax.set_title("Feature-Wise Sentiment Comparison")
    ax.legend(fontsize=7, ncol=min(5, len(apps)))
    plt.tight_layout()

    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    buf.seek(0)
    return buf


def build_pdf_report(
    reviews_df: pd.DataFrame,
    aspects_df: pd.DataFrame,
    is_sample_data: bool,
    exclude_low_quality: bool,
    hf_model_name: str,
) -> bytes:
    """
    Build a structured PDF report containing:
      1. Executive Summary
      2. Ranking Leaderboard & Formula
      3. Sentiment & Feature Comparison Charts
      4. Limitations & Responsible Interpretation
    """
    ranking = compute_ranking(reviews_df, aspects_df)

    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    # Header
    pdf.set_font("Helvetica", "B", 18)
    pdf.cell(0, 10, "SpiceMeter Sentiment & Feature Comparison Report", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.set_font("Helvetica", "", 10)
    dataset_label = "SAMPLE DATA (auto-generated)" if is_sample_data else "Uploaded / Custom CSV Dataset"
    filter_label = "Excluding 'possibly low-quality' reviews" if exclude_low_quality else "All cleaned reviews included"
    pdf.cell(0, 6, _latin1_safe(f"Dataset: {dataset_label} | Total Reviews: {len(reviews_df)}"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.cell(0, 6, _latin1_safe(f"Filter Mode: {filter_label} | Sentiment Model: {hf_model_name}"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.ln(3)

    # 1. Summary & Ranking
    pdf.set_font("Helvetica", "B", 13)
    pdf.cell(0, 8, "1. Summary & App Ranking Leaderboard", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font("Helvetica", "", 9.5)
    if ranking:
        top = ranking[0]
        pdf.multi_cell(
            0,
            5,
            _latin1_safe(
                f"Top App: {top['app_name']} (Final Score: {top['final_score']}, "
                f"{top['total_reviews']} reviews). {top['reason']}"
            ),
        )
    pdf.ln(2)
    pdf.set_font("Helvetica", "I", 8.5)
    pdf.multi_cell(0, 5, _latin1_safe(f"Formula: {RANKING_FORMULA_TEXT}"))
    pdf.ln(2)

    # Ranking Table
    pdf.set_font("Helvetica", "B", 9)
    col_widths = [14, 30, 22, 22, 22, 25, 55]
    headers = ["Rank", "App", "Reviews", "Pos %", "Neg %", "Final Score", "Top / Weak Note"]
    for w, h in zip(col_widths, headers):
        pdf.cell(w, 7, h, border=1)
    pdf.ln()

    pdf.set_font("Helvetica", "", 8.5)
    for r in ranking:
        warn = " (<50!)" if r["low_sample_warning"] else ""
        note = r["reason"].split(". ")[0][:34]
        row_vals = [
            f"#{r['rank']}",
            _latin1_safe(r["app_name"]),
            f"{r['total_reviews']}{warn}",
            f"{r['positive_pct']}%",
            f"{r['negative_pct']}%",
            f"{r['final_score']}",
            _latin1_safe(note),
        ]
        for w, val in zip(col_widths, row_vals):
            pdf.cell(w, 6.5, val, border=1)
        pdf.ln()

    # 2. Charts
    if ranking:
        pdf.ln(5)
        pdf.set_font("Helvetica", "B", 13)
        pdf.cell(0, 8, "2. Visual Sentiment & Feature Breakdown", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        sent_img = _render_sentiment_chart(ranking)
        pdf.image(sent_img, w=180)
        pdf.ln(3)
        feat_img = _render_feature_chart(ranking, aspects_df)
        pdf.image(feat_img, w=180)

    # 3. Limitations Section
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 13)
    pdf.cell(0, 8, "3. Limitations & Responsible Interpretation", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font("Helvetica", "", 10)
    limitations = [
        "1. Reviews can be biased or fake (promotional campaigns, competitor spam, or incentivized ratings).",
        "2. Extremity bias: usually only very happy or very angry customers take time to write reviews.",
        "3. Sarcasm and negation can still fool automated NLP models, especially rule-based baselines.",
        "4. Sentiment reflects what reviewers felt and wrote about - not objective delivery speed or kitchen quality.",
        "5. Star ratings (1-5) are only approximate labels; numeric stars often disagree with written review text.",
        "6. Apps with fewer than 50 reviews receive a proportional confidence penalty in the ranking formula.",
    ]
    for item in limitations:
        pdf.multi_cell(0, 6, _latin1_safe(item))
        pdf.ln(1)

    return bytes(pdf.output())
