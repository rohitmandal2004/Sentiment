"""
backend/main.py
---------------
FastAPI backend for AppSense.

Exposes 6 core endpoints + /health:
  - POST /analyze          : Analyze any user-entered review (HF + VADER + Aspects)
  - GET  /apps             : Summary stats for every app
  - GET  /apps/{name}      : Feature scores, monthly trend, top reviews, complaint keywords
  - GET  /compare          : Side-by-side comparison of 2+ apps across all 5 features
  - GET  /ranking          : Ranked leaderboard with documented score formula & reasons
  - GET  /model-evaluation : VADER vs Hugging Face metrics, confusion matrices & error examples

All dataset scores are precomputed once and cached in SQLite (`data/appsense.db`).
"""

from __future__ import annotations

from contextlib import asynccontextmanager
import io
import threading
import uuid
from typing import Any

import pandas as pd
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator

from backend.evaluation import evaluate_models
from backend.export_utils import build_csv_export, build_pdf_report
from data.load_data import (
    DATASET_META_JSON,
    DEFAULT_REVIEWS_CSV,
    LABELED_SAMPLE_CSV,
    create_labeled_sample,
    generate_sample_reviews,
    normalize_uploaded_dataframe,
)
from backend.nlp_pipeline import (
    ASPECT_ORDER,
    MIN_REVIEWS_FOR_FULL_CONFIDENCE,
    RANKING_FORMULA_TEXT,
    analyze_single_review,
    compute_app_summaries,
    compute_emotion_breakdown,
    compute_feature_breakdown,
    compute_monthly_trend_with_spikes,
    compute_ranking,
    compute_rating_mismatches,
    extract_complaint_keywords,
    extract_complaint_topics,
    run_or_load_pipeline,
)

STAR_RATING_DISCLAIMER = (
    "Note: Star ratings are only approximate labels of review sentiment. "
    "Some users leave 3 stars with positive text or 4 stars while complaining."
)


class AppState:
    """In-memory holder populated from SQLite cache at startup."""

    reviews_df: pd.DataFrame = pd.DataFrame()
    aspects_df: pd.DataFrame = pd.DataFrame()
    meta: dict[str, Any] = {}
    eval_cache: dict[str, Any] | None = None
    upload_jobs: dict[str, dict[str, Any]] = {}


MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB limit for uploaded CSVs


state = AppState()


def _ensure_loaded() -> None:
    """Lazy-load dataset + SQLite cache if not yet loaded in memory."""
    if len(state.reviews_df) == 0:
        reviews_df, aspects_df, meta = run_or_load_pipeline()
        state.reviews_df = reviews_df
        state.aspects_df = aspects_df
        state.meta = meta


