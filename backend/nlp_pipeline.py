"""
backend/nlp_pipeline.py
-----------------------
Core NLP pipeline for AppSense:
  1. Text preprocessing (NLTK tokenization, lowercasing, stop-word removal, lemmatization)
  2. Baseline sentiment analysis using VADER
  3. Main sentiment analysis using Hugging Face Transformers (batched + SQLite cached)
  4. Sentence/clause-level Aspect-Based Sentiment Analysis across 5 features
  5. Final ranking score with low-review confidence penalty and plain-English reasons
"""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

import nltk
import numpy as np
import pandas as pd
import torch
from langdetect import DetectorFactory, LangDetectException, detect as langdetect_detect
from nltk.corpus import stopwords
from nltk.stem import WordNetLemmatizer
from sklearn.cluster import KMeans
from sklearn.feature_extraction.text import TfidfVectorizer
from transformers import AutoModelForSequenceClassification, AutoTokenizer

DetectorFactory.seed = 0
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

from backend.database import (
    DB_PATH,
    PIPELINE_SCHEMA_VERSION,
    get_connection,
    get_metadata,
    is_cache_valid,
    load_cached_aspects,
    load_cached_reviews,
    save_pipeline_results,
)
from data.load_data import (
    DEFAULT_REVIEWS_CSV,
    _sha256_file,
    create_labeled_sample,
    load_and_clean_reviews,
)

# ---------------------------------------------------------------------------
# Constants & Feature Keyword Lists
# ---------------------------------------------------------------------------

PRIMARY_HF_MODEL = "cardiffnlp/twitter-roberta-base-sentiment-latest"
FALLBACK_HF_MODEL = "distilbert-base-uncased-finetuned-sst-2-english"
MULTILINGUAL_HF_MODEL = "cardiffnlp/twitter-xlm-roberta-base-sentiment"
EMOTION_HF_MODEL = "j-hartmann/emotion-english-distilroberta-base"
EMOTION_LABELS = ["anger", "disgust", "fear", "joy", "neutral", "sadness", "surprise"]

# Common Romanized Hindi words used in Hinglish food delivery reviews
HINGLISH_MARKERS = {
    "bahut", "bohot", "acha", "accha", "achha", "bekar", "bekaar", "kharab",
    "paisa", "paise", "bhai", "nahi", "nhi", "ekdum", "bilkul", "bakwas",
    "mast", "ghatiya", "thanda", "garam", "der", "jaldi", "yaar", "kya",
    "hai", "tha", "thi", "the", "raha", "rahi", "hota", "karo", "mila",
    "aaya", "diya", "khana", "khaana", "bura", "sab", "lekin", "aur",
    "mera", "meri", "tum", "hum", "mein", "bhi", "mat", "zyada", "kam",
}
DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")

ASPECT_KEYWORDS: dict[str, list[str]] = {
    "delivery": ["delivery", "late", "delay", "rider", "partner", "time", "fast", "slow", "arrived"],
    "food quality": ["food", "taste", "cold", "fresh", "packaging", "quality", "stale", "portion"],
    "app experience": ["app", "crash", "bug", "slow", "login", "update", "payment", "interface", "glitch"],
    "customer support": ["support", "refund", "help", "complaint", "response", "agent", "chat"],
    "price": ["price", "expensive", "charges", "fees", "discount", "offer", "costly", "cheap"],
}

ASPECT_ORDER = list(ASPECT_KEYWORDS.keys())

# Precompiled regex for contrast-clause splitting inside mixed-opinion reviews
# (e.g., "food was great but delivery was late" -> two clauses).
CONTRAST_SPLIT_REGEX = re.compile(
    r"(?:,\s*|\s+)(?:but|however|although|though|yet)\s+|;\s*",
    flags=re.IGNORECASE,
)

# Words to ignore when computing top complaint keywords per app
COMPLAINT_STOP_EXTRAS = {
    "order", "ordered", "ordering", "get", "got", "one", "would", "could",
    "even", "also", "really", "very", "much", "still", "time", "visit",
    "swiggy", "zomato", "blinkit", "zepto", "bigbasket", "app", "delivery",
}

MIN_REVIEWS_FOR_FULL_CONFIDENCE = 50


def ensure_nltk_resources() -> None:
    """Download required NLTK corpora quietly if not already present."""
    required = [
        ("tokenizers/punkt", "punkt"),
        ("tokenizers/punkt_tab", "punkt_tab"),
        ("corpora/stopwords", "stopwords"),
        ("corpora/wordnet", "wordnet"),
        ("corpora/omw-1.4", "omw-1.4"),
    ]
    for resource_path, package_name in required:
        try:
            nltk.data.find(resource_path)
        except LookupError:
            nltk.download(package_name, quiet=True)


# Initialize NLTK helpers once
ensure_nltk_resources()
_STOP_WORDS = set(stopwords.words("english"))
_LEMMATIZER = WordNetLemmatizer()
_VADER = SentimentIntensityAnalyzer()


# ---------------------------------------------------------------------------
# 1. Preprocessing (Tokenize -> Lowercase -> Stopwords -> Lemmatize)
# ---------------------------------------------------------------------------

def preprocess_text_steps(text: str) -> dict[str, list[str]]:
    """
    Run classical NLP preprocessing and return intermediate steps
    (useful for teaching/viva demonstration in the Jupyter notebook).
    """
    tokens = nltk.word_tokenize(text or "")
    lowercased = [t.lower() for t in tokens if t.isalpha()]
    without_stopwords = [t for t in lowercased if t not in _STOP_WORDS]
    lemmatized = [_LEMMATIZER.lemmatize(t) for t in without_stopwords]
    return {
        "tokens": tokens,
        "lowercased_alpha": lowercased,
        "without_stopwords": without_stopwords,
        "lemmatized": lemmatized,
    }


def preprocess_text(text: str) -> str:
    """Return space-joined lemmatized tokens for keyword/frequency analysis."""
    return " ".join(preprocess_text_steps(text)["lemmatized"])


