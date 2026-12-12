"""
backend/database.py
-------------------
Simple SQLite caching layer for AppSense.

Why SQLite?
Running a Hugging Face Transformer model on hundreds of reviews takes several
seconds on CPU. By storing cleaned reviews, VADER predictions, Hugging Face
predictions, and sentence-level aspect sentiments in `data/appsense.db`, the API
and dashboard serve results instantaneously without re-running the NLP models on
every request.
"""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any

import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DB_PATH = PROJECT_ROOT / "data" / "appsense.db"
PIPELINE_SCHEMA_VERSION = "v4_quality"


def get_connection(db_path: Path = DB_PATH) -> sqlite3.Connection:
    """Open a SQLite connection with row access by column name."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: Path = DB_PATH) -> None:
    """Create database tables if they do not already exist."""
    with get_connection(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS metadata (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS reviews (
                id INTEGER PRIMARY KEY,
                app_name TEXT NOT NULL,
                original_text TEXT NOT NULL,
                cleaned_text TEXT NOT NULL,
                preprocessed_tokens TEXT NOT NULL,
                rating INTEGER NOT NULL,
                date TEXT NOT NULL,
                vader_label TEXT NOT NULL,
                vader_compound REAL NOT NULL,
                hf_label TEXT NOT NULL,
                hf_confidence REAL NOT NULL,
                hf_signed_score REAL NOT NULL,
                emotion_label TEXT NOT NULL DEFAULT 'neutral',
                emotion_confidence REAL NOT NULL DEFAULT 0.0,
                language TEXT NOT NULL DEFAULT 'english',
                multilingual_label TEXT NOT NULL DEFAULT '',
                multilingual_confidence REAL NOT NULL DEFAULT 0.0,
                is_low_quality INTEGER NOT NULL DEFAULT 0,
                quality_flag_reason TEXT NOT NULL DEFAULT ''
            );

            CREATE INDEX IF NOT EXISTS idx_reviews_app ON reviews(app_name);
            CREATE INDEX IF NOT EXISTS idx_reviews_date ON reviews(date);

            CREATE TABLE IF NOT EXISTS aspect_sentiments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                review_id INTEGER NOT NULL,
                app_name TEXT NOT NULL,
                aspect TEXT NOT NULL,
                sentence_text TEXT NOT NULL,
                sentiment_label TEXT NOT NULL,
                sentiment_score REAL NOT NULL,
                confidence REAL NOT NULL,
                emotion_label TEXT NOT NULL DEFAULT 'neutral',
                FOREIGN KEY (review_id) REFERENCES reviews(id)
            );

            CREATE INDEX IF NOT EXISTS idx_aspects_app_aspect
                ON aspect_sentiments(app_name, aspect);

            CREATE TABLE IF NOT EXISTS live_analysis_cache (
                text_hash TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            """
        )

        # Lightweight schema migration for existing SQLite databases
        review_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(reviews)").fetchall()
        }
        if "emotion_label" not in review_cols:
            conn.execute("ALTER TABLE reviews ADD COLUMN emotion_label TEXT NOT NULL DEFAULT 'neutral'")
        if "emotion_confidence" not in review_cols:
            conn.execute("ALTER TABLE reviews ADD COLUMN emotion_confidence REAL NOT NULL DEFAULT 0.0")
        if "language" not in review_cols:
            conn.execute("ALTER TABLE reviews ADD COLUMN language TEXT NOT NULL DEFAULT 'english'")
        if "multilingual_label" not in review_cols:
            conn.execute("ALTER TABLE reviews ADD COLUMN multilingual_label TEXT NOT NULL DEFAULT ''")
        if "multilingual_confidence" not in review_cols:
            conn.execute("ALTER TABLE reviews ADD COLUMN multilingual_confidence REAL NOT NULL DEFAULT 0.0")
        if "is_low_quality" not in review_cols:
            conn.execute("ALTER TABLE reviews ADD COLUMN is_low_quality INTEGER NOT NULL DEFAULT 0")
        if "quality_flag_reason" not in review_cols:
            conn.execute("ALTER TABLE reviews ADD COLUMN quality_flag_reason TEXT NOT NULL DEFAULT ''")

        aspect_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(aspect_sentiments)").fetchall()
        }
        if "emotion_label" not in aspect_cols:
            conn.execute("ALTER TABLE aspect_sentiments ADD COLUMN emotion_label TEXT NOT NULL DEFAULT 'neutral'")