def _get_filtered_frames(exclude_low_quality: bool) -> tuple[pd.DataFrame, pd.DataFrame, int]:
    """
    Optionally filter out 'possibly low-quality' reviews and their aspect rows.
    Returns `(reviews_df, aspects_df, low_quality_count)`.
    """
    _ensure_loaded()
    if "is_low_quality" not in state.reviews_df.columns:
        return state.reviews_df, state.aspects_df, 0

    low_quality_count = int((state.reviews_df["is_low_quality"] == 1).sum())
    if not exclude_low_quality:
        return state.reviews_df, state.aspects_df, low_quality_count

    filtered_reviews = state.reviews_df[state.reviews_df["is_low_quality"] == 0].copy()
    kept_ids = set(filtered_reviews["id"].tolist())
    filtered_aspects = state.aspects_df[state.aspects_df["review_id"].isin(kept_ids)].copy()
    return filtered_reviews, filtered_aspects, low_quality_count


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Warm up the SQLite cache on server startup."""
    _ensure_loaded()
    yield


app = FastAPI(
    title="SpiceMeter API",
    description="Sentiment analysis & aspect-based comparison API for food delivery apps.",
    version="1.0.0",
    lifespan=lifespan,
)

# Allow React dev server (Vite on :5173) and local previews to call the API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Request / Response Schemas
# ---------------------------------------------------------------------------

class AnalyzeRequest(BaseModel):
    review_text: str = Field(
        ...,
        min_length=3,
        max_length=3000,
        description="Customer review text to analyze.",
    )

    @field_validator("review_text")
    @classmethod
    def must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Please enter at least 3 non-whitespace characters.")
        return cleaned


# ---------------------------------------------------------------------------
# Helper Lookups
# ---------------------------------------------------------------------------

def _resolve_app_name(name: str) -> str:
    """Match an app name case-insensitively against loaded apps."""
    _ensure_loaded()
    available = state.reviews_df["app_name"].unique().tolist()
    for app_name in available:
        if app_name.lower() == name.strip().lower():
            return app_name
    raise HTTPException(
        status_code=404,
        detail=f"App '{name}' not found. Available apps: {', '.join(sorted(available))}",
    )


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@app.get("/health")
def health_check() -> dict[str, Any]:
    """Quick health endpoint for startup verification."""
    _ensure_loaded()
    return {
        "status": "ok",
        "total_reviews": int(len(state.reviews_df)),
        "is_sample_data": bool(state.meta.get("is_sample_data", False)),
        "hf_model_name": state.meta.get("hf_model_name", ""),
    }


@app.post("/analyze")
def analyze_review(payload: AnalyzeRequest) -> dict[str, Any]:
    """
    Analyze any custom review text on the fly.
    Returns Hugging Face sentiment, confidence, detected feature sentiments,
    and VADER baseline output side-by-side.
    """
    try:
        return analyze_single_review(payload.review_text)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to analyze review: {exc}") from exc


@app.get("/apps")
def list_apps(exclude_low_quality: bool = Query(default=False)) -> dict[str, Any]:
    """Return summary sentiment & rating stats for every app."""
    reviews_df, _, low_quality_count = _get_filtered_frames(exclude_low_quality)
    apps = compute_app_summaries(reviews_df)
    return {
        "is_sample_data": bool(state.meta.get("is_sample_data", False)),
        "hf_model_name": state.meta.get("hf_model_name", ""),
        "min_reviews_threshold": MIN_REVIEWS_FOR_FULL_CONFIDENCE,
        "star_rating_disclaimer": STAR_RATING_DISCLAIMER,
        "total_reviews": int(len(reviews_df)),
        "low_quality_count": low_quality_count,
        "exclude_low_quality": exclude_low_quality,
        "apps": apps,
    }


@app.get("/apps/{name}")
def app_detail(name: str, exclude_low_quality: bool = Query(default=False)) -> dict[str, Any]:
    """
    Return detailed analytics for a single app:
      - Summary stats (with review count & <50 warning flag)
      - Feature-wise scores across all 5 aspects
      - Monthly sentiment trend
      - Top 5 positive and top 5 negative reviews (original text)
      - Most common complaint keywords
    """
    canonical_name = _resolve_app_name(name)
    reviews_df, aspects_df, low_quality_count = _get_filtered_frames(exclude_low_quality)
    app_reviews = reviews_df[reviews_df["app_name"] == canonical_name].copy()
    if len(app_reviews) == 0:
        raise HTTPException(
            status_code=404,
            detail=f"No reviews remaining for '{canonical_name}' after filtering out possibly low-quality reviews.",
        )

    summary = compute_app_summaries(app_reviews)[0]
    features_dict = compute_feature_breakdown(canonical_name, aspects_df)
    features_list = [features_dict[a] for a in ASPECT_ORDER]

    monthly_trend, spike_summary = compute_monthly_trend_with_spikes(
        reviews_df, canonical_name
    )

    # Top 5 positive & top 5 negative reviews (using original_text for display)
    def _serialize_review(row: pd.Series) -> dict[str, Any]:
        return {
            "id": int(row["id"]),
            "text": row["original_text"],
            "rating": int(row["rating"]),
            "date": row["date"],
            "hf_label": row["hf_label"],
            "hf_confidence": round(float(row["hf_confidence"]), 3),
            "hf_signed_score": round(float(row["hf_signed_score"]), 3),
            "vader_label": row["vader_label"],
            "is_low_quality": bool(row.get("is_low_quality", 0)),
            "quality_flag_reason": str(row.get("quality_flag_reason", "")),
        }

    pos_subset = app_reviews[app_reviews["hf_label"] == "positive"].sort_values(
        by=["hf_signed_score", "hf_confidence"], ascending=False
    )
    neg_subset = app_reviews[app_reviews["hf_label"] == "negative"].sort_values(
        by=["hf_signed_score", "hf_confidence"], ascending=[True, False]
    )

    top_positive = [_serialize_review(r) for _, r in pos_subset.head(5).iterrows()]
    top_negative = [_serialize_review(r) for _, r in neg_subset.head(5).iterrows()]

    complaint_keywords = extract_complaint_keywords(reviews_df, canonical_name, top_n=12)
    complaint_topics = extract_complaint_topics(reviews_df, canonical_name, max_topics=4)
    emotion_breakdown = compute_emotion_breakdown(reviews_df, canonical_name)

    return {
        "is_sample_data": bool(state.meta.get("is_sample_data", False)),
        "star_rating_disclaimer": STAR_RATING_DISCLAIMER,
        "low_quality_count": low_quality_count,
        "exclude_low_quality": exclude_low_quality,
        "summary": summary,
        "features": features_list,
        "emotion_breakdown": emotion_breakdown,
        "monthly_trend": monthly_trend,
        "spike_alerts": spike_summary,
        "top_positive_reviews": top_positive,
        "top_negative_reviews": top_negative,
        "complaint_keywords": complaint_keywords,
        "complaint_topics": complaint_topics,
    }


@app.get("/compare")
def compare_apps(
    a: str | None = Query(default=None, description="First app name"),
    b: str | None = Query(default=None, description="Second app name"),
    c: str | None = Query(default=None, description="Optional third app name"),
    apps: list[str] | None = Query(default=None, description="List of app names to compare"),
    exclude_low_quality: bool = Query(default=False),
) -> dict[str, Any]:
    """
    Side-by-side comparison of 2 or more apps across all 5 features.
    Supports both `?a=Swiggy&b=Zomato` (and optional `&c=Blinkit`) as well as
    `?apps=Swiggy&apps=Zomato`.
    """
    reviews_df, aspects_df, low_quality_count = _get_filtered_frames(exclude_low_quality)
    raw_names: list[str] = []
    if apps:
        raw_names.extend(apps)
    for param in (a, b, c):
        if param:
            raw_names.append(param)

    # Deduplicate while preserving order
    canonical_names: list[str] = []
    for raw in raw_names:
        resolved = _resolve_app_name(raw)
        if resolved not in canonical_names:
            canonical_names.append(resolved)

    if len(canonical_names) < 2:
        raise HTTPException(
            status_code=400,
            detail="Please provide at least 2 distinct apps to compare (e.g. ?a=Swiggy&b=Zomato).",
        )

    summaries_by_app = {
        s["app_name"]: s for s in compute_app_summaries(reviews_df)
    }

    compared_apps: list[dict[str, Any]] = []
    feature_map_by_app: dict[str, dict[str, Any]] = {}
    for app_name in canonical_names:
        if app_name not in summaries_by_app:
            continue
        breakdown = compute_feature_breakdown(app_name, aspects_df)
        feature_map_by_app[app_name] = breakdown
        compared_apps.append(
            {
                **summaries_by_app[app_name],
                "features": breakdown,
            }
        )

    # Chart-friendly format for Recharts RadarChart (normalized 0..100 or signed -100..+100)
    # We include both raw signed scores (-100..+100) and shifted 0..100 radar values (`radar_value = (score + 100) / 2`)
    radar_data: list[dict[str, Any]] = []
    for aspect in ASPECT_ORDER:
        row: dict[str, Any] = {"feature": aspect.title()}
        for app_obj in compared_apps:
            app_name = app_obj["app_name"]
            score_100 = feature_map_by_app[app_name][aspect]["score_100"]
            row[app_name] = round((score_100 + 100.0) / 2.0, 1)  # 0..100 scale for clean radar polygons
            row[f"{app_name}_raw"] = score_100
            row[f"{app_name}_mentions"] = feature_map_by_app[app_name][aspect]["mentions"]
        radar_data.append(row)

    return {
        "is_sample_data": bool(state.meta.get("is_sample_data", False)),
        "star_rating_disclaimer": STAR_RATING_DISCLAIMER,
        "low_quality_count": low_quality_count,
        "exclude_low_quality": exclude_low_quality,
        "apps": compared_apps,
        "feature_order": ASPECT_ORDER,
        "radar_data": radar_data,
    }


@app.get("/ranking")
def get_ranking(exclude_low_quality: bool = Query(default=False)) -> dict[str, Any]:
    """
    Return the ranked leaderboard with final scores, component breakdowns,
    documented formula, and plain-English reason for every rank.
    When `exclude_low_quality=True`, also includes `rank_change` and `score_change`
    relative to the unfiltered baseline so the user sees how filtering impacts ranks.
    """
    reviews_df, aspects_df, low_quality_count = _get_filtered_frames(exclude_low_quality)
    ranked = compute_ranking(reviews_df, aspects_df)

    # Compute baseline (unfiltered) comparison so user sees rank & score shift
    baseline_ranked = compute_ranking(state.reviews_df, state.aspects_df)
    baseline_by_app = {r["app_name"]: r for r in baseline_ranked}
    for entry in ranked:
        base = baseline_by_app.get(entry["app_name"])
        if base:
            entry["baseline_rank"] = base["rank"]
            entry["baseline_score"] = base["final_score"]
            entry["rank_change"] = base["rank"] - entry["rank"]  # +1 means moved up 1 spot
            entry["score_change"] = round(entry["final_score"] - base["final_score"], 2)
        else:
            entry["baseline_rank"] = entry["rank"]
            entry["baseline_score"] = entry["final_score"]
            entry["rank_change"] = 0
            entry["score_change"] = 0.0

    return {
        "is_sample_data": bool(state.meta.get("is_sample_data", False)),
        "star_rating_disclaimer": STAR_RATING_DISCLAIMER,
        "low_quality_count": low_quality_count,
        "exclude_low_quality": exclude_low_quality,
        "formula": RANKING_FORMULA_TEXT,
        "formula_details": {
            "net_sentiment_weight": 0.6,
            "feature_score_weight": 0.4,
            "confidence_threshold_reviews": MIN_REVIEWS_FOR_FULL_CONFIDENCE,
            "explanation": (
                "Each app starts with 60% Net Sentiment (%Positive - %Negative) plus "
                "40% Average Feature Score across the 5 aspects (scaled -100 to +100). "
                "If an app has fewer than 50 reviews, its score is multiplied by "
                "(ReviewCount / 50) as a confidence penalty."
            ),
        },
        "top_app": ranked[0]["app_name"] if ranked else None,
        "top_reason": ranked[0]["reason"] if ranked else "",
        "rankings": ranked,
    }


@app.get("/model-evaluation")
def get_model_evaluation(refresh: bool = False) -> dict[str, Any]:
    """
    Return VADER vs Hugging Face accuracy, precision, recall, F1, confusion
    matrices, and tagged failure examples (sarcasm, negation, mixed opinion).
    """
    _ensure_loaded()
    if state.eval_cache is None or refresh:
        try:
            state.eval_cache = evaluate_models()
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Evaluation failed: {exc}") from exc

    return {
        "is_sample_data": bool(state.meta.get("is_sample_data", False)),
        "hf_model_name": state.meta.get("hf_model_name", ""),
        **state.eval_cache,
    }


@app.get("/mismatches")
def get_rating_mismatches(limit: int = Query(default=50, ge=1, le=200)) -> dict[str, Any]:
    """
    Return reviews where star ratings strongly disagree with predicted sentiment
    (5/4 stars with negative text or 1/2 stars with positive text) + reliability stats.
    """
    _ensure_loaded()
    return compute_rating_mismatches(state.reviews_df, limit=limit)


# ---------------------------------------------------------------------------
# Feature 1: CSV Upload (Preview + Background Processing + Progress Polling)
# ---------------------------------------------------------------------------

def _validate_and_parse_csv(raw_bytes: bytes, filename: str) -> pd.DataFrame:
    """Validate uploaded CSV extension, size, encoding, and required columns."""
    if not filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are supported.")
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty.")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"CSV exceeds maximum allowed size of {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
        )

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw_bytes.decode("latin-1")

    try:
        raw_df = pd.read_csv(io.StringIO(text))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not parse CSV: {exc}") from exc

    if len(raw_df) == 0:
        raise HTTPException(status_code=400, detail="CSV contains headers but zero rows.")

    try:
        return normalize_uploaded_dataframe(raw_df)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/upload-csv/preview")
async def preview_csv(file: UploadFile = File(...)) -> dict[str, Any]:
    """Validate an uploaded CSV and return the first 10 normalized rows for preview."""
    raw_bytes = await file.read()
    norm_df = _validate_and_parse_csv(raw_bytes, file.filename or "upload.csv")

    preview_df = norm_df.head(10).fillna("")
    return {
        "filename": file.filename,
        "file_size_kb": round(len(raw_bytes) / 1024, 1),
        "total_rows": int(len(norm_df)),
        "apps_detected": sorted(norm_df["app_name"].dropna().astype(str).unique().tolist()),
        "columns": list(norm_df.columns),
        "preview_rows": preview_df.to_dict(orient="records"),
    }


def _run_upload_job(job_id: str, norm_df: pd.DataFrame) -> None:
    """Background worker that saves the uploaded CSV and runs the full NLP pipeline."""
    try:
        def on_progress(pct: int, msg: str) -> None:
            state.upload_jobs[job_id]["progress"] = pct
            state.upload_jobs[job_id]["message"] = msg

        on_progress(5, "Saving uploaded dataset...")
        if DATASET_META_JSON.exists():
            DATASET_META_JSON.unlink()
        if LABELED_SAMPLE_CSV.exists():
            LABELED_SAMPLE_CSV.unlink()

        norm_df.to_csv(DEFAULT_REVIEWS_CSV, index=False, encoding="utf-8")

        reviews_df, aspects_df, meta = run_or_load_pipeline(
            csv_path=DEFAULT_REVIEWS_CSV,
            force_recompute=True,
            progress_callback=on_progress,
        )
        create_labeled_sample(reviews_df)
        state.reviews_df = reviews_df
        state.aspects_df = aspects_df
        state.meta = meta
        state.eval_cache = None

        state.upload_jobs[job_id].update(
            {
                "status": "completed",
                "progress": 100,
                "message": "Dataset analyzed and loaded into the dashboard!",
                "cleaned_count": int(len(reviews_df)),
                "apps_count": int(reviews_df["app_name"].nunique()),
                "is_sample_data": bool(meta.get("is_sample_data", False)),
            }
        )
    except Exception as exc:
        state.upload_jobs[job_id].update(
            {
                "status": "failed",
                "message": f"Processing failed: {exc}",
                "error": str(exc),
            }
        )


@app.post("/upload-csv")
async def upload_csv(file: UploadFile = File(...)) -> dict[str, Any]:
    """Accept a validated CSV and start the full NLP pipeline in a background thread."""
    raw_bytes = await file.read()
    norm_df = _validate_and_parse_csv(raw_bytes, file.filename or "upload.csv")

    job_id = str(uuid.uuid4())[:8]
    state.upload_jobs[job_id] = {
        "job_id": job_id,
        "filename": file.filename,
        "status": "processing",
        "progress": 5,
        "message": "Queued for NLP analysis...",
        "total_rows": int(len(norm_df)),
    }

    worker = threading.Thread(target=_run_upload_job, args=(job_id, norm_df), daemon=True)
    worker.start()

    return state.upload_jobs[job_id]


@app.get("/upload-status/{job_id}")
def upload_status(job_id: str) -> dict[str, Any]:
    """Poll background progress (0-100%) for an uploaded CSV job."""
    job = state.upload_jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Upload job '{job_id}' not found.")
    return job


@app.post("/reset-sample-data")
def reset_to_sample_data() -> dict[str, Any]:
    """Restore the built-in 750-review sample dataset and reload SQLite cache."""
    if LABELED_SAMPLE_CSV.exists():
        LABELED_SAMPLE_CSV.unlink()
    generate_sample_reviews(output_path=DEFAULT_REVIEWS_CSV)
    reviews_df, aspects_df, meta = run_or_load_pipeline(
        csv_path=DEFAULT_REVIEWS_CSV, force_recompute=True
    )
    state.reviews_df = reviews_df
    state.aspects_df = aspects_df
    state.meta = meta
    state.eval_cache = None
    return {
        "status": "restored",
        "total_reviews": int(len(reviews_df)),
        "is_sample_data": True,
    }


# ---------------------------------------------------------------------------
# Feature 8: CSV and PDF Report Export
# ---------------------------------------------------------------------------

@app.get("/export/csv")
def export_csv(exclude_low_quality: bool = Query(default=False)) -> Response:
    """Download the analyzed review dataset (respecting quality filter) as CSV."""
    reviews_df, _, _ = _get_filtered_frames(exclude_low_quality)
    csv_bytes = build_csv_export(reviews_df)
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="spicemeter_analysis.csv"'},
    )


@app.get("/export/pdf")
def export_pdf(exclude_low_quality: bool = Query(default=False)) -> Response:
    """Download a formatted PDF report with summary, ranking, charts, and limitations."""
    reviews_df, aspects_df, _ = _get_filtered_frames(exclude_low_quality)
    pdf_bytes = build_pdf_report(
        reviews_df=reviews_df,
        aspects_df=aspects_df,
        is_sample_data=bool(state.meta.get("is_sample_data", False)),
        exclude_low_quality=exclude_low_quality,
        hf_model_name=str(state.meta.get("hf_model_name", "")),
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="spicemeter_report.pdf"'},
    )