# ---------------------------------------------------------------------------
# 2. VADER Baseline
# ---------------------------------------------------------------------------

def analyze_vader(text: str) -> dict[str, Any]:
    """
    Score text using VADER (rule-based lexicon + intensity heuristics).
    Standard compound thresholds:
      compound >=  0.05 -> positive
      compound <= -0.05 -> negative
      otherwise         -> neutral
    """
    scores = _VADER.polarity_scores(text or "")
    compound = float(scores["compound"])
    if compound >= 0.05:
        label = "positive"
    elif compound <= -0.05:
        label = "negative"
    else:
        label = "neutral"
    return {
        "label": label,
        "compound": round(compound, 4),
        "pos": round(float(scores["pos"]), 4),
        "neu": round(float(scores["neu"]), 4),
        "neg": round(float(scores["neg"]), 4),
    }


# ---------------------------------------------------------------------------
# 3. Hugging Face Transformer Model (Batched with Fallback)
# ---------------------------------------------------------------------------

class HFSentimentModel:
    """
    Wrapper around Hugging Face sequence classification models.
    Tries `cardiffnlp/twitter-roberta-base-sentiment-latest` first and
    falls back to `distilbert-base-uncased-finetuned-sst-2-english` if needed.
    """

    def __init__(
        self,
        primary_model: str = PRIMARY_HF_MODEL,
        fallback_model: str = FALLBACK_HF_MODEL,
    ) -> None:
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.model_name = primary_model
        try:
            self.tokenizer = AutoTokenizer.from_pretrained(primary_model)
            self.model = AutoModelForSequenceClassification.from_pretrained(primary_model)
        except Exception:
            self.model_name = fallback_model
            self.tokenizer = AutoTokenizer.from_pretrained(fallback_model)
            self.model = AutoModelForSequenceClassification.from_pretrained(fallback_model)

        self.model.to(self.device)
        self.model.eval()
        self.id2label = {
            int(k): str(v).lower() for k, v in self.model.config.id2label.items()
        }

    def _map_probs_to_result(self, probs: np.ndarray) -> dict[str, Any]:
        """Convert class probabilities into label, confidence, and signed_score."""
        prob_by_label: dict[str, float] = {}
        for idx, prob in enumerate(probs):
            raw_lbl = self.id2label.get(idx, f"label_{idx}").lower()
            if "neg" in raw_lbl or raw_lbl == "label_0" and len(probs) == 3:
                prob_by_label["negative"] = float(prob)
            elif "neu" in raw_lbl or raw_lbl == "label_1" and len(probs) == 3:
                prob_by_label["neutral"] = float(prob)
            elif "pos" in raw_lbl or raw_lbl == "label_2" and len(probs) == 3:
                prob_by_label["positive"] = float(prob)

        p_pos = prob_by_label.get("positive", 0.0)
        p_neu = prob_by_label.get("neutral", 0.0)
        p_neg = prob_by_label.get("negative", 0.0)

        # Binary fallback model (SST-2) has no explicit neutral class:
        # treat low-confidence predictions near 0.5 as neutral.
        if "neutral" not in prob_by_label:
            max_p = max(p_pos, p_neg)
            if max_p < 0.60:
                label = "neutral"
                confidence = 1.0 - abs(p_pos - p_neg)
            elif p_pos >= p_neg:
                label = "positive"
                confidence = p_pos
            else:
                label = "negative"
                confidence = p_neg
        else:
            candidates = {"positive": p_pos, "neutral": p_neu, "negative": p_neg}
            label = max(candidates, key=candidates.get)
            confidence = candidates[label]

        # Continuous signed score in [-1, +1] used for feature & trend averages
        signed_score = p_pos - p_neg
        return {
            "label": label,
            "confidence": round(float(confidence), 4),
            "signed_score": round(float(signed_score), 4),
        }

    def predict_batch(self, texts: list[str], batch_size: int = 32) -> list[dict[str, Any]]:
        """
        Run batched inference. Identical texts are deduplicated first so
        repeated sentences or phrases are scored only once.
        """
        if not texts:
            return []

        unique_texts = list(dict.fromkeys(texts))
        unique_results: dict[str, dict[str, Any]] = {}

        with torch.no_grad():
            for start in range(0, len(unique_texts), batch_size):
                batch = unique_texts[start : start + batch_size]
                encoded = self.tokenizer(
                    batch,
                    padding=True,
                    truncation=True,
                    max_length=256,
                    return_tensors="pt",
                )
                encoded = {k: v.to(self.device) for k, v in encoded.items()}
                logits = self.model(**encoded).logits
                probs_batch = torch.softmax(logits, dim=-1).cpu().numpy()

                for txt, probs in zip(batch, probs_batch):
                    unique_results[txt] = self._map_probs_to_result(probs)

        return [unique_results[t] for t in texts]


_HF_MODEL_INSTANCE: HFSentimentModel | None = None


def get_hf_model() -> HFSentimentModel:
    """Lazy-load and reuse the Hugging Face model across requests."""
    global _HF_MODEL_INSTANCE
    if _HF_MODEL_INSTANCE is None:
        _HF_MODEL_INSTANCE = HFSentimentModel()
    return _HF_MODEL_INSTANCE


_MULTILINGUAL_MODEL_INSTANCE: HFSentimentModel | None = None


def get_multilingual_hf_model() -> HFSentimentModel:
    """Lazy-load `cardiffnlp/twitter-xlm-roberta-base-sentiment` for Hinglish/Hindi."""
    global _MULTILINGUAL_MODEL_INSTANCE
    if _MULTILINGUAL_MODEL_INSTANCE is None:
        _MULTILINGUAL_MODEL_INSTANCE = HFSentimentModel(
            primary_model=MULTILINGUAL_HF_MODEL,
            fallback_model=PRIMARY_HF_MODEL,
        )
    return _MULTILINGUAL_MODEL_INSTANCE


