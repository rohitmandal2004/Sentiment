"""
backend/pipeline/ingestion.py
-----------------------------
Stage 5 Data Pipeline & Resumable Job Manager:
  1. Upload configuration from `config/settings.yaml`
  2. Automatic encoding detection (UTF-8 BOM, UTF-8, UTF-16, CP1252, Latin-1)
  3. Column auto-detection & user mapping confirmation
  4. Row-by-row validation producing a clear skipped-rows report
     (empty, too short, wrong language, duplicate, row_error) without ever
     letting one bad row crash the job
  5. Idempotency by SHA-256 file hash + config/model version
  6. Resumable SQLite-backed background jobs that skip already cached reviews
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd
import yaml
from langdetect import DetectorFactory, LangDetectException, detect as langdetect_detect

from backend.aspects.discovery import (
    get_fixed_food_aspects,
    save_dataset_aspects,
    score_dataset_aspects,
)
from backend.core.logging_utils import job_id_var
from backend.core.security import sanitize_filename
from backend.database import DB_PATH, get_connection, init_db
from backend.engine.sentiment_engine import SentimentEngine
from backend.nlp_pipeline import (
    DEVANAGARI_RE,
    HINGLISH_MARKERS,
    detect_language,
    normalize_hinglish_text,
)
from data.load_data import clean_review_text

DetectorFactory.seed = 0
logger = logging.getLogger("appsense.pipeline")

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
SETTINGS_PATH = PROJECT_ROOT / "config" / "settings.yaml"
UPLOADS_DIR = PROJECT_ROOT / "data" / "uploads"

_DEFAULT_UPLOAD_CONFIG: dict[str, Any] = {
    "max_file_mb": 10,
    "max_rows": 10000,
    "min_words": 5,
    "allowed_languages": ["english", "hinglish", "hindi"],
    "enforce_language_filter": True,
}

# Candidate aliases for automatic food-delivery CSV column mapping
COLUMN_ALIASES: dict[str, tuple[str, ...]] = {
    "app_name": (
        "app_name",
        "app",
        "platform",
        "delivery_app",
        "service",
        "merchant",
        "brand",
    ),
    "review_text": ("review_text", "review", "text", "comment", "feedback", "content", "body"),
    "rating": ("rating", "stars", "star_rating", "score"),
    "date": ("date", "review_date", "created_at", "timestamp", "time"),
    "city": ("city", "location", "town", "area", "region"),
    "order_type": ("order_type", "service_type", "vertical", "category", "delivery_type"),
}


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def load_full_settings() -> dict[str, Any]:
    if SETTINGS_PATH.exists():
        with open(SETTINGS_PATH, "r", encoding="utf-8") as fh:
            return yaml.safe_load(fh) or {}
    return {}


def load_upload_config() -> dict[str, Any]:
    """Load upload & validation settings from config/settings.yaml."""
    raw = load_full_settings()
    section = raw.get("upload") or {}
    cfg = dict(_DEFAULT_UPLOAD_CONFIG)
    for k, default_v in _DEFAULT_UPLOAD_CONFIG.items():
        if k in section and section[k] is not None:
            cfg[k] = section[k]
    cfg["config_version"] = str(raw.get("config_version", "1.0.0"))
    cfg["default_domain"] = str((raw.get("aspects") or {}).get("default_domain", "food_delivery"))
    cfg["model_version"] = str((raw.get("models") or {}).get("primary_hf_model", "unknown"))
    return cfg


def detect_csv_encoding(raw_bytes: bytes) -> str:
    """
    Detect CSV byte encoding safely using BOM inspection followed by strict
    decoding checks across UTF-8, UTF-16, Windows-1252, and Latin-1.
    """
    if raw_bytes.startswith(b"\xef\xbb\xbf"):
        return "utf-8-sig"
    if raw_bytes.startswith((b"\xff\xfe", b"\xfe\xff")):
        return "utf-16"

    for enc in ("utf-8", "cp1252", "latin-1"):
        try:
            raw_bytes.decode(enc)
            return enc
        except UnicodeDecodeError:
            continue
    return "latin-1"


def parse_csv_bytes(raw_bytes: bytes, filename: str) -> tuple[pd.DataFrame, str, int]:
    """Validate extension/size/rows and parse raw CSV bytes using detected encoding."""
    cfg = load_upload_config()
    max_bytes = int(cfg["max_file_mb"]) * 1024 * 1024
    max_rows = int(cfg["max_rows"])

    if not filename.lower().endswith(".csv"):
        raise ValueError("Only .csv files are supported.")
    if len(raw_bytes) == 0:
        raise ValueError("Uploaded CSV file is empty.")
    if len(raw_bytes) > max_bytes:
        raise OverflowError(
            f"CSV exceeds maximum allowed size of {cfg['max_file_mb']} MB."
        )

    encoding = detect_csv_encoding(raw_bytes)
    text = raw_bytes.decode(encoding, errors="replace")
    try:
        df = pd.read_csv(io.StringIO(text))
    except Exception as exc:
        raise ValueError(f"Could not parse CSV: {exc}") from exc

    df.columns = [str(c).strip() for c in df.columns]
    if len(df) == 0:
        raise ValueError("CSV contains headers but zero rows.")
    if len(df) > max_rows:
        raise ValueError(
            f"CSV contains {len(df)} rows, exceeding max_rows={max_rows}."
        )
    return df, encoding, len(raw_bytes)


def auto_detect_column_mapping(columns: list[str]) -> dict[str, str | None]:
    """Infer mapping from raw CSV headers to canonical fields."""
    lowered = {str(c).strip().lower(): str(c).strip() for c in columns}
    mapping: dict[str, str | None] = {
        "app_name": None,
        "review_text": None,
        "rating": None,
        "date": None,
        "city": None,
        "order_type": None,
    }
    for canonical, aliases in COLUMN_ALIASES.items():
        for alias in aliases:
            if alias in lowered:
                mapping[canonical] = lowered[alias]
                break
    return mapping


def detect_review_language(text: str) -> str:
    """
    Identify review language for validation and multilingual routing:
      - Returns `hindi`, `hinglish`, `mixed`, `english`, or ISO language code (`es`, `fr`, ...)
        so non-supported foreign languages can be caught in validation reports.
    """
    if not text or not text.strip():
        return "english"

    norm = normalize_hinglish_text(text)
    words = re.findall(r"[a-zA-Z]+", norm.lower())
    indian_lang = detect_language(norm)
    if indian_lang in {"hindi", "hinglish", "mixed"}:
        return indian_lang

    if len(words) < 4:
        return "english"

    try:
        lang = langdetect_detect(norm)
    except LangDetectException:
        return "english"

    if lang == "hi":
        return "hindi"
    if lang == "en":
        return "english"
    return str(lang).lower()


def validate_and_clean_with_report(
    raw_df: pd.DataFrame,
    mapping: dict[str, str | None],
    upload_cfg: dict[str, Any] | None = None,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """
    Row-by-row cleaning & validation producing a structured skipped-rows report.
    Never lets one malformed row abort the entire dataset.
    """
    cfg = upload_cfg or load_upload_config()
    min_words = int(cfg["min_words"])
    enforce_lang = bool(cfg.get("enforce_language_filter", True))
    allowed_langs = {str(l).lower() for l in cfg.get("allowed_languages", ["english", "hinglish", "hindi"])}

    app_col = mapping.get("app_name")
    text_col = mapping.get("review_text")
    rating_col = mapping.get("rating")
    date_col = mapping.get("date")
    city_col = mapping.get("city")
    order_type_col = mapping.get("order_type")

    if not app_col or app_col not in raw_df.columns:
        raise ValueError(f"Mapped app_name column '{app_col}' not found in CSV columns.")
    if not text_col or text_col not in raw_df.columns:
        raise ValueError(f"Mapped review_text column '{text_col}' not found in CSV columns.")

    seen_keys: set[str] = set()
    valid_rows: list[dict[str, Any]] = []
    skipped_rows: list[dict[str, Any]] = []
    reason_counts: dict[str, int] = {
        "empty": 0,
        "too short": 0,
        "wrong language": 0,
        "duplicate": 0,
        "row_error": 0,
    }

    today_iso = datetime.now(timezone.utc).date().isoformat()

    for idx, row in raw_df.iterrows():
        row_num = int(idx) + 1
        try:
            raw_app = row.get(app_col)
            raw_text = row.get(text_col)
            app_val = "" if pd.isna(raw_app) else str(raw_app).strip()
            text_val = "" if pd.isna(raw_text) else str(raw_text).strip()

            if not app_val or not text_val:
                reason_counts["empty"] += 1
                skipped_rows.append(
                    {"row_index": row_num, "reason": "empty", "snippet": text_val[:80]}
                )
                continue

            cleaned = clean_review_text(text_val)
            if len(cleaned.split()) < min_words:
                reason_counts["too short"] += 1
                skipped_rows.append(
                    {"row_index": row_num, "reason": "too short", "snippet": cleaned[:80]}
                )
                continue

            lang = detect_review_language(cleaned)
            if enforce_lang and lang not in allowed_langs:
                reason_counts["wrong language"] += 1
                skipped_rows.append(
                    {
                        "row_index": row_num,
                        "reason": "wrong language",
                        "detected_language": lang,
                        "snippet": cleaned[:80],
                    }
                )
                continue

            norm_for_dedup = re.sub(r"[^\w\s]", "", cleaned.lower())
            norm_for_dedup = re.sub(r"\s+", " ", norm_for_dedup).strip()
            dedup_key = f"{app_val.lower()}||{norm_for_dedup}"
            if dedup_key in seen_keys:
                reason_counts["duplicate"] += 1
                skipped_rows.append(
                    {"row_index": row_num, "reason": "duplicate", "snippet": cleaned[:80]}
                )
                continue
            seen_keys.add(dedup_key)

            # Safe rating parsing (defaults cleanly to 3 on bad cells)
            rating_val = 3
            if rating_col and rating_col in raw_df.columns:
                raw_r = row.get(rating_col)
                parsed_r = pd.to_numeric(raw_r, errors="coerce")
                if not pd.isna(parsed_r):
                    rating_val = int(max(1, min(5, round(float(parsed_r)))))

            # Safe date parsing (defaults cleanly to today on bad cells)
            date_val = today_iso
            if date_col and date_col in raw_df.columns:
                raw_d = row.get(date_col)
                parsed_d = pd.to_datetime(raw_d, errors="coerce")
                if not pd.isna(parsed_d):
                    date_val = parsed_d.strftime("%Y-%m-%d")

            city_val = ""
            if city_col and city_col in raw_df.columns:
                raw_city = row.get(city_col)
                if not pd.isna(raw_city):
                    city_val = str(raw_city).strip()

            order_type_val = ""
            if order_type_col and order_type_col in raw_df.columns:
                raw_ot = row.get(order_type_col)
                if not pd.isna(raw_ot):
                    order_type_val = str(raw_ot).strip()

            text_hash = hashlib.sha256(cleaned.encode("utf-8")).hexdigest()[:24]
            valid_rows.append(
                {
                    "review_index": len(valid_rows) + 1,
                    "text_hash": text_hash,
                    "app_name": app_val,
                    "original_text": text_val,
                    "cleaned_text": cleaned,
                    "rating": rating_val,
                    "date": date_val,
                    "language": lang,
                    "city": city_val,
                    "order_type": order_type_val,
                }
            )
        except Exception as exc:
            reason_counts["row_error"] += 1
            skipped_rows.append(
                {
                    "row_index": row_num,
                    "reason": "row_error",
                    "error": str(exc),
                    "snippet": "",
                }
            )

    valid_df = pd.DataFrame(valid_rows)
    total_rows = int(len(raw_df))
    valid_count = int(len(valid_rows))
    skipped_count = int(len(skipped_rows))
    report = {
        "total": total_rows,
        "valid": valid_count,
        "skipped": skipped_count,
        "skipped_by_reason": reason_counts,
        "skipped_rows": skipped_rows[:200],  # cap inline preview safely
    }
    return valid_df, report


def _serialize_dataset_row(row: Any) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "domain": row["domain"],
        "source_filename": row["source_filename"],
        "file_sha256": row["file_sha256"],
        "encoding": row["encoding"],
        "column_mapping": json.loads(row["column_mapping_json"] or "{}"),
        "detected_columns": json.loads(row["detected_columns_json"] or "[]"),
        "created_at": row["created_at"],
        "status": row["status"],
        "row_counts": {
            "total": int(row["total_rows"]),
            "valid": int(row["valid_rows"]),
            "skipped": int(row["skipped_rows"]),
        },
        "skipped_report": json.loads(row["skipped_report_json"] or "{}"),
        "config_version": row["config_version"],
        "model_version": row["model_version"],
    }


def find_idempotent_dataset(
    file_sha256: str,
    domain: str,
    config_version: str,
    db_path: Path = DB_PATH,
) -> dict[str, Any] | None:
    """Return an existing dataset for the exact same file hash, domain, and config version."""
    init_db(db_path)
    with get_connection(db_path) as conn:
        row = conn.execute(
            """
            SELECT * FROM datasets
            WHERE file_sha256 = ? AND domain = ? AND config_version = ?
            ORDER BY created_at DESC LIMIT 1
            """,
            (file_sha256, domain, config_version),
        ).fetchone()
    return _serialize_dataset_row(row) if row else None


def create_dataset_record(
    raw_bytes: bytes,
    filename: str,
    name: str | None = None,
    domain: str | None = None,
    db_path: Path = DB_PATH,
) -> tuple[dict[str, Any], pd.DataFrame, bool]:
    """
    Persist uploaded CSV safely, auto-detect encoding + columns, and enforce
    SHA-256 idempotency so uploading the same file twice reuses cached results.
    """
    init_db(db_path)
    cfg = load_upload_config()
    resolved_domain = (domain or cfg["default_domain"]).strip().lower() or "food_delivery"
    if resolved_domain != "food_delivery":
        raise ValueError(
            "SpiceMeter analyzes Indian food delivery app reviews only (domain must be 'food_delivery')."
        )
    config_version = cfg["config_version"]
    model_version = cfg["model_version"]
    file_sha256 = hashlib.sha256(raw_bytes).hexdigest()

    existing = find_idempotent_dataset(
        file_sha256=file_sha256,
        domain=resolved_domain,
        config_version=config_version,
        db_path=db_path,
    )
    if existing is not None:
        raw_path = Path(existing.get("raw_csv_path") or (UPLOADS_DIR / f"{existing['id']}.csv"))
        if raw_path.exists():
            raw_df = pd.read_csv(raw_path, encoding=existing["encoding"])
        else:
            raw_df, _, _ = parse_csv_bytes(raw_bytes, filename)
        existing["reused_existing"] = True
        return existing, raw_df, True

    raw_df, encoding, _ = parse_csv_bytes(raw_bytes, filename)
    dataset_id = f"ds_{uuid.uuid4().hex[:10]}"
    safe_source_name = sanitize_filename(filename)
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    csv_dest = UPLOADS_DIR / f"{dataset_id}.csv"
    csv_dest.write_bytes(raw_bytes)

    detected_cols = list(raw_df.columns)
    auto_mapping = auto_detect_column_mapping(detected_cols)
    ds_name = (name or Path(safe_source_name).stem or dataset_id).strip()
    created_at = _utc_now_iso()

    with get_connection(db_path) as conn:
        conn.execute(
            """
            INSERT INTO datasets (
                id, name, domain, source_filename, file_sha256, encoding,
                column_mapping_json, detected_columns_json, raw_csv_path,
                created_at, status, total_rows, valid_rows, skipped_rows,
                skipped_report_json, config_version, model_version
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                dataset_id,
                ds_name,
                resolved_domain,
                safe_source_name,
                file_sha256,
                encoding,
                json.dumps(auto_mapping),
                json.dumps(detected_cols),
                str(csv_dest),
                created_at,
                "uploaded",
                int(len(raw_df)),
                0,
                0,
                "{}",
                config_version,
                model_version,
            ),
        )

    record = get_dataset_record(dataset_id, db_path=db_path)
    assert record is not None
    record["reused_existing"] = False
    return record, raw_df, False


