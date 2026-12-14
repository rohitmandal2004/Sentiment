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

from collections import defaultdict, deque
from contextlib import asynccontextmanager
import io
import json
import os
from pathlib import Path
import threading
import time
import uuid
from typing import Any

import pandas as pd
from fastapi import APIRouter, BackgroundTasks, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from backend.aggregation.stats import (
    DateRangeMismatchError,
    check_date_range_overlap,
    load_aggregation_config,
)
from backend.core.config import get_settings
from backend.core.errors import AppAPIError, build_error_payload, register_exception_handlers
from backend.core.logging_utils import configure_logging, request_id_var
from backend.core.security import sanitize_ui_text
from backend.database import get_connection
from backend.evaluation import evaluate_models
from backend.explain.explainer import build_quality_report, explain_review
from backend.export_utils import build_csv_export, build_pdf_report
from backend.insights.food_insights import build_food_delivery_insights, load_app_types
from backend.pipeline.ingestion import (
    create_dataset_record,
    create_job_record,
    get_dataset_record,
    get_job_record,
    run_dataset_analysis_job,
    update_dataset_mapping,
)
from backend.aspects.discovery import (
    apply_aspect_edits,
    discover_and_merge_aspects,
    get_fixed_food_aspects,
    load_dataset_aspect_summary,
    load_dataset_aspects,
    save_dataset_aspects,
    score_dataset_aspects,
)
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
    compute_party_complaint_breakdown,
    compute_ranking,
    compute_rating_mismatches,
    extract_complaint_keywords,
    extract_complaint_topics,
    get_model_status,
    infer_responsible_party,
    resolve_app_type,
    run_or_load_pipeline,
    warm_up_models,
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
    response_cache: dict[tuple[Any, ...], Any] = {}


settings = get_settings()
logger = configure_logging()

MAX_UPLOAD_BYTES = int(settings.upload.max_file_mb) * 1024 * 1024


state = AppState()

_RATE_LIMIT_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_RATE_LIMIT_LOCK = threading.Lock()


def reset_rate_limiter() -> None:
    """Clear in-memory rate limit buckets (helpful in isolated tests)."""
    with _RATE_LIMIT_LOCK:
        _RATE_LIMIT_BUCKETS.clear()


def _dataset_cache_key(prefix: str, *parts: Any) -> tuple[Any, ...]:
    """Build a cache key tied to the current in-memory DataFrames."""
    return (
        prefix,
        id(state.reviews_df),
        len(state.reviews_df),
        id(state.aspects_df),
        len(state.aspects_df),
        *parts,
    )


def _ensure_loaded() -> None:
    """Lazy-load dataset + SQLite cache if not yet loaded in memory."""
    if len(state.reviews_df) == 0:
        reviews_df, aspects_df, meta = run_or_load_pipeline()
        state.reviews_df = reviews_df
        state.aspects_df = aspects_df
        state.meta = meta
        state.response_cache.clear()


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


def _get_available_filter_options(reviews_df: pd.DataFrame) -> dict[str, Any]:
    """
    Inspect the loaded reviews DataFrame for real `city` and `order_type` values.
    Never invents options when the dataset does not contain them.
    """
    cities: list[str] = []
    if len(reviews_df) > 0 and "city" in reviews_df.columns:
        cities = sorted({str(c).strip() for c in reviews_df["city"].dropna().tolist() if str(c).strip()})

    order_types: list[str] = []
    if len(reviews_df) > 0 and "order_type" in reviews_df.columns:
        order_types = sorted({str(o).strip() for o in reviews_df["order_type"].dropna().tolist() if str(o).strip()})

    app_types_present = sorted({resolve_app_type(str(a))[0] for a in reviews_df["app_name"].unique().tolist()}) if len(reviews_df) > 0 else []
    app_types_cfg = load_app_types()

    return {
        "has_city": len(cities) > 0,
        "cities": cities,
        "has_order_type": len(order_types) > 0,
        "order_types": order_types,
        "app_types": [
            {
                "key": k,
                "label": str((app_types_cfg.get(k) or {}).get("label") or k),
            }
            for k in app_types_present
        ],
    }