def get_metadata(key: str, default: str | None = None, db_path: Path = DB_PATH) -> str | None:
    """Read a metadata string value from SQLite."""
    init_db(db_path)
    with get_connection(db_path) as conn:
        row = conn.execute("SELECT value FROM metadata WHERE key = ?", (key,)).fetchone()
        return row["value"] if row else default


def set_metadata(key: str, value: str, db_path: Path = DB_PATH) -> None:
    """Upsert a metadata key/value pair into SQLite."""
    init_db(db_path)
    with get_connection(db_path) as conn:
        conn.execute(
            "INSERT INTO metadata (key, value) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value),
        )


def is_cache_valid(dataset_hash: str, db_path: Path = DB_PATH) -> bool:
    """
    Check if SQLite already holds results for the exact current CSV file
    (matched by SHA-256 hash) and schema version, with at least one review stored.
    """
    if not db_path.exists():
        return False
    stored_hash = get_metadata("dataset_sha256", db_path=db_path)
    stored_ver = get_metadata("pipeline_schema_version", db_path=db_path)
    if stored_hash != dataset_hash or stored_ver != PIPELINE_SCHEMA_VERSION:
        return False
    with get_connection(db_path) as conn:
        count_row = conn.execute("SELECT COUNT(*) AS cnt FROM reviews").fetchone()
        return bool(count_row and count_row["cnt"] > 0)


def save_pipeline_results(
    reviews_df: pd.DataFrame,
    aspects_df: pd.DataFrame,
    meta: dict[str, Any],
    db_path: Path = DB_PATH,
) -> None:
    """
    Replace cached dataset tables in a single transaction so partial writes
    cannot happen if interrupted.
    """
    init_db(db_path)
    with get_connection(db_path) as conn:
        conn.execute("DELETE FROM aspect_sentiments")
        conn.execute("DELETE FROM reviews")

        review_cols = [
            "id",
            "app_name",
            "original_text",
            "cleaned_text",
            "preprocessed_tokens",
            "rating",
            "date",
            "vader_label",
            "vader_compound",
            "hf_label",
            "hf_confidence",
            "hf_signed_score",
            "emotion_label",
            "emotion_confidence",
            "language",
            "multilingual_label",
            "multilingual_confidence",
            "is_low_quality",
            "quality_flag_reason",
        ]
        review_rows = reviews_df[review_cols].itertuples(index=False, name=None)
        conn.executemany(
            """
            INSERT INTO reviews (
                id, app_name, original_text, cleaned_text, preprocessed_tokens,
                rating, date, vader_label, vader_compound, hf_label,
                hf_confidence, hf_signed_score, emotion_label, emotion_confidence,
                language, multilingual_label, multilingual_confidence,
                is_low_quality, quality_flag_reason
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            review_rows,
        )

        if len(aspects_df) > 0:
            aspect_cols = [
                "review_id",
                "app_name",
                "aspect",
                "sentence_text",
                "sentiment_label",
                "sentiment_score",
                "confidence",
                "emotion_label",
            ]
            aspect_rows = aspects_df[aspect_cols].itertuples(index=False, name=None)
            conn.executemany(
                """
                INSERT INTO aspect_sentiments (
                    review_id, app_name, aspect, sentence_text,
                    sentiment_label, sentiment_score, confidence, emotion_label
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                aspect_rows,
            )

        for key, value in meta.items():
            conn.execute(
                "INSERT INTO metadata (key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (str(key), str(value)),
            )


def load_cached_reviews(db_path: Path = DB_PATH) -> pd.DataFrame:
    """Load all cached reviews from SQLite into a pandas DataFrame."""
    init_db(db_path)
    with get_connection(db_path) as conn:
        return pd.read_sql_query("SELECT * FROM reviews ORDER BY id", conn)


def load_cached_aspects(app_name: str | None = None, db_path: Path = DB_PATH) -> pd.DataFrame:
    """Load cached aspect-level sentiment rows (all apps or a single app)."""
    init_db(db_path)
    with get_connection(db_path) as conn:
        if app_name:
            return pd.read_sql_query(
                "SELECT * FROM aspect_sentiments WHERE LOWER(app_name) = LOWER(?)",
                conn,
                params=(app_name,),
            )
        return pd.read_sql_query("SELECT * FROM aspect_sentiments", conn)