def get_dataset_record(dataset_id: str, db_path: Path = DB_PATH) -> dict[str, Any] | None:
    init_db(db_path)
    with get_connection(db_path) as conn:
        row = conn.execute("SELECT * FROM datasets WHERE id = ?", (dataset_id,)).fetchone()
    if row is None:
        return None
    rec = _serialize_dataset_row(row)
    rec["raw_csv_path"] = row["raw_csv_path"]
    return rec


def update_dataset_mapping(
    dataset_id: str,
    mapping: dict[str, str | None],
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """Validate and store user column mapping and preview row counts/skipped report."""
    rec = get_dataset_record(dataset_id, db_path=db_path)
    if rec is None:
        raise KeyError(f"Dataset '{dataset_id}' not found.")

    raw_path = Path(rec["raw_csv_path"])
    raw_df = pd.read_csv(raw_path, encoding=rec["encoding"])
    raw_df.columns = [str(c).strip() for c in raw_df.columns]

    cleaned_mapping = {
        "app_name": mapping.get("app_name"),
        "review_text": mapping.get("review_text"),
        "rating": mapping.get("rating") or None,
        "date": mapping.get("date") or None,
        "city": mapping.get("city") or None,
        "order_type": mapping.get("order_type") or None,
    }
    valid_df, report = validate_and_clean_with_report(raw_df, cleaned_mapping)

    with get_connection(db_path) as conn:
        conn.execute(
            """
            UPDATE datasets
            SET column_mapping_json = ?, status = ?, total_rows = ?, valid_rows = ?,
                skipped_rows = ?, skipped_report_json = ?
            WHERE id = ?
            """,
            (
                json.dumps(cleaned_mapping),
                "mapped",
                report["total"],
                report["valid"],
                report["skipped"],
                json.dumps(report),
                dataset_id,
            ),
        )

    updated = get_dataset_record(dataset_id, db_path=db_path)
    assert updated is not None
    return updated


def create_job_record(
    dataset_id: str,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    init_db(db_path)
    job_id = f"job_{uuid.uuid4().hex[:10]}"
    now = _utc_now_iso()
    with get_connection(db_path) as conn:
        conn.execute(
            """
            INSERT INTO jobs (
                id, dataset_id, status, progress, message, total_items,
                processed_items, cached_reused, errors_json, created_at, updated_at
            ) VALUES (?, ?, 'queued', 0.0, 'Job queued', 0, 0, 0, '[]', ?, ?)
            """,
            (job_id, dataset_id, now, now),
        )
    rec = get_job_record(job_id, db_path=db_path)
    assert rec is not None
    return rec


def get_job_record(job_id: str, db_path: Path = DB_PATH) -> dict[str, Any] | None:
    init_db(db_path)
    with get_connection(db_path) as conn:
        row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
    if row is None:
        return None
    return {
        "id": row["id"],
        "dataset_id": row["dataset_id"],
        "status": row["status"],
        "progress": round(float(row["progress"]), 1),
        "message": row["message"],
        "total_items": int(row["total_items"]),
        "processed_items": int(row["processed_items"]),
        "cached_reused": int(row["cached_reused"]),
        "errors": json.loads(row["errors_json"] or "[]"),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _update_job(
    job_id: str,
    db_path: Path = DB_PATH,
    **fields: Any,
) -> None:
    if not fields:
        return
    fields["updated_at"] = _utc_now_iso()
    assignments = ", ".join(f"{k} = ?" for k in fields)
    values = list(fields.values()) + [job_id]
    with get_connection(db_path) as conn:
        conn.execute(f"UPDATE jobs SET {assignments} WHERE id = ?", values)


def run_dataset_analysis_job(
    job_id: str,
    dataset_id: str,
    db_path: Path = DB_PATH,
    engine: SentimentEngine | None = None,
) -> None:
    """
    Execute Stage 5 resumable background analysis for a dataset:
      - Reuses cached predictions in `dataset_reviews` AND `ensemble_cache`
      - Runs SentimentEngine only on uncached reviews in configurable chunks
      - Persists partial progress per chunk so interrupted jobs resume cleanly
      - Discovers and scores Stage 3 aspects for the dataset
    """
    import time

    job_token = job_id_var.set(job_id)
    job_t0 = time.perf_counter()
    errors: list[str] = []
    try:
        ds = get_dataset_record(dataset_id, db_path=db_path)
        if ds is None:
            raise KeyError(f"Dataset '{dataset_id}' not found.")

        _update_job(
            job_id,
            db_path=db_path,
            status="processing",
            progress=5.0,
            message="Validating and cleaning CSV rows...",
        )
        with get_connection(db_path) as conn:
            conn.execute("UPDATE datasets SET status = 'processing' WHERE id = ?", (dataset_id,))

        raw_path = Path(ds["raw_csv_path"])
        raw_df = pd.read_csv(raw_path, encoding=ds["encoding"])
        raw_df.columns = [str(c).strip() for c in raw_df.columns]
        mapping = ds["column_mapping"]

        valid_df, report = validate_and_clean_with_report(raw_df, mapping)
        total_items = int(len(valid_df))

        with get_connection(db_path) as conn:
            conn.execute(
                """
                UPDATE datasets
                SET total_rows = ?, valid_rows = ?, skipped_rows = ?, skipped_report_json = ?
                WHERE id = ?
                """,
                (
                    report["total"],
                    report["valid"],
                    report["skipped"],
                    json.dumps(report),
                    dataset_id,
                ),
            )

        if total_items == 0:
            _update_job(
                job_id,
                db_path=db_path,
                status="completed",
                progress=100.0,
                message="Completed (0 valid rows after cleaning).",
                total_items=0,
                processed_items=0,
                cached_reused=0,
            )
            with get_connection(db_path) as conn:
                conn.execute("UPDATE datasets SET status = 'completed' WHERE id = ?", (dataset_id,))
            return

        # Check which review indices are ALREADY saved in dataset_reviews (resumability!)
        with get_connection(db_path) as conn:
            existing_rows = conn.execute(
                "SELECT review_index FROM dataset_reviews WHERE dataset_id = ?",
                (dataset_id,),
            ).fetchall()
        done_indices = {int(r["review_index"]) for r in existing_rows}

        pending_df = valid_df[~valid_df["review_index"].isin(done_indices)].copy()
        cached_reused = len(done_indices)
        processed_count = cached_reused

        _update_job(
            job_id,
            db_path=db_path,
            progress=15.0,
            message=f"Scoring reviews ({cached_reused} already done, {len(pending_df)} remaining)...",
            total_items=total_items,
            processed_items=processed_count,
            cached_reused=cached_reused,
        )

        eng = engine or SentimentEngine(db_path=db_path)
        chunk_size = max(1, int(eng.batch_size))

        for start in range(0, len(pending_df), chunk_size):
            chunk = pending_df.iloc[start : start + chunk_size]
            texts = chunk["cleaned_text"].tolist()

            # Check SentimentEngine cache count before batch inference
            cache_keys = [eng._make_cache_key(" ".join(str(t or "").strip().split())) for t in texts]
            cache_hits = len(eng._fetch_cached(cache_keys))
            cached_reused += cache_hits

            preds = eng.predict(texts, use_cache=True)
            now = _utc_now_iso()
            insert_rows = []
            for (_, row), pred in zip(chunk.iterrows(), preds):
                insert_rows.append(
                    (
                        dataset_id,
                        int(row["review_index"]),
                        row["text_hash"],
                        row["app_name"],
                        row["original_text"],
                        row["cleaned_text"],
                        int(row["rating"]),
                        row["date"],
                        row["language"],
                        pred["label"],
                        float(pred["confidence"]),
                        int(bool(pred.get("uncertain", False))),
                        float(pred["score"]),
                        json.dumps(pred.get("model_votes", {})),
                        eng.model_version,
                        str(row.get("city", "")),
                        str(row.get("order_type", "")),
                        now,
                    )
                )

            with get_connection(db_path) as conn:
                conn.executemany(
                    """
                    INSERT OR IGNORE INTO dataset_reviews (
                        dataset_id, review_index, text_hash, app_name, original_text,
                        cleaned_text, rating, date, language, sentiment_label,
                        confidence, uncertain, signed_score, model_votes_json,
                        model_version, city, order_type, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    insert_rows,
                )

            processed_count += len(chunk)
            pct = 15.0 + 70.0 * (processed_count / float(total_items))
            _update_job(
                job_id,
                db_path=db_path,
                progress=min(85.0, pct),
                message=f"Processed {processed_count}/{total_items} reviews...",
                processed_items=processed_count,
                cached_reused=cached_reused,
            )

        # Stage 3 Dynamic Aspect Discovery & Aspect Scoring for this dataset
        _update_job(
            job_id,
            db_path=db_path,
            progress=90.0,
            message="Discovering and scoring aspects...",
        )
        with get_connection(db_path) as conn:
            ds_rev_rows = conn.execute(
                """
                SELECT review_index AS id, app_name, original_text, cleaned_text
                FROM dataset_reviews WHERE dataset_id = ? ORDER BY review_index ASC
                """,
                (dataset_id,),
            ).fetchall()
        ds_rev_df = pd.DataFrame([dict(r) for r in ds_rev_rows])

        try:
            aspect_defs = get_fixed_food_aspects(
                texts=ds_rev_df["cleaned_text"].tolist(),
            )
            save_dataset_aspects(dataset_id, aspect_defs, db_path=db_path)
            score_dataset_aspects(
                dataset_id=dataset_id,
                reviews_df=ds_rev_df,
                aspects=aspect_defs,
                db_path=db_path,
                engine=eng,
            )
        except Exception as aspect_exc:
            # Aspect discovery failure is logged clearly without losing review sentiment
            logger.warning("Aspect step warning for %s: %s", dataset_id, aspect_exc)
            errors.append(f"aspect_warning: {aspect_exc}")

        with get_connection(db_path) as conn:
            conn.execute(
                "UPDATE datasets SET status = 'completed', model_version = ? WHERE id = ?",
                (eng.model_version, dataset_id),
            )

        _update_job(
            job_id,
            db_path=db_path,
            status="completed",
            progress=100.0,
            message="Dataset analysis complete.",
            total_items=total_items,
            processed_items=total_items,
            cached_reused=cached_reused,
            errors_json=json.dumps(errors),
        )
        logger.info(
            "Dataset analysis job completed for %s (%d items, %d cached reused)",
            dataset_id,
            total_items,
            cached_reused,
            extra={
                "stage": "dataset_job_complete",
                "duration_ms": round((time.perf_counter() - job_t0) * 1000.0, 2),
                "model_version": eng.model_version,
            },
        )
    except Exception as exc:
        logger.exception("Dataset job %s failed for %s", job_id, dataset_id)
        errors.append(str(exc))
        with get_connection(db_path) as conn:
            conn.execute("UPDATE datasets SET status = 'failed' WHERE id = ?", (dataset_id,))
        _update_job(
            job_id,
            db_path=db_path,
            status="failed",
            message=f"Job failed: {exc}",
            errors_json=json.dumps(errors),
        )
    finally:
        job_id_var.reset(job_token)