def detect_language(text: str) -> str:
    """
    Detect whether a review is Hinglish/Hindi or English using:
      1. Devanagari script detection
      2. Romanized Hindi vocabulary heuristic (>= 2 markers, or 1 marker + non-English langdetect)
      3. `langdetect` fallback for Hindi ('hi')
    Returns 'hinglish' or 'english'.
    """
    if not text or not text.strip():
        return "english"
    if DEVANAGARI_RE.search(text):
        return "hinglish"

    words = re.findall(r"[a-zA-Z]+", text.lower())
    marker_hits = sum(1 for w in words if w in HINGLISH_MARKERS)
    if marker_hits >= 2:
        return "hinglish"

    try:
        lang = langdetect_detect(text)
    except LangDetectException:
        lang = "en"

    if lang == "hi" or (marker_hits >= 1 and lang != "en"):
        return "hinglish"
    return "english"


def flag_low_quality_reviews(df: pd.DataFrame) -> pd.DataFrame:
    """
    Flag reviews as 'possibly low-quality' (never labeled 'fake') using simple,
    transparent heuristics:
      1. Very short text (<= 6 words or < 35 characters)
      2. Duplicated template text across different apps/users (ignoring app name)
      3. Excessive repeated words (same non-filler word >= 3 times)
      4. Excessive exclamation marks (>= 3 '!') or excessive ALL CAPS words
    """
    out = df.copy()
    if len(out) == 0:
        out["is_low_quality"] = 0
        out["quality_flag_reason"] = ""
        return out

    # Normalize text with app name masked so cross-app copy-paste templates are caught
    def _mask_app(row: pd.Series) -> str:
        txt = str(row["cleaned_text"]).lower()
        app_l = str(row["app_name"]).lower().strip()
        if app_l:
            txt = re.sub(rf"\b{re.escape(app_l)}\b", "<app>", txt)
        return re.sub(r"\s+", " ", txt).strip()

    masked_texts = out.apply(_mask_app, axis=1)
    masked_counts = masked_texts.value_counts().to_dict()

    filler_words = {"the", "and", "to", "is", "was", "a", "i", "it", "of", "in", "for", "on", "with"}
    flags: list[int] = []
    reasons: list[str] = []

    for idx, row in out.iterrows():
        orig = str(row.get("original_text", ""))
        cleaned = str(row.get("cleaned_text", ""))
        words = re.findall(r"[a-zA-Z]+", cleaned.lower())
        row_reasons: list[str] = []

        if len(words) <= 6 or len(cleaned) < 35:
            row_reasons.append("very short text")

        if masked_counts.get(masked_texts.loc[idx], 0) > 1:
            row_reasons.append("duplicated text pattern")

        word_freq = Counter(w for w in words if w not in filler_words and len(w) > 2)
        if any(cnt >= 3 for cnt in word_freq.values()):
            row_reasons.append("excessive repeated words")

        caps_words = [w for w in orig.split() if len(w) >= 3 and w.isupper() and w.isalpha()]
        if orig.count("!") >= 3 or len(caps_words) >= 3:
            row_reasons.append("excessive exclamation/caps")

        if row_reasons:
            flags.append(1)
            reasons.append("possibly low-quality: " + ", ".join(row_reasons))
        else:
            flags.append(0)
            reasons.append("")

    out["is_low_quality"] = flags
    out["quality_flag_reason"] = reasons
    return out


class HFEmotionModel:
    """
    Wrapper around `j-hartmann/emotion-english-distilroberta-base` predicting
    7 emotions: anger, disgust, fear, joy, neutral, sadness, surprise.
    """

    def __init__(self, model_name: str = EMOTION_HF_MODEL) -> None:
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.model_name = model_name
        self.tokenizer = AutoTokenizer.from_pretrained(model_name)
        self.model = AutoModelForSequenceClassification.from_pretrained(model_name)
        self.model.to(self.device)
        self.model.eval()
        self.id2label = {
            int(k): str(v).lower() for k, v in self.model.config.id2label.items()
        }

    def predict_batch(self, texts: list[str], batch_size: int = 32) -> list[dict[str, Any]]:
        """Run batched emotion detection with automatic deduplication."""
        if not texts:
            return []

        unique_texts = list(dict.fromkeys(texts))
        unique_results: dict[str, dict[str, Any]] = {}

        with torch.no_grad():
            for start in range(0, len(unique_texts), batch_size):
                batch = unique_texts[start : start + batch_size]
                encoded = self.tokenizer(
                    batch,
                    padding=True,
                    truncation=True,
                    max_length=256,
                    return_tensors="pt",
                )
                encoded = {k: v.to(self.device) for k, v in encoded.items()}
                logits = self.model(**encoded).logits
                probs_batch = torch.softmax(logits, dim=-1).cpu().numpy()

                for txt, probs in zip(batch, probs_batch):
                    scores = {
                        self.id2label.get(i, f"label_{i}"): round(float(p), 4)
                        for i, p in enumerate(probs)
                    }
                    top_label = max(scores, key=scores.get)
                    unique_results[txt] = {
                        "label": top_label,
                        "confidence": scores[top_label],
                        "scores": scores,
                    }

        return [unique_results[t] for t in texts]


_EMOTION_MODEL_INSTANCE: HFEmotionModel | None = None


def get_emotion_model() -> HFEmotionModel:
    """Lazy-load and reuse the emotion detection model across requests."""
    global _EMOTION_MODEL_INSTANCE
    if _EMOTION_MODEL_INSTANCE is None:
        _EMOTION_MODEL_INSTANCE = HFEmotionModel()
    return _EMOTION_MODEL_INSTANCE


# ---------------------------------------------------------------------------
# 4. Aspect-Based Sentiment Analysis
# ---------------------------------------------------------------------------