def _apply_common_filters(
    reviews_df: pd.DataFrame,
    aspects_df: pd.DataFrame,
    city: str | None = None,
    order_type: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    app_type: str | None = None,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Filter reviews & aspects cleanly by city, order_type, date range, and app_type."""
    r_df = reviews_df.copy()
    if city and city.strip().lower() not in {"all", ""}:
        if "city" in r_df.columns:
            r_df = r_df[r_df["city"].fillna("").astype(str).str.strip().str.lower() == city.strip().lower()].copy()
        else:
            r_df = r_df.iloc[0:0].copy()

    if order_type and order_type.strip().lower() not in {"all", ""}:
        if "order_type" in r_df.columns:
            r_df = r_df[r_df["order_type"].fillna("").astype(str).str.strip().str.lower() == order_type.strip().lower()].copy()
        else:
            r_df = r_df.iloc[0:0].copy()

    if app_type and app_type.strip().lower() not in {"all", ""}:
        target_type = app_type.strip().lower()
        r_df = r_df[r_df["app_name"].apply(lambda a: resolve_app_type(str(a))[0] == target_type)].copy()

    if start_date and "date" in r_df.columns:
        r_df = r_df[r_df["date"].astype(str).str.slice(0, 10) >= str(start_date)[:10]].copy()
    if end_date and "date" in r_df.columns:
        r_df = r_df[r_df["date"].astype(str).str.slice(0, 10) <= str(end_date)[:10]].copy()

    if len(r_df) > 0 and len(aspects_df) > 0 and "review_id" in aspects_df.columns and "id" in r_df.columns:
        kept_ids = set(r_df["id"].tolist())
        a_df = aspects_df[aspects_df["review_id"].isin(kept_ids)].copy()
    elif len(r_df) == 0:
        a_df = aspects_df.iloc[0:0].copy()
    else:
        a_df = aspects_df.copy()
    return r_df, a_df


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Warm up the SQLite cache and precompute core dashboard responses without blocking startup."""
    _ensure_loaded()
    try:
        list_apps(exclude_low_quality=False, dataset_id=None, domain=None)
        get_ranking(exclude_low_quality=False, dataset_id=None, domain=None, score_mode="platform")
    except Exception:
        pass
    cfg = get_settings()
    if cfg.api.enable_model_warmup:
        threading.Thread(
            target=warm_up_models,
            args=(cfg.api.warm_up_text,),
            daemon=True,
        ).start()
    yield


app = FastAPI(
    title="SpiceMeter API",
    description="Sentiment analysis & aspect-based comparison API for food delivery apps.",
    version=settings.config_version,
    lifespan=lifespan,
)

register_exception_handlers(app)

_cors_raw = os.getenv("CORS_ORIGINS", "*").strip()
_cors_origins = (
    [
        o.strip() if o.strip() == "*" else o.strip().rstrip("/")
        for o in _cors_raw.split(",")
        if o.strip()
    ]
    if _cors_raw
    else ["*"]
)
_cors_origin_regex = os.getenv("CORS_ORIGIN_REGEX", "").strip() or None

# Allow React dev server (Vite on :5173) and configured production frontend origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_origin_regex=_cors_origin_regex,
    allow_credentials=_cors_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_reliability_middleware(request: Request, call_next):
    """
    Stage 6 middleware providing:
      1. Request ID propagation (`X-Request-ID`) and structured request timing logs
      2. Request body size enforcement (`settings.api.max_request_bytes`)
      3. Sliding-window rate limiting (`settings.api.rate_limit_requests`)
    """
    req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
    token = request_id_var.set(req_id)
    t0 = time.perf_counter()
    cfg = get_settings()

    try:
        # 1. Request size check via Content-Length header
        content_len = request.headers.get("content-length")
        if content_len and content_len.isdigit():
            if int(content_len) > int(cfg.api.max_request_bytes):
                return JSONResponse(
                    status_code=413,
                    content=build_error_payload(
                        code="PAYLOAD_TOO_LARGE",
                        message=f"Request exceeds maximum allowed size of {cfg.api.max_request_bytes} bytes.",
                    ),
                    headers={"X-Request-ID": req_id},
                )

        # 2. Sliding-window rate limit per client host
        limit = int(cfg.api.rate_limit_requests)
        window = int(cfg.api.rate_limit_window_seconds)
        if limit > 0 and window > 0:
            client_ip = request.client.host if request.client else "unknown"
            now = time.monotonic()
            with _RATE_LIMIT_LOCK:
                bucket = _RATE_LIMIT_BUCKETS[client_ip]
                cutoff = now - window
                while bucket and bucket[0] < cutoff:
                    bucket.popleft()
                if len(bucket) >= limit:
                    return JSONResponse(
                        status_code=429,
                        content=build_error_payload(
                            code="RATE_LIMIT_EXCEEDED",
                            message=f"Rate limit exceeded ({limit} requests per {window}s).",
                        ),
                        headers={"Retry-After": str(window), "X-Request-ID": req_id},
                    )
                bucket.append(now)

        response = await call_next(request)
        response.headers["X-Request-ID"] = req_id
        logger.info(
            "HTTP %s %s -> %s",
            request.method,
            request.url.path,
            response.status_code,
            extra={
                "stage": "http_request",
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "duration_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            },
        )
        return response
    finally:
        request_id_var.reset(token)


api_router = APIRouter()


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

@api_router.get("/health")
def health_check() -> JSONResponse:
    """
    Health check verifying SQLite connectivity and transformer model status.
    Reports `status="degraded"` when transformer loading failed and the engine
    is running in VADER-only fallback mode, or `503` if database is unreachable.
    """
    db_ok = False
    db_error = None
    try:
        with get_connection() as conn:
            conn.execute("SELECT 1").fetchone()
        _ensure_loaded()
        db_ok = True
    except Exception as exc:
        db_error = str(exc)

    model_status = get_model_status()
    degraded = bool(model_status.get("degraded_mode", False))

    if not db_ok:
        return JSONResponse(
            status_code=503,
            content={
                "status": "error",
                "database": "error",
                "database_error": db_error,
                "model_health": model_status,
                "api_version": "v1",
            },
        )

    return JSONResponse(
        status_code=200,
        content={
            "status": "degraded" if degraded else "ok",
            "database": "ok",
            "degraded_mode": degraded,
            "warning": model_status.get("warning"),
            "model_health": model_status,
            "total_reviews": int(len(state.reviews_df)),
            "is_sample_data": bool(state.meta.get("is_sample_data", False)),
            "hf_model_name": model_status.get("hf_model_name") or state.meta.get("hf_model_name", ""),
            "api_version": "v1",
            "config_version": settings.config_version,
        },
    )


@api_router.post("/analyze")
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


@api_router.get("/apps")
def list_apps(
    exclude_low_quality: bool = Query(default=False),
    dataset_id: str | None = Query(default=None),
    domain: str | None = Query(default=None),
    city: str | None = Query(default=None),
    order_type: str | None = Query(default=None),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    app_type: str | None = Query(default=None),
) -> dict[str, Any]:
    """Return summary sentiment & rating stats (with Wilson & Bayesian CIs) for every app."""
    base_reviews, base_aspects, low_quality_count = _get_filtered_frames(exclude_low_quality)
    available_filters = _get_available_filter_options(base_reviews)
    reviews_df, _ = _apply_common_filters(
        base_reviews, base_aspects, city=city, order_type=order_type,
        start_date=start_date, end_date=end_date, app_type=app_type,
    )
    cache_key = _dataset_cache_key(
        "apps", bool(exclude_low_quality), dataset_id, domain, city, order_type, start_date, end_date, app_type
    )
    if cache_key in state.response_cache:
        return state.response_cache[cache_key]
    try:
        apps = compute_app_summaries(reviews_df, dataset_id=dataset_id, domain=domain)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    agg_cfg = load_aggregation_config()
    payload = {
        "is_sample_data": bool(state.meta.get("is_sample_data", False)),
        "dataset_id": dataset_id or str(state.meta.get("dataset_id", "default")),
        "domain": domain or str(state.meta.get("domain", "food_delivery")),
        "hf_model_name": state.meta.get("hf_model_name", ""),
        "min_reviews_threshold": int(agg_cfg["min_reviews_for_full_confidence"]),
        "min_reviews_for_feature": int(agg_cfg["min_reviews_for_feature"]),
        "star_rating_disclaimer": STAR_RATING_DISCLAIMER,
        "total_reviews": int(len(reviews_df)),
        "low_quality_count": low_quality_count,
        "exclude_low_quality": exclude_low_quality,
        "available_filters": available_filters,
        "apps": apps,
    }
    state.response_cache[cache_key] = payload
    return payload


@api_router.get("/apps/{name}")
def app_detail(
    name: str,
    exclude_low_quality: bool = Query(default=False),
    city: str | None = Query(default=None),
    order_type: str | None = Query(default=None),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
) -> dict[str, Any]:
    """
    Return detailed analytics for a single app:
      - Summary stats (with review count & <50 warning flag)
      - Feature-wise scores across all 5 aspects
      - Monthly sentiment trend
      - Top 5 positive and top 5 negative reviews (original text)
      - Most common complaint keywords
    """
    canonical_name = _resolve_app_name(name)
    base_reviews, base_aspects, low_quality_count = _get_filtered_frames(exclude_low_quality)
    reviews_df, aspects_df = _apply_common_filters(
        base_reviews, base_aspects, city=city, order_type=order_type,
        start_date=start_date, end_date=end_date,
    )
    cache_key = _dataset_cache_key(
        "app_detail", canonical_name, bool(exclude_low_quality), city, order_type, start_date, end_date
    )
    if cache_key in state.response_cache:
        return state.response_cache[cache_key]
    app_reviews = reviews_df[reviews_df["app_name"] == canonical_name].copy()
    if len(app_reviews) == 0:
        raise HTTPException(
            status_code=404,
            detail=f"No reviews remaining for '{canonical_name}' after filtering out possibly low-quality reviews.",
        )

    all_summaries = {s["app_name"]: s for s in compute_app_summaries(reviews_df)}
    summary = all_summaries[canonical_name]
    features_dict = compute_feature_breakdown(canonical_name, aspects_df)
    features_list = [features_dict[a] for a in ASPECT_ORDER]

    monthly_trend, spike_summary = compute_monthly_trend_with_spikes(
        reviews_df, canonical_name
    )

    # Top 5 positive & top 5 negative reviews (using sanitized original_text for display)
    def _serialize_review(row: pd.Series) -> dict[str, Any]:
        rid = int(row["id"])
        rev_aspects = aspects_df[aspects_df["review_id"] == rid] if len(aspects_df) > 0 else pd.DataFrame()
        matched_aspects = [
            {
                "aspect": str(a["aspect"]),
                "responsible_party": (
                    str(a["responsible_party"])
                    if "responsible_party" in rev_aspects.columns and a.get("responsible_party")
                    else infer_responsible_party(str(a["aspect"]), str(a["sentence_text"]))
                ),
                "sentence": sanitize_ui_text(str(a["sentence_text"])),
                "sentiment": str(a["sentiment_label"]),
                "score": round(float(a["sentiment_score"]), 3),
                "confidence": round(float(a["confidence"]), 3),
            }
            for _, a in rev_aspects.iterrows()
        ]
        hf_conf = round(float(row["hf_confidence"]), 3)
        is_uncertain = bool(row["hf_label"] == "uncertain" or hf_conf < settings.ensemble.uncertain_confidence_threshold)
        model_ver = str(state.meta.get("hf_model_name", settings.models.primary_hf_model))
        return {
            "id": rid,
            "text": sanitize_ui_text(row["original_text"]),
            "rating": int(row["rating"]),
            "date": row["date"],
            "sentiment": row["hf_label"],
            "confidence": hf_conf,
            "uncertain": is_uncertain,
            "model_votes": {
                "vader": {"label": row["vader_label"], "compound": round(float(row.get("vader_compound", 0.0)), 4)},
                "huggingface": {"label": row["hf_label"], "confidence": hf_conf},
            },
            "matched_aspects": matched_aspects,
            "model_version": model_ver,
            "hf_label": row["hf_label"],
            "hf_confidence": hf_conf,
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
    party_complaints = compute_party_complaint_breakdown(canonical_name, aspects_df)
    insights_bundle = build_food_delivery_insights(reviews_df, aspects_df, app_name=canonical_name)
    app_insights = (insights_bundle.get("per_app") or [None])[0]

    payload = {
        "is_sample_data": bool(state.meta.get("is_sample_data", False)),
        "star_rating_disclaimer": STAR_RATING_DISCLAIMER,
        "low_quality_count": low_quality_count,
        "exclude_low_quality": exclude_low_quality,
        "summary": summary,
        "features": features_list,
        "party_complaints": party_complaints,
        "insights": app_insights,
        "emotion_breakdown": emotion_breakdown,
        "monthly_trend": monthly_trend,
        "spike_alerts": spike_summary,
        "top_positive_reviews": top_positive,
        "top_negative_reviews": top_negative,
        "complaint_keywords": complaint_keywords,
        "complaint_topics": complaint_topics,
    }
    state.response_cache[cache_key] = payload
    return payload


@api_router.get("/compare")
def compare_apps(
    a: str | None = Query(default=None, description="First app name"),
    b: str | None = Query(default=None, description="Second app name"),
    c: str | None = Query(default=None, description="Optional third app name"),
    apps: list[str] | None = Query(default=None, description="List of app names to compare"),
    exclude_low_quality: bool = Query(default=False),
    dataset_id: str | None = Query(default=None),
    domain: str | None = Query(default=None),
    city: str | None = Query(default=None),
    order_type: str | None = Query(default=None),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    strict_app_type: bool = Query(default=False, description="Reject mixing restaurant delivery and quick commerce apps"),
) -> dict[str, Any]:
    """
    Side-by-side comparison of 2 or more food delivery apps across the 9 fixed aspects.
    Enforces overlapping date ranges and warns/guards against mixing restaurant
    delivery and quick commerce categories.
    """
    base_reviews, base_aspects, low_quality_count = _get_filtered_frames(exclude_low_quality)
    reviews_df, aspects_df = _apply_common_filters(
        base_reviews, base_aspects, city=city, order_type=order_type,
        start_date=start_date, end_date=end_date,
    )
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

    types_compared = {name: resolve_app_type(name)[0] for name in canonical_names}
    unique_types = sorted(set(types_compared.values()))
    app_type_mismatch = len(unique_types) > 1
    app_type_warning = (
        f"Cross-category selection ({', '.join(unique_types)}): compare apps within the same type "
        "(restaurant_delivery vs quick_commerce) for an apples-to-apples benchmark."
        if app_type_mismatch
        else None
    )
    if strict_app_type and app_type_mismatch:
        raise AppAPIError(
            status_code=400,
            code="APP_TYPE_MISMATCH",
            message=app_type_warning or "Apps must share the same app_type.",
            details={"app_types_compared": types_compared},
        )

    cache_key = _dataset_cache_key(
        "compare",
        tuple(canonical_names),
        bool(exclude_low_quality),
        dataset_id,
        domain,
        city,
        order_type,
        start_date,
        end_date,
        strict_app_type,
    )
    if cache_key in state.response_cache:
        return state.response_cache[cache_key]

    try:
        sub_compare_r = reviews_df[reviews_df["app_name"].isin(canonical_names)].copy()
        check_date_range_overlap(sub_compare_r, start_date=start_date, end_date=end_date, enforce=True)
        summaries_list = compute_app_summaries(
            reviews_df, dataset_id=dataset_id, domain=domain
        )
    except DateRangeMismatchError as exc:
        raise AppAPIError(
            status_code=400,
            code="DATE_RANGE_MISMATCH",
            message=str(exc),
            details={"suggested_common_range": exc.suggested_common_range, "per_app_ranges": exc.per_app_ranges},
        ) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    summaries_by_app = {s["app_name"]: s for s in summaries_list}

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

    # Chart-friendly format for Recharts RadarChart: if a feature has "insufficient data",
    # do NOT invent a numeric guess — set radar value to None and mark status explicitly.
    radar_data: list[dict[str, Any]] = []
    for aspect in ASPECT_ORDER:
        row: dict[str, Any] = {"feature": aspect.title()}
        for app_obj in compared_apps:
            app_name = app_obj["app_name"]
            feat_entry = feature_map_by_app[app_name][aspect]
            score_100 = feat_entry["score_100"]
            if isinstance(score_100, (int, float)):
                row[app_name] = round((float(score_100) + 100.0) / 2.0, 1)
            else:
                row[app_name] = None
            row[f"{app_name}_raw"] = score_100
            row[f"{app_name}_status"] = feat_entry["status"]
            row[f"{app_name}_mentions"] = feat_entry["mentions"]
        radar_data.append(row)

    payload = {
        "is_sample_data": bool(state.meta.get("is_sample_data", False)),
        "dataset_id": dataset_id or str(state.meta.get("dataset_id", "default")),
        "domain": domain or str(state.meta.get("domain", "food_delivery")),
        "app_types_compared": types_compared,
        "app_type_mismatch": app_type_mismatch,
        "app_type_warning": app_type_warning,
        "star_rating_disclaimer": STAR_RATING_DISCLAIMER,
        "low_quality_count": low_quality_count,
        "exclude_low_quality": exclude_low_quality,
        "apps": compared_apps,
        "feature_order": ASPECT_ORDER,
        "radar_data": radar_data,
    }
    state.response_cache[cache_key] = payload
    return payload


@api_router.get("/ranking")
def get_ranking(
    exclude_low_quality: bool = Query(default=False),
    dataset_id: str | None = Query(default=None),
    domain: str | None = Query(default=None),
    score_mode: str = Query(default="platform", description="Rank by 'platform' (default) or 'overall' experience score"),
    app_type: str | None = Query(default=None, description="Optional filter: 'restaurant_delivery' or 'quick_commerce'"),
    city: str | None = Query(default=None),
    order_type: str | None = Query(default=None),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
) -> dict[str, Any]:
    """
    Return the ranked leaderboard sorted by Bayesian shrunk Platform Score (default)
    or Overall Experience Score (`score_mode=overall`), with same-`app_type` groups,
    overlapping date-range checks, Wilson intervals, and overlap significance notes.
    """
    base_reviews, base_aspects, low_quality_count = _get_filtered_frames(exclude_low_quality)
    available_filters = _get_available_filter_options(base_reviews)
    reviews_df, aspects_df = _apply_common_filters(
        base_reviews,
        base_aspects,
        city=city,
        order_type=order_type,
        start_date=start_date,
        end_date=end_date,
        app_type=app_type,
    )
    cache_key = _dataset_cache_key(
        "ranking",
        bool(exclude_low_quality),
        dataset_id,
        domain,
        score_mode.strip().lower(),
        app_type,
        city,
        order_type,
        start_date,
        end_date,
    )
    if cache_key in state.response_cache:
        return state.response_cache[cache_key]
    try:
        ranked = compute_ranking(
            reviews_df,
            aspects_df,
            dataset_id=dataset_id,
            domain=domain,
            score_mode=score_mode,
            start_date=start_date,
            end_date=end_date,
        )
        baseline_ranked = (
            compute_ranking(
                state.reviews_df,
                state.aspects_df,
                dataset_id=dataset_id,
                domain=domain,
                score_mode=score_mode,
                start_date=start_date,
                end_date=end_date,
                enforce_date_overlap=False,
            )
            if exclude_low_quality
            else ranked
        )
    except DateRangeMismatchError as exc:
        raise AppAPIError(
            status_code=400,
            code="DATE_RANGE_MISMATCH",
            message=str(exc),
            details={"suggested_common_range": exc.suggested_common_range, "per_app_ranges": exc.per_app_ranges},
        ) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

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

    agg_cfg = load_aggregation_config()
    pairwise_notes = [
        {
            "higher_app": ranked[i]["app_name"],
            "lower_app": ranked[i + 1]["app_name"],
            "significance": ranked[i]["significance_vs_next"],
            "overlap_ratio": ranked[i]["overlap_ratio_vs_next"],
            "note": ranked[i]["significance_note"],
        }
        for i in range(max(0, len(ranked) - 1))
    ]
    non_significant_pairs = [
        p for p in pairwise_notes if p["significance"] == "not significant"
    ]

    # Build separate rankings per app_type so restaurant delivery vs quick commerce stay separated
    rankings_by_app_type: dict[str, list[dict[str, Any]]] = {}
    for type_key in load_app_types().keys():
        sub_r, sub_a = _apply_common_filters(reviews_df, aspects_df, app_type=type_key)
        rankings_by_app_type[type_key] = (
            compute_ranking(
                sub_r,
                sub_a,
                dataset_id=dataset_id,
                domain=domain,
                score_mode=score_mode,
                start_date=start_date,
                end_date=end_date,
                enforce_date_overlap=False,
            )
            if len(sub_r) > 0
            else []
        )

    payload = {
        "is_sample_data": bool(state.meta.get("is_sample_data", False)),
        "dataset_id": dataset_id or str(state.meta.get("dataset_id", "default")),
        "domain": domain or str(state.meta.get("domain", "food_delivery")),
        "score_mode": score_mode.strip().lower(),
        "app_type": app_type or "all",
        "available_filters": available_filters,
        "rankings_by_app_type": rankings_by_app_type,
        "star_rating_disclaimer": STAR_RATING_DISCLAIMER,
        "low_quality_count": low_quality_count,
        "exclude_low_quality": exclude_low_quality,
        "formula": RANKING_FORMULA_TEXT,
        "formula_details": {
            "net_sentiment_weight": 0.6,
            "feature_score_weight": 0.4,
            "bayesian_prior_strength": float(agg_cfg["bayesian_prior_strength"]),
            "wilson_z": float(agg_cfg["wilson_z"]),
            "min_reviews_for_feature": int(agg_cfg["min_reviews_for_feature"]),
            "significance_overlap_threshold": float(agg_cfg["significance_overlap_threshold"]),
            "confidence_threshold_reviews": int(agg_cfg["min_reviews_for_full_confidence"]),
            "explanation": (
                "Each app combines 60% Bayesian-shrunk Net Sentiment and 40% Bayesian-shrunk "
                "Feature Score (using only aspects meeting the minimum mention threshold). "
                "Small-sample apps are shrunk toward the dataset mean and carry wider confidence bounds; "
                "positive rate uses Wilson score intervals, and overlapping adjacent intervals are "
                "flagged as 'not significant'."
            ),
        },
        "pairwise_significance": pairwise_notes,
        "has_non_significant_differences": len(non_significant_pairs) > 0,
        "top_app": ranked[0]["app_name"] if ranked else None,
        "top_reason": ranked[0]["reason"] if ranked else "",
        "rankings": ranked,
    }
    state.response_cache[cache_key] = payload
    return payload


@api_router.get("/insights")
def get_food_delivery_insights(
    exclude_low_quality: bool = Query(default=False),
    app_name: str | None = Query(default=None),
    app_type: str | None = Query(default=None),
    city: str | None = Query(default=None),
    order_type: str | None = Query(default=None),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
) -> dict[str, Any]:
    """
    Step 5 Food Delivery Insights:
      - Per-app platform strength & weakness (from real aspect scores)
      - Dominant complaint party (`platform`, `delivery_partner`, `restaurant`)
      - Peak complaint themes with trend direction
      - Sentiment spikes with dates & top driving aspect
      - Observational calendar/festival effects clearly labeled `possible`
      - Same-`app_type` rankings (`restaurant_delivery` vs `quick_commerce`)
    """
    base_reviews, base_aspects, low_quality_count = _get_filtered_frames(exclude_low_quality)
    available_filters = _get_available_filter_options(base_reviews)
    reviews_df, aspects_df = _apply_common_filters(
        base_reviews,
        base_aspects,
        city=city,
        order_type=order_type,
        start_date=start_date,
        end_date=end_date,
        app_type=app_type,
    )
    if app_name and app_name.strip():
        target = app_name.strip().lower()
        reviews_df = reviews_df[reviews_df["app_name"].str.lower() == target].copy()
        aspects_df = aspects_df[aspects_df["app_name"].str.lower() == target].copy()

    cache_key = _dataset_cache_key(
        "insights",
        bool(exclude_low_quality),
        app_name,
        app_type,
        city,
        order_type,
        start_date,
        end_date,
    )
    if cache_key in state.response_cache:
        return state.response_cache[cache_key]

    insights = build_food_delivery_insights(reviews_df, aspects_df)
    payload = {
        "is_sample_data": bool(state.meta.get("is_sample_data", False)),
        "low_quality_count": low_quality_count,
        "exclude_low_quality": exclude_low_quality,
        "available_filters": available_filters,
        **insights,
    }
    state.response_cache[cache_key] = payload
    return payload


@api_router.get("/model-evaluation")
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

    latest_report_path = Path(settings.evaluation.results_dir) / "latest.json"
    latest_eval_report = None
    if latest_report_path.exists():
        try:
            latest_eval_report = json.loads(latest_report_path.read_text(encoding="utf-8"))
        except Exception:
            latest_eval_report = None

    return {
        "is_sample_data": bool(state.meta.get("is_sample_data", False)),
        "hf_model_name": state.meta.get("hf_model_name", ""),
        **state.eval_cache,
        "latest_evaluation_json": latest_eval_report,
    }


@api_router.get("/mismatches")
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


@api_router.post("/upload-csv/preview")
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
        state.response_cache.clear()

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


@api_router.post("/upload-csv")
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


@api_router.get("/upload-status/{job_id}")
def upload_status(job_id: str) -> dict[str, Any]:
    """Poll background progress (0-100%) for an uploaded CSV job."""
    job = state.upload_jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Upload job '{job_id}' not found.")
    return job


@api_router.post("/reset-sample-data")
def reset_to_sample_data() -> dict[str, Any]:
    """Restore the built-in 750-review sample dataset and reload SQLite cache."""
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

@api_router.get("/export/csv")
def export_csv(exclude_low_quality: bool = Query(default=False)) -> Response:
    """Download the analyzed review dataset (respecting quality filter) as CSV."""
    reviews_df, _, _ = _get_filtered_frames(exclude_low_quality)
    csv_bytes = build_csv_export(reviews_df)
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="spicemeter_analysis.csv"'},
    )


@api_router.get("/export/pdf")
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


# ---------------------------------------------------------------------------
# Stage 3: Dynamic Aspect Discovery & Incremental Updates
# ---------------------------------------------------------------------------

class AspectMergeItem(BaseModel):
    sources: list[str] = Field(min_length=1)
    target: str = Field(min_length=1, max_length=60)


class AspectUpdateRequest(BaseModel):
    renames: dict[str, str] = Field(default_factory=dict)
    merges: list[AspectMergeItem] = Field(default_factory=list)
    deletes: list[str] = Field(default_factory=list)


def _resolve_dataset_reviews(dataset_id: str) -> pd.DataFrame:
    _ensure_loaded()
    if dataset_id in {"default", "active"}:
        if state.reviews_df is None or len(state.reviews_df) == 0:
            raise HTTPException(status_code=404, detail="Active dataset is empty.")
        return state.reviews_df
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT review_index AS id, app_name, original_text, cleaned_text, rating, date,
                   sentiment_label AS hf_label, confidence AS hf_confidence, signed_score AS hf_signed_score
            FROM dataset_reviews
            WHERE dataset_id = ?
            ORDER BY review_index ASC
            """,
            (dataset_id,),
        ).fetchall()
    if rows:
        return pd.DataFrame([dict(r) for r in rows])
    raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")


@api_router.get("/datasets/{dataset_id}/aspects")
def get_dataset_aspects_endpoint(
    dataset_id: str,
    domain: str = Query(default="food_delivery"),
) -> dict[str, Any]:
    """
    Return the fixed 9 food-delivery aspects from `config/food_delivery.json`
    with example clauses, member keywords/phrases, and mention counts.
    """
    if domain.strip().lower() != "food_delivery":
        raise HTTPException(
            status_code=400,
            detail="SpiceMeter analyzes Indian food delivery apps only (domain must be 'food_delivery').",
        )
    reviews_df = _resolve_dataset_reviews(dataset_id)
    existing = load_dataset_aspects(dataset_id)
    if not existing:
        text_col = "cleaned_text" if "cleaned_text" in reviews_df.columns else "original_text"
        fixed_aspects = get_fixed_food_aspects(reviews_df[text_col].astype(str).tolist())
        save_dataset_aspects(dataset_id, fixed_aspects)
        score_dataset_aspects(dataset_id, reviews_df, fixed_aspects)

    return {
        "dataset_id": dataset_id,
        "domain": "food_delivery",
        "aspects": load_dataset_aspect_summary(dataset_id),
    }


@api_router.post("/datasets/{dataset_id}/aspects/suggest")
def suggest_dataset_aspects_endpoint(dataset_id: str) -> dict[str, Any]:
    """
    Optional auto-discovery endpoint ("Suggest new aspects"): finds candidate
    food-delivery aspect clusters in reviews that are not yet in the fixed 9 aspects.
    """
    reviews_df = _resolve_dataset_reviews(dataset_id)
    text_col = "cleaned_text" if "cleaned_text" in reviews_df.columns else "original_text"
    merged = discover_and_merge_aspects(
        reviews_df[text_col].astype(str).tolist(),
        domain="food_delivery",
    )
    suggestions = [a for a in merged if a.get("source") == "discovered"]
    return {
        "dataset_id": dataset_id,
        "domain": "food_delivery",
        "suggestions": suggestions,
    }


@api_router.put("/datasets/{dataset_id}/aspects")
def update_dataset_aspects_endpoint(
    dataset_id: str,
    payload: AspectUpdateRequest,
    domain: str = Query(default="food_delivery"),
) -> dict[str, Any]:
    """
    Rename, merge, or delete aspects for a dataset and rerun sentiment analysis
    ONLY for the affected aspects.
    """
    if domain.strip().lower() != "food_delivery":
        raise HTTPException(
            status_code=400,
            detail="SpiceMeter analyzes Indian food delivery apps only (domain must be 'food_delivery').",
        )
    reviews_df = _resolve_dataset_reviews(dataset_id)
    if not load_dataset_aspects(dataset_id):
        text_col = "cleaned_text" if "cleaned_text" in reviews_df.columns else "original_text"
        fixed_aspects = get_fixed_food_aspects(reviews_df[text_col].astype(str).tolist())
        save_dataset_aspects(dataset_id, fixed_aspects)
        score_dataset_aspects(dataset_id, reviews_df, fixed_aspects)

    try:
        res = apply_aspect_edits(
            dataset_id=dataset_id,
            reviews_df=reviews_df,
            renames=payload.renames,
            merges=[m.model_dump() for m in payload.merges],
            deletes=payload.deletes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {
        "dataset_id": dataset_id,
        "deleted": res["deleted"],
        "affected_rerun": res["affected_rerun"],
        "clauses_rescored": res["clauses_rescored"],
        "aspects": load_dataset_aspect_summary(dataset_id),
    }


# ---------------------------------------------------------------------------
# Stage 5: Dataset Upload Flow, Validation Report, and Resumable Jobs
# ---------------------------------------------------------------------------


class ColumnMappingRequest(BaseModel):
    app_name: str = Field(min_length=1)
    review_text: str = Field(min_length=1)
    rating: str | None = None
    date: str | None = None
    city: str | None = None
    order_type: str | None = None


@api_router.post("/datasets")
async def create_dataset_endpoint(
    file: UploadFile = File(...),
    name: str | None = Form(default=None),
    domain: str | None = Form(default="food_delivery"),
) -> dict[str, Any]:
    """
    Upload a food-delivery review CSV (e.g., Zomato, Swiggy, Blinkit, Zepto)
    and create a tracked Dataset record.
    """
    raw_bytes = await file.read()
    filename = file.filename or "upload.csv"
    try:
        record, _, reused = create_dataset_record(
            raw_bytes=raw_bytes,
            filename=filename,
            name=name,
            domain=domain,
        )
    except OverflowError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    record_out = {k: v for k, v in record.items() if k != "raw_csv_path"}
    record_out["reused_existing"] = reused
    return record_out


@api_router.get("/datasets/{dataset_id}")
def get_dataset_endpoint(dataset_id: str) -> dict[str, Any]:
    """Return Dataset metadata, row counts, skipped-rows summary, and version info."""
    rec = get_dataset_record(dataset_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")
    return {k: v for k, v in rec.items() if k != "raw_csv_path"}


@api_router.get("/datasets/{dataset_id}/preview")
def preview_dataset_endpoint(
    dataset_id: str,
    limit: int = Query(default=10, ge=1, le=50),
) -> dict[str, Any]:
    """Return the first rows, detected CSV columns, encoding, and auto-detected column mapping."""
    rec = get_dataset_record(dataset_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")

    raw_df = pd.read_csv(rec["raw_csv_path"], encoding=rec["encoding"])
    raw_df.columns = [str(c).strip() for c in raw_df.columns]
    raw_preview = raw_df.head(limit).fillna("").to_dict(orient="records")
    preview_rows = [
        {k: sanitize_ui_text(v) if isinstance(v, str) else v for k, v in r.items()}
        for r in raw_preview
    ]
    return {
        "dataset_id": dataset_id,
        "name": rec["name"],
        "domain": rec["domain"],
        "encoding": rec["encoding"],
        "total_rows": int(len(raw_df)),
        "detected_columns": rec["detected_columns"],
        "auto_mapping": rec["column_mapping"],
        "preview_rows": preview_rows,
    }


@api_router.post("/datasets/{dataset_id}/mapping")
def confirm_dataset_mapping_endpoint(
    dataset_id: str,
    payload: ColumnMappingRequest,
) -> dict[str, Any]:
    """
    Confirm or customize CSV column mapping, validate every row safely,
    and return row counts + a skipped-rows report (empty, too short,
    wrong language, duplicate).
    """
    try:
        updated = update_dataset_mapping(
            dataset_id=dataset_id,
            mapping=payload.model_dump(),
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {k: v for k, v in updated.items() if k != "raw_csv_path"}


@api_router.post("/datasets/{dataset_id}/analyze")
def start_dataset_analysis_endpoint(
    dataset_id: str,
    background_tasks: BackgroundTasks,
) -> dict[str, Any]:
    """
    Start (or resume) background NLP analysis for a dataset via FastAPI BackgroundTasks.
    Reuses any already-cached review predictions so re-running or resuming skips
    completed items cleanly.
    """
    rec = get_dataset_record(dataset_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")

    mapping = rec.get("column_mapping") or {}
    if not mapping.get("app_name") or not mapping.get("review_text"):
        raise HTTPException(
            status_code=400,
            detail="Column mapping is incomplete. Call POST /datasets/{id}/mapping first.",
        )

    job = create_job_record(dataset_id=dataset_id)
    background_tasks.add_task(run_dataset_analysis_job, job["id"], dataset_id)
    return {
        "job_id": job["id"],
        "dataset_id": dataset_id,
        "status": job["status"],
        "progress": job["progress"],
    }


@api_router.get("/datasets/{dataset_id}/ranking")
def get_dataset_ranking_endpoint(
    dataset_id: str,
    score_mode: str = Query(default="platform", description="Rank by 'platform' (default) or 'overall' experience score"),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
) -> dict[str, Any]:
    """
    Compute Stage 4 fair ranking strictly scoped to one uploaded dataset (`dataset_id`).
    Never mixes reviews from different datasets or domains.
    """
    rec = get_dataset_record(dataset_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")
    if rec["status"] != "completed":
        raise HTTPException(
            status_code=400,
            detail=f"Dataset '{dataset_id}' analysis is not completed yet (status={rec['status']}).",
        )

    with get_connection() as conn:
        rev_rows = conn.execute(
            """
            SELECT review_index AS id, app_name, original_text, cleaned_text,
                   rating, date, sentiment_label AS hf_label,
                   confidence AS hf_confidence, signed_score AS hf_signed_score
            FROM dataset_reviews
            WHERE dataset_id = ?
            ORDER BY review_index ASC
            """,
            (dataset_id,),
        ).fetchall()
        asp_rows = conn.execute(
            """
            SELECT review_id, app_name, aspect, sentence_text,
                   sentiment_label, sentiment_score, confidence, responsible_party
            FROM dataset_aspect_sentiments
            WHERE dataset_id = ?
            """,
            (dataset_id,),
        ).fetchall()

    reviews_df = pd.DataFrame([dict(r) for r in rev_rows])
    if len(reviews_df) == 0:
        raise HTTPException(status_code=404, detail=f"No analyzed reviews stored for '{dataset_id}'.")

    reviews_df["dataset_id"] = dataset_id
    reviews_df["domain"] = rec["domain"]
    aspects_df = (
        pd.DataFrame([dict(a) for a in asp_rows])
        if asp_rows
        else pd.DataFrame(columns=["review_id", "app_name", "aspect", "sentiment_label", "sentiment_score", "responsible_party"])
    )

    reviews_df, aspects_df = _apply_common_filters(
        reviews_df,
        aspects_df,
        start_date=start_date,
        end_date=end_date,
    )

    try:
        ranked = compute_ranking(
            reviews_df,
            aspects_df,
            dataset_id=dataset_id,
            domain=rec["domain"],
            score_mode=score_mode,
            start_date=start_date,
            end_date=end_date,
        )
    except DateRangeMismatchError as exc:
        raise AppAPIError(
            status_code=400,
            code="DATE_RANGE_MISMATCH",
            message=str(exc),
            details={"suggested_common_range": exc.suggested_common_range, "per_app_ranges": exc.per_app_ranges},
        ) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "dataset_id": dataset_id,
        "name": rec["name"],
        "domain": rec["domain"],
        "score_mode": score_mode.strip().lower(),
        "row_counts": rec["row_counts"],
        "top_app": ranked[0]["app_name"] if ranked else None,
        "top_reason": ranked[0]["reason"] if ranked else "",
        "rankings": ranked,
    }


@api_router.get("/jobs/{job_id}")
def get_job_status_endpoint(job_id: str) -> dict[str, Any]:
    """Return background job progress percentage, status, cache reuse count, and any errors."""
    job = get_job_record(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
    return job


# ---------------------------------------------------------------------------
# Stage 7: Per-Review Explainability & Dataset Quality Report
# ---------------------------------------------------------------------------


@api_router.get("/reviews/{review_id}/explain")
def explain_review_endpoint(
    review_id: int,
    dataset_id: str = Query(default="default"),
) -> dict[str, Any]:
    """
    Explain why a label was assigned to a specific review:
      - VADER, Transformer, and Multilingual model votes
      - Matched aspects with their exact clause text & score
      - Word-level influence combining VADER lexicon and leave-one-out transformer importance
    """
    _ensure_loaded()
    try:
        return explain_review(review_id=review_id, dataset_id=dataset_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@api_router.get("/datasets/{dataset_id}/quality-report")
def dataset_quality_report_endpoint(dataset_id: str) -> dict[str, Any]:
    """
    Return dataset quality report:
      - share of uncertain reviews
      - skipped rows count, share, and breakdown
      - language mix
      - star-rating vs text disagreement rate
      - plain-English warning when data quality is poor
    """
    _ensure_loaded()
    try:
        return build_quality_report(
            dataset_id=dataset_id,
            reviews_df=state.reviews_df if dataset_id in {"default", "active"} else None,
            meta=state.meta if dataset_id in {"default", "active"} else None,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


# Mount all routes at root (backward-compatible), /api (Vite/SPA), and /api/v1 (versioned API)
app.include_router(api_router)
app.include_router(api_router, prefix="/api")
app.include_router(api_router, prefix=settings.api.version_prefix)

# Serve built React SPA (`frontend/dist`) in single-container / production deployments
FRONTEND_DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if (FRONTEND_DIST_DIR / "index.html").is_file():
    _assets_dir = FRONTEND_DIST_DIR / "assets"
    _logos_dir = FRONTEND_DIST_DIR / "logos"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=_assets_dir), name="spa-assets")
    if _logos_dir.is_dir():
        app.mount("/logos", StaticFiles(directory=_logos_dir), name="spa-logos")

    _dist_root = FRONTEND_DIST_DIR.resolve()

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        if full_path:
            candidate = (FRONTEND_DIST_DIR / full_path).resolve()
            if candidate.is_relative_to(_dist_root) and candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST_DIR / "index.html")