def split_into_clauses(text: str) -> list[str]:
    """
    Split a review into sentences, and further split mixed-opinion sentences
    at contrast conjunctions (e.g., 'but', 'however', 'although', 'yet').
    This ensures 'food was great but delivery was late' scores food quality
    positively and delivery negatively instead of mixing them together.
    """
    if not text:
        return []
    sentences = nltk.sent_tokenize(text)
    clauses: list[str] = []
    for sent in sentences:
        parts = CONTRAST_SPLIT_REGEX.split(sent)
        for part in parts:
            cleaned = part.strip(" ,;.-")
            if cleaned:
                clauses.append(cleaned)
    return clauses


def detect_aspects_in_clause(clause: str) -> list[str]:
    """Return all aspects whose keyword list matches a whole word in `clause`."""
    clause_lower = clause.lower()
    matched: list[str] = []
    for aspect, keywords in ASPECT_KEYWORDS.items():
        for kw in keywords:
            if re.search(rf"\b{re.escape(kw)}\b", clause_lower):
                matched.append(aspect)
                break
    return matched


def extract_aspect_clauses(review_rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    Collect `(review_id, app_name, aspect, sentence_text)` entries for all
    reviews so we can run Hugging Face sentiment in a single fast batch.
    """
    entries: list[dict[str, Any]] = []
    for row in review_rows:
        clauses = split_into_clauses(row["cleaned_text"])
        for clause in clauses:
            matched_aspects = detect_aspects_in_clause(clause)
            for aspect in matched_aspects:
                entries.append(
                    {
                        "review_id": int(row["id"]),
                        "app_name": row["app_name"],
                        "aspect": aspect,
                        "sentence_text": clause,
                    }
                )
    return entries


# ---------------------------------------------------------------------------
# 5. Full Pipeline Orchestration & SQLite Caching
# ---------------------------------------------------------------------------

def run_or_load_pipeline(
    csv_path: Path = DEFAULT_REVIEWS_CSV,
    db_path: Path = DB_PATH,
    force_recompute: bool = False,
    progress_callback: Any = None,
) -> tuple[pd.DataFrame, pd.DataFrame, dict[str, Any]]:
    """
    Ensure the dataset is loaded, analyzed with VADER + Hugging Face + Aspects,
    and cached in SQLite. Returns `(reviews_df, aspects_df, meta_info)`.
    """
    def _report(pct: int, msg: str) -> None:
        if callable(progress_callback):
            progress_callback(pct, msg)

    _report(10, "Loading and cleaning CSV reviews...")
    cleaned_df, clean_stats = load_and_clean_reviews(csv_path=csv_path)
    create_labeled_sample(cleaned_df)
    dataset_hash = _sha256_file(csv_path)

    if not force_recompute and is_cache_valid(dataset_hash, db_path=db_path):
        _report(100, "Loaded cached analysis from SQLite.")
        reviews_df = load_cached_reviews(db_path=db_path)
        aspects_df = load_cached_aspects(db_path=db_path)
        meta = {
            "dataset_sha256": dataset_hash,
            "is_sample_data": get_metadata("is_sample_data", "True", db_path) == "True",
            "hf_model_name": get_metadata("hf_model_name", PRIMARY_HF_MODEL, db_path),
            "raw_count": int(get_metadata("raw_count", str(len(reviews_df)), db_path)),
            "cleaned_count": len(reviews_df),
            "loaded_from_cache": True,
        }
        return reviews_df, aspects_df, meta

    # 1. Classical preprocessing tokens
    _report(25, "Tokenizing & lemmatizing text (NLTK)...")
    cleaned_df["preprocessed_tokens"] = cleaned_df["cleaned_text"].apply(preprocess_text)

    # 2. VADER baseline
    _report(40, "Running VADER baseline sentiment...")
    vader_results = [analyze_vader(t) for t in cleaned_df["cleaned_text"].tolist()]
    cleaned_df["vader_label"] = [r["label"] for r in vader_results]
    cleaned_df["vader_compound"] = [r["compound"] for r in vader_results]

    # 3. Hugging Face main model (batched)
    _report(50, "Running Hugging Face sentiment model...")
    hf_model = get_hf_model()
    hf_results = hf_model.predict_batch(cleaned_df["cleaned_text"].tolist(), batch_size=32)
    cleaned_df["hf_label"] = [r["label"] for r in hf_results]
    cleaned_df["hf_confidence"] = [r["confidence"] for r in hf_results]
    cleaned_df["hf_signed_score"] = [r["signed_score"] for r in hf_results]

    # 4. Emotion detection model (batched)
    _report(65, "Detecting customer emotions (DistilRoBERTa)...")
    emotion_model = get_emotion_model()
    emotion_results = emotion_model.predict_batch(cleaned_df["cleaned_text"].tolist(), batch_size=32)
    cleaned_df["emotion_label"] = [r["label"] for r in emotion_results]
    cleaned_df["emotion_confidence"] = [r["confidence"] for r in emotion_results]

    # 5. Hinglish/Hindi detection & multilingual model inference
    _report(75, "Detecting Hinglish/Hindi reviews & running multilingual model...")
    cleaned_df["language"] = cleaned_df["cleaned_text"].apply(detect_language)
    cleaned_df["multilingual_label"] = ""
    cleaned_df["multilingual_confidence"] = 0.0
    hinglish_mask = cleaned_df["language"] == "hinglish"
    if hinglish_mask.any():
        multi_model = get_multilingual_hf_model()
        hinglish_texts = cleaned_df.loc[hinglish_mask, "cleaned_text"].tolist()
        multi_preds = multi_model.predict_batch(hinglish_texts, batch_size=32)
        cleaned_df.loc[hinglish_mask, "multilingual_label"] = [p["label"] for p in multi_preds]
        cleaned_df.loc[hinglish_mask, "multilingual_confidence"] = [p["confidence"] for p in multi_preds]

    # 6. Flag possibly low-quality reviews (never labeled 'fake')
    _report(78, "Checking review quality heuristics...")
    cleaned_df = flag_low_quality_reviews(cleaned_df)

    # Rename review_id -> id for database schema
    reviews_to_save = cleaned_df.rename(columns={"review_id": "id"}).copy()

    # 5. Aspect-based sentiment & emotion analysis on feature-mentioning clauses
    _report(82, "Running aspect-based sentiment & emotion analysis...")
    clause_entries = extract_aspect_clauses(reviews_to_save.to_dict(orient="records"))
    if clause_entries:
        clause_texts = [c["sentence_text"] for c in clause_entries]
        clause_preds = hf_model.predict_batch(clause_texts, batch_size=32)
        clause_emotions = emotion_model.predict_batch(clause_texts, batch_size=32)
        for entry, pred, emo in zip(clause_entries, clause_preds, clause_emotions):
            entry["sentiment_label"] = pred["label"]
            entry["sentiment_score"] = pred["signed_score"]
            entry["confidence"] = pred["confidence"]
            entry["emotion_label"] = emo["label"]
        aspects_df = pd.DataFrame(clause_entries)
    else:
        aspects_df = pd.DataFrame(
            columns=[
                "review_id",
                "app_name",
                "aspect",
                "sentence_text",
                "sentiment_label",
                "sentiment_score",
                "confidence",
                "emotion_label",
            ]
        )

    meta_to_save = {
        "dataset_sha256": dataset_hash,
        "pipeline_schema_version": PIPELINE_SCHEMA_VERSION,
        "is_sample_data": str(clean_stats["is_sample_data"]),
        "hf_model_name": hf_model.model_name,
        "emotion_model_name": emotion_model.model_name,
        "raw_count": str(clean_stats["raw_count"]),
        "cleaned_count": str(clean_stats["cleaned_count"]),
        "duplicates_removed": str(clean_stats["duplicates_removed"]),
    }
    _report(95, "Saving results to SQLite cache...")
    save_pipeline_results(reviews_to_save, aspects_df, meta_to_save, db_path=db_path)
    _report(100, "Analysis complete!")

    meta_out = {
        **clean_stats,
        "dataset_sha256": dataset_hash,
        "hf_model_name": hf_model.model_name,
        "loaded_from_cache": False,
    }
    return load_cached_reviews(db_path=db_path), load_cached_aspects(db_path=db_path), meta_out


# ---------------------------------------------------------------------------
# 6. Aggregation, Ranking Formula & Single-Review Live Analysis
# ---------------------------------------------------------------------------

RANKING_FORMULA_TEXT = (
    "Final Score = (0.6 * (%Positive - %Negative) + 0.4 * AvgFeatureScore) "
    "* min(1.0, ReviewCount / 50)"
)


def compute_app_summaries(reviews_df: pd.DataFrame) -> list[dict[str, Any]]:
    """Aggregate sentiment percentages, counts, and star ratings per app."""
    summaries: list[dict[str, Any]] = []
    for app_name, grp in reviews_df.groupby("app_name"):
        total = int(len(grp))
        pos_pct = round(float((grp["hf_label"] == "positive").mean() * 100), 1)
        neu_pct = round(float((grp["hf_label"] == "neutral").mean() * 100), 1)
        neg_pct = round(float((grp["hf_label"] == "negative").mean() * 100), 1)
        avg_sentiment = round(float(grp["hf_signed_score"].mean()), 3)
        avg_rating = round(float(grp["rating"].mean()), 2)

        summaries.append(
            {
                "app_name": app_name,
                "total_reviews": total,
                "low_sample_warning": total < MIN_REVIEWS_FOR_FULL_CONFIDENCE,
                "positive_pct": pos_pct,
                "neutral_pct": neu_pct,
                "negative_pct": neg_pct,
                "avg_sentiment_score": avg_sentiment,
                "avg_star_rating": avg_rating,
            }
        )
    summaries.sort(key=lambda x: x["avg_sentiment_score"], reverse=True)
    return summaries


def compute_feature_breakdown(
    app_name: str,
    aspects_df: pd.DataFrame,
) -> dict[str, dict[str, Any]]:
    """Compute per-feature score (scaled -100..+100 and -1..+1) and mention count."""
    app_aspects = aspects_df[aspects_df["app_name"].str.lower() == app_name.lower()]
    breakdown: dict[str, dict[str, Any]] = {}
    for aspect in ASPECT_ORDER:
        sub = app_aspects[app_aspects["aspect"] == aspect]
        mentions = int(len(sub))
        if mentions > 0:
            mean_signed = float(sub["sentiment_score"].mean())
            pos_count = int((sub["sentiment_label"] == "positive").sum())
            neg_count = int((sub["sentiment_label"] == "negative").sum())
            neu_count = int((sub["sentiment_label"] == "neutral").sum())
            if "emotion_label" in sub.columns:
                emo_counts = sub["emotion_label"].value_counts().to_dict()
                # Prefer non-neutral emotion if meaningful, otherwise top emotion
                non_neu = {k: v for k, v in emo_counts.items() if k != "neutral"}
                dominant_emotion = (
                    max(non_neu, key=non_neu.get)
                    if non_neu
                    else max(emo_counts, key=emo_counts.get)
                )
            else:
                dominant_emotion = "neutral"
        else:
            mean_signed = 0.0
            pos_count = neg_count = neu_count = 0
            dominant_emotion = "neutral"

        breakdown[aspect] = {
            "aspect": aspect,
            "mentions": mentions,
            "avg_score": round(mean_signed, 3),
            "score_100": round(mean_signed * 100, 1),
            "positive_mentions": pos_count,
            "neutral_mentions": neu_count,
            "negative_mentions": neg_count,
            "dominant_emotion": dominant_emotion,
        }
    return breakdown


def compute_emotion_breakdown(
    reviews_df: pd.DataFrame,
    app_name: str,
) -> list[dict[str, Any]]:
    """Compute counts and percentages across all 7 emotions for a given app."""
    app_df = reviews_df[reviews_df["app_name"].str.lower() == app_name.lower()]
    total = int(len(app_df))
    if total == 0 or "emotion_label" not in app_df.columns:
        return [{"emotion": e, "count": 0, "pct": 0.0} for e in EMOTION_LABELS]

    counts = app_df["emotion_label"].value_counts().to_dict()
    result = [
        {
            "emotion": emo,
            "count": int(counts.get(emo, 0)),
            "pct": round(float(counts.get(emo, 0) / total * 100), 1),
        }
        for emo in EMOTION_LABELS
    ]
    result.sort(key=lambda x: x["count"], reverse=True)
    return result


def compute_ranking(
    reviews_df: pd.DataFrame,
    aspects_df: pd.DataFrame,
) -> list[dict[str, Any]]:
    """
    Compute final ranking per app.

    Exact Formula (documented here and shown in the UI):
      1. net_sentiment = positive_pct - negative_pct       (range: -100 to +100)
      2. avg_feature_score = mean(feature.score_100 for mentioned features)
                                                            (range: -100 to +100)
      3. raw_score = 0.6 * net_sentiment + 0.4 * avg_feature_score
      4. confidence_penalty = min(1.0, total_reviews / 50.0)
         (Apps with fewer than 50 reviews are scaled down proportionally so
          a lucky handful of reviews cannot unfairly beat a well-tested app.)
      5. final_score = round(raw_score * confidence_penalty, 2)
    """
    summaries = compute_app_summaries(reviews_df)
    ranked: list[dict[str, Any]] = []

    for item in summaries:
        app_name = item["app_name"]
        total = item["total_reviews"]
        net_sentiment = item["positive_pct"] - item["negative_pct"]

        features = compute_feature_breakdown(app_name, aspects_df)
        mentioned_scores = [
            f["score_100"] for f in features.values() if f["mentions"] > 0
        ]
        avg_feature_score = (
            float(np.mean(mentioned_scores)) if mentioned_scores else 0.0
        )

        raw_score = 0.6 * net_sentiment + 0.4 * avg_feature_score
        confidence_factor = min(1.0, total / float(MIN_REVIEWS_FOR_FULL_CONFIDENCE))
        final_score = round(raw_score * confidence_factor, 2)

        # Pick top 2 strongest & weakest features to build a plain-English explanation
        sorted_feats = sorted(
            [f for f in features.values() if f["mentions"] > 0],
            key=lambda f: f["score_100"],
            reverse=True,
        )

        ranked.append(
            {
                **item,
                "net_sentiment": round(net_sentiment, 1),
                "avg_feature_score": round(avg_feature_score, 1),
                "confidence_factor": round(confidence_factor, 2),
                "final_score": final_score,
                "feature_scores": {k: v["score_100"] for k, v in features.items()},
                "_sorted_feats": sorted_feats,
            }
        )

    ranked.sort(key=lambda x: x["final_score"], reverse=True)

    for idx, entry in enumerate(ranked, start=1):
        entry["rank"] = idx
        feats = entry.pop("_sorted_feats")
        if idx == 1 and len(feats) >= 2:
            f1, f2 = feats[0], feats[1]
            reason = (
                f"Ranks #{idx} mainly because of strong {f1['aspect']} ({f1['score_100']:+.1f}) "
                f"and {f2['aspect']} ({f2['score_100']:+.1f}) scores, with "
                f"{entry['positive_pct']}% positive reviews."
            )
        elif len(feats) >= 2:
            best_f = feats[0]
            worst_f = feats[-1]
            reason = (
                f"Ranks #{idx} with {best_f['aspect']} as its strongest area ({best_f['score_100']:+.1f}), "
                f"held back by {worst_f['aspect']} ({worst_f['score_100']:+.1f})."
            )
        else:
            reason = (
                f"Ranks #{idx} based on {entry['positive_pct']}% positive vs "
                f"{entry['negative_pct']}% negative reviews."
            )

        if entry["low_sample_warning"]:
            reason += (
                f" Note: confidence penalty applied ({entry['total_reviews']} reviews < 50)."
            )
        entry["reason"] = reason

    return ranked


def extract_complaint_keywords(
    reviews_df: pd.DataFrame,
    app_name: str,
    top_n: int = 12,
) -> list[dict[str, Any]]:
    """Find most frequent lemmatized words in negative reviews for a given app."""
    neg_rows = reviews_df[
        (reviews_df["app_name"].str.lower() == app_name.lower())
        & (reviews_df["hf_label"] == "negative")
    ]
    counter: Counter[str] = Counter()
    for token_str in neg_rows["preprocessed_tokens"].tolist():
        for tok in str(token_str).split():
            if len(tok) > 2 and tok not in COMPLAINT_STOP_EXTRAS:
                counter[tok] += 1
    return [{"word": w, "count": c} for w, c in counter.most_common(top_n)]


def extract_complaint_topics(
    reviews_df: pd.DataFrame,
    app_name: str,
    max_topics: int = 4,
) -> list[dict[str, Any]]:
    """
    Cluster negative reviews for an app into complaint themes using
    TF-IDF + KMeans. Each theme returns a readable short label, top keywords,
    review count, 3 example reviews, and the full list of reviews in that cluster.
    """
    neg_rows = reviews_df[
        (reviews_df["app_name"].str.lower() == app_name.lower())
        & (reviews_df["hf_label"] == "negative")
    ].copy()

    if len(neg_rows) == 0:
        return []

    def _serialize(row: pd.Series) -> dict[str, Any]:
        return {
            "id": int(row["id"]),
            "text": row["original_text"],
            "rating": int(row["rating"]),
            "date": row["date"],
            "emotion_label": str(row.get("emotion_label", "neutral")),
        }

    # If very few negative reviews exist, group them into one theme cleanly
    if len(neg_rows) < 4:
        all_revs = [_serialize(r) for _, r in neg_rows.iterrows()]
        return [
            {
                "topic_id": 0,
                "label": "General Complaints",
                "keywords": [k["word"] for k in extract_complaint_keywords(reviews_df, app_name, top_n=4)],
                "review_count": len(all_revs),
                "example_reviews": all_revs[:3],
                "all_reviews": all_revs,
            }
        ]

    # Filter generic filler words from preprocessed tokens before clustering
    app_lower = app_name.lower()
    docs = [
        " ".join(
            w for w in str(tok_str).split()
            if w != app_lower and w not in COMPLAINT_STOP_EXTRAS and len(w) > 2
        )
        for tok_str in neg_rows["preprocessed_tokens"].tolist()
    ]
    # Fallback to cleaned_text if any document became empty after stopword filtering
    docs = [d if d.strip() else str(c).lower() for d, c in zip(docs, neg_rows["cleaned_text"].tolist())]

    n_clusters = min(max_topics, max(2, len(neg_rows) // 8))
    vectorizer = TfidfVectorizer(max_features=300, ngram_range=(1, 2))
    tfidf_matrix = vectorizer.fit_transform(docs)
    feature_names = vectorizer.get_feature_names_out()

    if tfidf_matrix.shape[1] < 2 or n_clusters >= tfidf_matrix.shape[0]:
        all_revs = [_serialize(r) for _, r in neg_rows.iterrows()]
        return [
            {
                "topic_id": 0,
                "label": "General Complaints",
                "keywords": list(feature_names[:4]),
                "review_count": len(all_revs),
                "example_reviews": all_revs[:3],
                "all_reviews": all_revs,
            }
        ]

    kmeans = KMeans(n_clusters=n_clusters, random_state=42, n_init=10)
    neg_rows["cluster"] = kmeans.fit_predict(tfidf_matrix)

    topics: list[dict[str, Any]] = []
    centroids = kmeans.cluster_centers_
    for cluster_id in range(n_clusters):
        cluster_df = neg_rows[neg_rows["cluster"] == cluster_id]
        if len(cluster_df) == 0:
            continue
        top_indices = centroids[cluster_id].argsort()[::-1][:4]
        top_words = [str(feature_names[i]) for i in top_indices if centroids[cluster_id][i] > 0]
        if not top_words:
            top_words = ["service", "issue"]

        # Readable 2-3 keyword theme label (e.g., "Crash & Payment / Bug")
        label_words = [w.title() for w in top_words[:3]]
        theme_label = " · ".join(label_words)

        all_revs = [_serialize(r) for _, r in cluster_df.iterrows()]
        topics.append(
            {
                "topic_id": int(cluster_id),
                "label": theme_label,
                "keywords": top_words,
                "review_count": len(all_revs),
                "example_reviews": all_revs[:3],
                "all_reviews": all_revs,
            }
        )

    topics.sort(key=lambda t: t["review_count"], reverse=True)
    return topics


def compute_monthly_trend_with_spikes(
    reviews_df: pd.DataFrame,
    app_name: str,
    std_multiplier: float = 1.5,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Compute monthly sentiment trend per app and flag sentiment spike alerts
    where negative_pct > mean + 1.5 * std across months.
    For each flagged month, extract top complaint words in that month.
    """
    app_reviews = reviews_df[reviews_df["app_name"].str.lower() == app_name.lower()].copy()
    if len(app_reviews) == 0:
        return [], {"mean_negative_pct": 0.0, "std_negative_pct": 0.0, "threshold_pct": 0.0, "alerts": []}

    app_reviews["month"] = app_reviews["date"].str.slice(0, 7)
    app_lower = app_name.lower()

    trend: list[dict[str, Any]] = []
    for month, grp in app_reviews.groupby("month"):
        trend.append(
            {
                "month": month,
                "review_count": int(len(grp)),
                "positive_pct": round(float((grp["hf_label"] == "positive").mean() * 100), 1),
                "neutral_pct": round(float((grp["hf_label"] == "neutral").mean() * 100), 1),
                "negative_pct": round(float((grp["hf_label"] == "negative").mean() * 100), 1),
                "avg_sentiment_score": round(float(grp["hf_signed_score"].mean()), 3),
                "is_spike": False,
            }
        )
    trend.sort(key=lambda x: x["month"])

    neg_series = [m["negative_pct"] for m in trend]
    mean_neg = float(np.mean(neg_series))
    std_neg = float(np.std(neg_series, ddof=0))
    threshold = mean_neg + std_multiplier * std_neg

    alerts: list[dict[str, Any]] = []
    if len(trend) >= 3 and std_neg > 0:
        for entry in trend:
            if entry["negative_pct"] > threshold:
                entry["is_spike"] = True
                month_neg = app_reviews[
                    (app_reviews["month"] == entry["month"])
                    & (app_reviews["hf_label"] == "negative")
                ]
                counter: Counter[str] = Counter()
                for tok_str in month_neg["preprocessed_tokens"].tolist():
                    for tok in str(tok_str).split():
                        if len(tok) > 2 and tok != app_lower and tok not in COMPLAINT_STOP_EXTRAS:
                            counter[tok] += 1
                top_words = [{"word": w, "count": c} for w, c in counter.most_common(6)]
                alerts.append(
                    {
                        "month": entry["month"],
                        "negative_pct": entry["negative_pct"],
                        "review_count": entry["review_count"],
                        "delta_above_avg": round(entry["negative_pct"] - mean_neg, 1),
                        "top_complaint_words": top_words,
                    }
                )

    spike_meta = {
        "mean_negative_pct": round(mean_neg, 1),
        "std_negative_pct": round(std_neg, 1),
        "threshold_pct": round(threshold, 1),
        "alerts": alerts,
    }
    return trend, spike_meta


def compute_rating_mismatches(
    reviews_df: pd.DataFrame,
    limit: int = 50,
) -> dict[str, Any]:
    """
    Find reviews where the star rating and predicted sentiment strongly disagree
    (e.g., 4-5 stars with negative text, or 1-2 stars with positive text) and
    calculate overall star-rating label reliability across the dataset.
    """
    total = int(len(reviews_df))
    if total == 0:
        return {
            "total_reviews": 0,
            "strong_mismatch_count": 0,
            "strong_mismatch_pct": 0.0,
            "exact_agreement_pct": 0.0,
            "reliability_summary": "No reviews available.",
            "mismatches": [],
        }

    def _approx(r: int) -> str:
        return "positive" if r >= 4 else ("negative" if r <= 2 else "neutral")

    approx_labels = reviews_df["rating"].astype(int).apply(_approx)
    exact_agree = int((approx_labels == reviews_df["hf_label"]).sum())
    exact_agree_pct = round(float(exact_agree / total * 100), 1)

    high_star_neg = (reviews_df["rating"] >= 4) & (reviews_df["hf_label"] == "negative")
    low_star_pos = (reviews_df["rating"] <= 2) & (reviews_df["hf_label"] == "positive")
    mismatch_df = reviews_df[high_star_neg | low_star_pos].copy()
    mismatch_df = mismatch_df.sort_values(by="hf_confidence", ascending=False)

    strong_count = int(len(mismatch_df))
    strong_pct = round(float(strong_count / total * 100), 1)

    rows: list[dict[str, Any]] = []
    for _, r in mismatch_df.head(limit).iterrows():
        m_type = (
            "High Rating / Negative Text"
            if int(r["rating"]) >= 4
            else "Low Rating / Positive Text"
        )
        rows.append(
            {
                "id": int(r["id"]),
                "app_name": r["app_name"],
                "rating": int(r["rating"]),
                "predicted_sentiment": r["hf_label"],
                "confidence": round(float(r["hf_confidence"]), 3),
                "mismatch_type": m_type,
                "text": r["original_text"],
                "date": r["date"],
            }
        )

    reliability_summary = (
        f"Star ratings match predicted text sentiment in {exact_agree_pct}% of {total} reviews, "
        f"while {strong_count} reviews ({strong_pct}%) strongly disagree (4–5★ with negative text "
        f"or 1–2★ with positive text). This shows star ratings are only approximate labels."
    )

    return {
        "total_reviews": total,
        "strong_mismatch_count": strong_count,
        "strong_mismatch_pct": strong_pct,
        "exact_agreement_pct": exact_agree_pct,
        "reliability_summary": reliability_summary,
        "mismatches": rows,
    }


def analyze_single_review(text: str, db_path: Path = DB_PATH) -> dict[str, Any]:
    """
    Analyze any user-entered review on the Try-It page / `POST /analyze`.
    Returns Hugging Face result, Emotion Detection result, VADER baseline for
    comparison, preprocessing tokens, and per-feature sentiment + emotion.
    """
    cleaned = " ".join(text.strip().split())
    text_hash = hashlib.sha256(f"v3:{cleaned}".encode("utf-8")).hexdigest()

    with get_connection(db_path) as conn:
        cached = conn.execute(
            "SELECT payload_json FROM live_analysis_cache WHERE text_hash = ?",
            (text_hash,),
        ).fetchone()
        if cached:
            return json.loads(cached["payload_json"])

    hf_model = get_hf_model()
    emotion_model = get_emotion_model()
    language = detect_language(cleaned)
    hf_pred = hf_model.predict_batch([cleaned])[0]
    emo_pred = emotion_model.predict_batch([cleaned])[0]
    vader_pred = analyze_vader(cleaned)
    tokens = preprocess_text_steps(cleaned)["lemmatized"]

    multilingual_result = None
    if language == "hinglish":
        multi_model = get_multilingual_hf_model()
        multi_pred = multi_model.predict_batch([cleaned])[0]
        multilingual_result = {
            "model_used": multi_model.model_name,
            "sentiment": multi_pred["label"],
            "confidence": multi_pred["confidence"],
            "signed_score": multi_pred["signed_score"],
        }

    # Detect features per clause
    clauses = split_into_clauses(cleaned)
    aspect_hits: dict[str, list[str]] = {}
    for clause in clauses:
        for aspect in detect_aspects_in_clause(clause):
            aspect_hits.setdefault(aspect, []).append(clause)

    detected_features: list[dict[str, Any]] = []
    if aspect_hits:
        all_aspect_clauses = [c for clist in aspect_hits.values() for c in clist]
        clause_preds = hf_model.predict_batch(all_aspect_clauses)
        clause_emos = emotion_model.predict_batch(all_aspect_clauses)
        idx = 0
        for aspect, clist in aspect_hits.items():
            preds_for_aspect = clause_preds[idx : idx + len(clist)]
            emos_for_aspect = clause_emos[idx : idx + len(clist)]
            idx += len(clist)
            avg_score = float(np.mean([p["signed_score"] for p in preds_for_aspect]))
            avg_conf = float(np.mean([p["confidence"] for p in preds_for_aspect]))
            if avg_score >= 0.15:
                lbl = "positive"
            elif avg_score <= -0.15:
                lbl = "negative"
            else:
                lbl = "neutral"
            detected_features.append(
                {
                    "feature": aspect,
                    "sentiment": lbl,
                    "score": round(avg_score, 3),
                    "confidence": round(avg_conf, 3),
                    "dominant_emotion": emos_for_aspect[0]["label"],
                    "matched_clauses": clist,
                }
            )

    result = {
        "input_text": text,
        "cleaned_text": cleaned,
        "language_detected": language,
        "model_used": hf_model.model_name,
        "emotion_model_used": emotion_model.model_name,
        "sentiment": hf_pred["label"],
        "confidence": hf_pred["confidence"],
        "signed_score": hf_pred["signed_score"],
        "multilingual_sentiment": multilingual_result,
        "emotion": emo_pred,
        "vader": vader_pred,
        "models_agree": hf_pred["label"] == vader_pred["label"],
        "detected_features": detected_features,
        "lemmatized_tokens": tokens[:25],
    }

    with get_connection(db_path) as conn:
        conn.execute(
            "INSERT OR REPLACE INTO live_analysis_cache (text_hash, payload_json) VALUES (?, ?)",
            (text_hash, json.dumps(result)),
        )

    return result
