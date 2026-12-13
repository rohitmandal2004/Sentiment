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
import logging
import re
import time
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

from backend.aggregation.stats import (
    DateRangeMismatchError,
    bayesian_shrinkage_interval,
    check_date_range_overlap,
    compare_score_intervals,
    ensure_single_dataset_scope,
    load_aggregation_config,
    wilson_score_interval,
)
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

PROJECT_ROOT = Path(__file__).resolve().parent.parent
FOOD_DELIVERY_CONFIG_PATH = PROJECT_ROOT / "config" / "food_delivery.json"


def load_food_delivery_config(config_path: Path = FOOD_DELIVERY_CONFIG_PATH) -> dict[str, Any]:
    """Load the single fixed Indian food-delivery domain configuration."""
    if config_path.exists():
        return json.loads(config_path.read_text(encoding="utf-8"))
    return {}


_FOOD_CFG = load_food_delivery_config()

# Common Romanized Hindi words used in Hinglish food delivery reviews
HINGLISH_MARKERS = {
    "bahut", "bohot", "bahot", "acha", "accha", "achha", "bekar", "bekaar", "kharab",
    "paisa", "paise", "bhai", "nahi", "nhi", "ekdum", "bilkul", "bakwas",
    "mast", "ghatiya", "thanda", "garam", "der", "jaldi", "yaar", "kya",
    "hai", "tha", "thi", "the", "raha", "rahi", "hota", "karo", "mila",
    "aaya", "diya", "khana", "khaana", "bura", "sab", "lekin", "aur",
    "mera", "meri", "tum", "hum", "mein", "bhi", "mat", "zyada", "kam",
    "swaad", "mehnga", "sasta", "galat", "wapas", "gir", "gaya",
}
HINGLISH_SPELL_MAP: dict[str, str] = _FOOD_CFG.get("hinglish_normalizations") or {}
DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")

# Build fixed 9-aspect taxonomy & responsibility mapping from config/food_delivery.json
ASPECT_KEYWORDS: dict[str, list[str]] = {}
ASPECT_PHRASES: dict[str, list[str]] = {}
ASPECT_LABELS: dict[str, str] = {}
ASPECT_DEFAULT_PARTY: dict[str, str] = {}

for _asp_key, _asp_def in (_FOOD_CFG.get("aspects") or {}).items():
    _phrases = [str(p).lower().strip() for p in _asp_def.get("phrases", []) if str(p).strip()]
    _kw = [str(k).lower().strip() for k in _asp_def.get("keywords", []) if str(k).strip()]
    ASPECT_PHRASES[_asp_key] = _phrases
    ASPECT_KEYWORDS[_asp_key] = list(dict.fromkeys(_phrases + _kw))
    ASPECT_LABELS[_asp_key] = str(_asp_def.get("label") or _asp_key.replace("_", " ").title())
    ASPECT_DEFAULT_PARTY[_asp_key] = str(_asp_def.get("default_party", "platform"))

ASPECT_ORDER = list(ASPECT_KEYWORDS.keys())
PLATFORM_ASPECTS = {k for k, p in ASPECT_DEFAULT_PARTY.items() if p == "platform"}
_APP_TYPES_CFG: dict[str, dict[str, Any]] = _FOOD_CFG.get("app_types") or {}


def resolve_app_type(app_name: str) -> tuple[str, str]:
    """Return `(app_type_key, label)` such as `('restaurant_delivery', 'Restaurant Delivery')`."""
    target = (app_name or "").strip().lower()
    for type_key, info in _APP_TYPES_CFG.items():
        if target in {str(a).strip().lower() for a in info.get("apps", [])}:
            return type_key, str(info.get("label") or type_key)
    return "restaurant_delivery", "Restaurant Delivery"
RESPONSIBLE_PARTIES = ("platform", "delivery_partner", "restaurant")
PARTY_DISPLAY_LABELS = {
    "platform": "Platform (App, Support, Fees & Offers)",
    "delivery_partner": "Delivery Partner (Rider)",
    "restaurant": "Restaurant (Food, Packaging & Accuracy)",
}
_PARTY_OVERRIDES: dict[str, list[str]] = _FOOD_CFG.get("party_override_rules") or {}

# High-precision explicit entity attribution overrides checked before keyword overrides
_EXPLICIT_PARTY_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        "platform",
        re.compile(
            r"\b(?:the app charged|app charged|charged me twice|double charge|"
            r"platform fee|convenience fee|surge fee|hidden charges|promo code|coupon|"
            r"customer support|support agent|never got my refund|paisa wapas|payment failed|app crashed)\b",
            flags=re.IGNORECASE,
        ),
    ),
    (
        "restaurant",
        re.compile(
            r"\b(?:the restaurant|restaurant forgot|restaurant sent|restaurant packed|"
            r"restaurant took|restaurant delayed|kitchen delayed|kitchen hygiene|undercooked|uncooked|stale food|cold food|thanda khana)\b",
            flags=re.IGNORECASE,
        ),
    ),
    (
        "delivery_partner",
        re.compile(
            r"\b(?:the rider|the delivery boy|delivery boy|delivery partner|delivery guy|"
            r"rider spilled|rider dropped|boy spilled|boy dropped|rider cancelled|rider rude|partner rude)\b",
            flags=re.IGNORECASE,
        ),
    ),
]


def infer_responsible_party(aspect: str, clause_text: str) -> str:
    """
    Tag who is responsible for an aspect mention:
      - `platform`: app_experience, customer_support, pricing_fees, offers
      - `delivery_partner`: delivery_time, delivery_partner
      - `restaurant`: food_quality, packaging, order_accuracy
    Starts from `aspect -> default_party`, then overrides when the review text
    explicitly points to a different party (e.g., "the restaurant forgot the sauce"
    or "the app charged me twice").
    """
    norm = normalize_hinglish_text(clause_text or "").lower()
    for party, pattern in _EXPLICIT_PARTY_PATTERNS:
        if pattern.search(norm):
            return party

    default_party = ASPECT_DEFAULT_PARTY.get(aspect, "platform")
    for party in RESPONSIBLE_PARTIES:
        if party == default_party:
            continue
        for cue in _PARTY_OVERRIDES.get(party, []):
            c = str(cue).strip().lower()
            if c and re.search(rf"\b{re.escape(c)}\b", norm):
                return party
    return default_party

_CONTRAST_WORDS = _FOOD_CFG.get("contrast_words") or [
    "but", "however", "although", "though", "yet", "even though", "lekin", "par", "magar", "phir bhi"
]
_CONTRAST_ESCAPED = "|".join(re.escape(str(w)) for w in _CONTRAST_WORDS)
CONTRAST_SPLIT_REGEX = re.compile(
    rf"(?:,\s*|\s+)(?:{_CONTRAST_ESCAPED})\s+|;\s*",
    flags=re.IGNORECASE,
)

# Negation rules:
# 1) Negative-by-failure phrases (negation creates a negative complaint)
_NEGATIVE_NEGATION_RE = re.compile(
    r"\b(?:not working|never got|no refund|refund nahi|item nahi aaya|nahi aaya|"
    r"nahi chalta|nahi chala|not helpful|not resolved|not fresh|not hot|not tasty|"
    r"not good|not worth|did not call|didn't call|not on time|not fast)\b",
    flags=re.IGNORECASE,
)
# 2) Flipped negative cues (negating an inherently bad word -> positive/not bad!)
_NEGATED_BAD_EN_RE = re.compile(
    r"\b(?:not|never|no|didn't|did not|wasn't|was not|isn't|is not)\s+"
    r"(?:at all\s+|too\s+|very\s+)?(late|delayed|delay|slow|cold|stale|bad|spoiled|"
    r"damaged|leaked|spilled|rude|crash|crashed|buggy|expensive|costly|disappointing)\b",
    flags=re.IGNORECASE,
)
_NEGATED_BAD_HI_RE = re.compile(
    r"\b(late|delayed|delay|slow|thanda|kharab|baasi|bekar|mehnga|costly|problem|issue|crash|hang)\s+"
    r"(?:bilkul\s+|zyada\s+)?(?:nahi|nhi|na)\b",
    flags=re.IGNORECASE,
)


def normalize_hinglish_text(text: str) -> str:
    """Normalize common Hinglish spelling variants (e.g. bohot -> bahut, nhi -> nahi)."""
    if not text or not HINGLISH_SPELL_MAP:
        return text or ""

    def _repl(match: re.Match[str]) -> str:
        word = match.group(0)
        return HINGLISH_SPELL_MAP.get(word.lower(), word)

    return re.sub(r"\b[a-zA-Z]+\b", _repl, text)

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
            "probs": {
                "positive": round(float(p_pos), 6),
                "neutral": round(float(p_neu), 6),
                "negative": round(float(p_neg), 6),
            },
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
_MULTILINGUAL_MODEL_INSTANCE: HFSentimentModel | None = None
_MODEL_STATUS: dict[str, Any] = {
    "loaded": False,
    "degraded_mode": False,
    "hf_model_name": PRIMARY_HF_MODEL,
    "multilingual_loaded": False,
    "emotion_loaded": False,
    "warmed_up": False,
    "warmup_ms": 0.0,
    "warning": None,
}
_NLP_LOGGER = logging.getLogger("appsense.nlp")


def get_model_status() -> dict[str, Any]:
    """Return current transformer loading / degraded-mode status."""
    return dict(_MODEL_STATUS)


def get_hf_model(allow_degraded: bool = True) -> HFSentimentModel | None:
    """
    Lazy-load and reuse the Hugging Face model across requests.
    If both primary and fallback models fail to load and `allow_degraded=True`,
    switches cleanly to VADER-only degraded mode with a clear warning.
    """
    global _HF_MODEL_INSTANCE
    if _HF_MODEL_INSTANCE is not None:
        return _HF_MODEL_INSTANCE
    try:
        _HF_MODEL_INSTANCE = HFSentimentModel()
        _MODEL_STATUS["loaded"] = True
        _MODEL_STATUS["degraded_mode"] = False
        _MODEL_STATUS["hf_model_name"] = _HF_MODEL_INSTANCE.model_name
        _MODEL_STATUS["warning"] = None
        return _HF_MODEL_INSTANCE
    except Exception as exc:
        msg = f"Transformer model could not load ({exc}); falling back to VADER-only degraded mode."
        _NLP_LOGGER.warning(msg)
        _MODEL_STATUS["loaded"] = False
        _MODEL_STATUS["degraded_mode"] = True
        _MODEL_STATUS["hf_model_name"] = "vader-only (degraded)"
        _MODEL_STATUS["warning"] = msg
        if not allow_degraded:
            raise
        return None


def get_multilingual_hf_model(allow_degraded: bool = True) -> HFSentimentModel | None:
    """Lazy-load `cardiffnlp/twitter-xlm-roberta-base-sentiment` for Hinglish/Hindi."""
    global _MULTILINGUAL_MODEL_INSTANCE
    if _MULTILINGUAL_MODEL_INSTANCE is not None:
        return _MULTILINGUAL_MODEL_INSTANCE
    try:
        _MULTILINGUAL_MODEL_INSTANCE = HFSentimentModel(
            primary_model=MULTILINGUAL_HF_MODEL,
            fallback_model=PRIMARY_HF_MODEL,
        )
        _MODEL_STATUS["multilingual_loaded"] = True
        return _MULTILINGUAL_MODEL_INSTANCE
    except Exception as exc:
        _NLP_LOGGER.warning("Multilingual model failed to load (%s).", exc)
        _MODEL_STATUS["multilingual_loaded"] = False
        if not allow_degraded:
            raise
        return None


def warm_up_models(sample_text: str = "Delivery was fast and food tasted fresh.") -> dict[str, Any]:
    """Run one lazy warm-up inference at startup and record timing + health state."""
    t0 = time.perf_counter()
    hf = get_hf_model(allow_degraded=True)
    if hf is not None:
        try:
            hf.predict_batch([sample_text], batch_size=1)
        except Exception as exc:
            _NLP_LOGGER.warning("Warm-up inference warning: %s", exc)
    else:
        analyze_vader(sample_text)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    _MODEL_STATUS["warmed_up"] = True
    _MODEL_STATUS["warmup_ms"] = elapsed_ms
    _NLP_LOGGER.info(
        "Model warm-up completed",
        extra={"stage": "startup_warmup", "duration_ms": elapsed_ms, "model_version": _MODEL_STATUS["hf_model_name"]},
    )
    return get_model_status()


def detect_language(text: str) -> str:
    """
    Detect language per review across 4 food-delivery categories:
      - `english`: English reviews
      - `hindi`: Devanagari Hindi (minimal/no English Latin words)
      - `hinglish`: Romanized Hindi (dominant Hindi vocabulary in Latin script)
      - `mixed`: Code-switched mix (Devanagari + English, or substantial
                 English clauses mixed with Roman Hindi)
    Normalizes common Hinglish spelling variants (`bohot` -> `bahut`, `nhi` -> `nahi`)
    before marker matching.
    """
    if not text or not text.strip():
        return "english"

    norm_text = normalize_hinglish_text(text)
    has_devanagari = bool(DEVANAGARI_RE.search(norm_text))
    words = re.findall(r"[a-zA-Z]+", norm_text.lower())

    if has_devanagari:
        if len(words) >= 2:
            return "mixed"
        return "hindi"

    marker_hits = sum(1 for w in words if w in HINGLISH_MARKERS)
    non_marker_count = len(words) - marker_hits
    if marker_hits >= 2:
        # Distinguish pure Roman Hindi (`hinglish`) from code-switched (`mixed`)
        if non_marker_count >= 5 and (marker_hits / float(max(len(words), 1))) < 0.42:
            return "mixed"
        return "hinglish"

    try:
        lang = langdetect_detect(norm_text)
    except LangDetectException:
        lang = "en"

    if lang == "hi":
        return "hindi"
    if marker_hits >= 1 and lang != "en":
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


def get_emotion_model(allow_degraded: bool = True) -> HFEmotionModel | None:
    """Lazy-load and reuse the emotion detection model across requests."""
    global _EMOTION_MODEL_INSTANCE
    if _EMOTION_MODEL_INSTANCE is not None:
        return _EMOTION_MODEL_INSTANCE
    try:
        _EMOTION_MODEL_INSTANCE = HFEmotionModel()
        _MODEL_STATUS["emotion_loaded"] = True
        return _EMOTION_MODEL_INSTANCE
    except Exception as exc:
        _NLP_LOGGER.warning("Emotion model failed to load (%s).", exc)
        _MODEL_STATUS["emotion_loaded"] = False
        if not allow_degraded:
            raise
        return None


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
    """
    Return all fixed food-delivery aspects whose English or Hinglish phrases
    or keywords match inside `clause`. Normalizes Hinglish spellings first so
    variants like `bohot late` or `item nhi aaya` still match reliably.
    """
    norm_clause = normalize_hinglish_text(clause).lower()
    matched: list[str] = []
    for aspect, terms in ASPECT_KEYWORDS.items():
        # Prefer checking multi-word phrases first, then single keywords
        ordered_terms = sorted(terms, key=len, reverse=True)
        for kw in ordered_terms:
            if re.search(rf"\b{re.escape(kw)}\b", norm_clause):
                matched.append(aspect)
                break
    return matched


def apply_negation_adjustment(
    clause: str,
    raw_score: float,
    raw_label: str,
) -> tuple[float, str]:
    """
    Correct negation-sensitive clauses in English & Hinglish:
      - Negative-by-failure phrases ("never got my refund", "not working",
        "item nahi aaya") force negative sentiment.
      - Flipped negative cues ("not late", "late nahi tha", "thanda nahi")
        prevent negative words from unfairly pulling the score negative.
    """
    norm_clause = normalize_hinglish_text(clause)
    if _NEGATIVE_NEGATION_RE.search(norm_clause):
        adj_score = min(float(raw_score), -0.65)
        return round(adj_score, 4), "negative"

    if _NEGATED_BAD_HI_RE.search(norm_clause) or _NEGATED_BAD_EN_RE.search(norm_clause):
        adj_score = max(abs(float(raw_score)), 0.65)
        return round(adj_score, 4), "positive"

    return float(raw_score), raw_label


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
                        "responsible_party": infer_responsible_party(aspect, clause),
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

    # 5. Hinglish / Hindi / Mixed detection & multilingual model inference
    _report(75, "Detecting Hinglish/Hindi/mixed reviews & running multilingual model...")
    cleaned_df["language"] = cleaned_df["cleaned_text"].apply(detect_language)
    cleaned_df["multilingual_label"] = ""
    cleaned_df["multilingual_confidence"] = 0.0
    hinglish_mask = cleaned_df["language"].isin(["hinglish", "hindi", "mixed"])
    if hinglish_mask.any():
        multi_model = get_multilingual_hf_model()
        hinglish_texts = [
            normalize_hinglish_text(t)
            for t in cleaned_df.loc[hinglish_mask, "cleaned_text"].tolist()
        ]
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
            adj_score, adj_label = apply_negation_adjustment(
                entry["sentence_text"],
                pred["signed_score"],
                pred["label"],
            )
            entry["sentiment_label"] = adj_label
            entry["sentiment_score"] = adj_score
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
    "Final Score = 0.6 * BayesianShrunk(NetSentiment) + 0.4 * BayesianShrunk(ReliableFeatures); "
    "Positive Rate uses Wilson 95% Interval; Overlapping intervals are marked 'not significant'."
)


def compute_app_summaries(
    reviews_df: pd.DataFrame,
    dataset_id: str | None = None,
    domain: str | None = None,
) -> list[dict[str, Any]]:
    """
    Aggregate sentiment percentages, Wilson score intervals, Bayesian shrunk
    average sentiment, and star ratings per app within a single dataset/domain.
    """
    scoped_df, _, resolved_dataset, resolved_domain = ensure_single_dataset_scope(
        reviews_df, dataset_id=dataset_id, domain=domain
    )
    if len(scoped_df) == 0:
        return []

    cfg = load_aggregation_config()
    z = float(cfg["wilson_z"])
    prior_strength = float(cfg["bayesian_prior_strength"])
    min_full_conf = int(cfg["min_reviews_for_full_confidence"])

    all_scores_100 = scoped_df["hf_signed_score"].astype(float).tolist()
    global_mean_score = float(np.mean(all_scores_100)) if all_scores_100 else 0.0
    global_std_score = float(np.std(all_scores_100, ddof=1)) if len(all_scores_100) > 1 else 0.5

    summaries: list[dict[str, Any]] = []
    for app_name, grp in scoped_df.groupby("app_name"):
        total = int(len(grp))
        pos_count = int((grp["hf_label"] == "positive").sum())
        neu_count = int((grp["hf_label"] == "neutral").sum())
        neg_count = int((grp["hf_label"] == "negative").sum())
        uncertain_count = int((grp["hf_label"] == "uncertain").sum())

        pos_pct = round(float(pos_count / total * 100), 1) if total else 0.0
        neu_pct = round(float(neu_count / total * 100), 1) if total else 0.0
        neg_pct = round(float(neg_count / total * 100), 1) if total else 0.0
        uncertain_pct = round(float(uncertain_count / total * 100), 1) if total else 0.0

        positive_rate = wilson_score_interval(pos_count, total, z=z, scale=100.0, decimals=2)
        sentiment_ci = bayesian_shrinkage_interval(
            grp["hf_signed_score"].astype(float).tolist(),
            global_mean=global_mean_score,
            global_std=global_std_score,
            prior_strength=prior_strength,
            z=z,
            min_bound=-1.0,
            max_bound=1.0,
            decimals=3,
        )
        avg_rating = round(float(grp["rating"].mean()), 2)
        app_type_key, app_type_label = resolve_app_type(str(app_name))

        summaries.append(
            {
                "app_name": app_name,
                "app_type": app_type_key,
                "app_type_label": app_type_label,
                "dataset_id": resolved_dataset,
                "domain": resolved_domain,
                "total_reviews": total,
                "review_count": total,
                "low_sample_warning": total < min_full_conf,
                "positive_pct": pos_pct,
                "neutral_pct": neu_pct,
                "negative_pct": neg_pct,
                "uncertain_pct": uncertain_pct,
                "positive_rate": positive_rate,
                "avg_sentiment_score": sentiment_ci["value"],
                "raw_sentiment_score": sentiment_ci["raw_value"],
                "sentiment_score": sentiment_ci,
                "avg_star_rating": avg_rating,
            }
        )
    summaries.sort(key=lambda x: x["avg_sentiment_score"], reverse=True)
    return summaries


def compute_feature_breakdown(
    app_name: str,
    aspects_df: pd.DataFrame,
    min_reviews: int | None = None,
) -> dict[str, dict[str, Any]]:
    """
    Compute Bayesian-shrunk feature scores (-100..+100 and -1..+1) with
    confidence bounds and mention count.

    Honesty rule: If mentions < `min_reviews_for_feature` (default 10 from config),
    return `"insufficient data"` instead of a guessed numeric score.
    """
    cfg = load_aggregation_config()
    min_req = int(cfg["min_reviews_for_feature"] if min_reviews is None else min_reviews)
    z = float(cfg["wilson_z"])
    prior_strength = float(cfg["bayesian_prior_strength"])

    all_scores_1 = aspects_df["sentiment_score"].astype(float).tolist() if len(aspects_df) > 0 else []
    global_mean_1 = float(np.mean(all_scores_1)) if all_scores_1 else 0.0
    global_std_1 = float(np.std(all_scores_1, ddof=1)) if len(all_scores_1) > 1 else 0.5

    app_aspects = aspects_df[aspects_df["app_name"].str.lower() == app_name.lower()]
    breakdown: dict[str, dict[str, Any]] = {}
    for aspect in ASPECT_ORDER:
        sub = app_aspects[app_aspects["aspect"] == aspect]
        mentions = int(len(sub))
        if mentions > 0:
            pos_count = int((sub["sentiment_label"] == "positive").sum())
            neg_count = int((sub["sentiment_label"] == "negative").sum())
            neu_count = int((sub["sentiment_label"] == "neutral").sum())
            if "emotion_label" in sub.columns:
                emo_counts = sub["emotion_label"].value_counts().to_dict()
                non_neu = {k: v for k, v in emo_counts.items() if k != "neutral"}
                dominant_emotion = (
                    max(non_neu, key=non_neu.get)
                    if non_neu
                    else max(emo_counts, key=emo_counts.get)
                )
            else:
                dominant_emotion = "neutral"
        else:
            pos_count = neg_count = neu_count = 0
            dominant_emotion = "neutral"

        if mentions < min_req:
            breakdown[aspect] = {
                "aspect": aspect,
                "default_party": ASPECT_DEFAULT_PARTY.get(aspect, "platform"),
                "mentions": mentions,
                "review_count": mentions,
                "status": "insufficient data",
                "insufficient_data": True,
                "min_reviews_required": min_req,
                "avg_score": "insufficient data",
                "score_100": "insufficient data",
                "score": {
                    "value": "insufficient data",
                    "lower_bound": None,
                    "upper_bound": None,
                    "review_count": mentions,
                },
                "positive_mentions": pos_count,
                "neutral_mentions": neu_count,
                "negative_mentions": neg_count,
                "dominant_emotion": dominant_emotion,
            }
            continue

        vals_1 = sub["sentiment_score"].astype(float).tolist()
        vals_100 = [v * 100.0 for v in vals_1]
        ci_1 = bayesian_shrinkage_interval(
            vals_1,
            global_mean=global_mean_1,
            global_std=global_std_1,
            prior_strength=prior_strength,
            z=z,
            min_bound=-1.0,
            max_bound=1.0,
            decimals=3,
        )
        ci_100 = bayesian_shrinkage_interval(
            vals_100,
            global_mean=global_mean_1 * 100.0,
            global_std=global_std_1 * 100.0,
            prior_strength=prior_strength,
            z=z,
            min_bound=-100.0,
            max_bound=100.0,
            decimals=1,
        )

        breakdown[aspect] = {
            "aspect": aspect,
            "default_party": ASPECT_DEFAULT_PARTY.get(aspect, "platform"),
            "mentions": mentions,
            "review_count": mentions,
            "status": "ok",
            "insufficient_data": False,
            "min_reviews_required": min_req,
            "avg_score": ci_1["value"],
            "score_100": ci_100["value"],
            "score": ci_100,
            "positive_mentions": pos_count,
            "neutral_mentions": neu_count,
            "negative_mentions": neg_count,
            "dominant_emotion": dominant_emotion,
        }
    return breakdown


def compute_party_complaint_breakdown(
    app_name: str,
    aspects_df: pd.DataFrame,
) -> dict[str, Any]:
    """
    Compute `"Where complaints come from"` per app: share of negative aspect
    mentions attributed to `platform`, `delivery_partner`, and `restaurant`.
    Includes review/mention counts and Wilson 95% intervals for each party share.
    """
    cfg = load_aggregation_config()
    z = float(cfg["wilson_z"])

    if len(aspects_df) == 0:
        neg_rows = aspects_df
    else:
        neg_rows = aspects_df[
            (aspects_df["app_name"].str.lower() == app_name.lower())
            & (aspects_df["sentiment_label"] == "negative")
        ].copy()

    if len(neg_rows) > 0:
        if "responsible_party" in neg_rows.columns:
            parties = neg_rows["responsible_party"].fillna("").astype(str).tolist()
        else:
            parties = [
                infer_responsible_party(str(r.aspect), str(r.sentence_text))
                for r in neg_rows.itertuples(index=False)
            ]
        party_counts = Counter(p if p in RESPONSIBLE_PARTIES else "platform" for p in parties)
    else:
        party_counts = Counter()

    total_neg = int(sum(party_counts.values()))
    shares: list[dict[str, Any]] = []
    for party in RESPONSIBLE_PARTIES:
        cnt = int(party_counts.get(party, 0))
        ci = wilson_score_interval(cnt, total_neg, z=z, scale=100.0, decimals=1)
        shares.append(
            {
                "party": party,
                "label": PARTY_DISPLAY_LABELS.get(party, party),
                "negative_mentions": cnt,
                "share_pct": ci["value"],
                "share_ci": ci,
            }
        )

    shares.sort(key=lambda s: s["negative_mentions"], reverse=True)
    dominant = shares[0]["party"] if total_neg > 0 else None
    return {
        "app_name": app_name,
        "total_negative_mentions": total_neg,
        "dominant_complaint_party": dominant,
        "parties": shares,
    }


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
    dataset_id: str | None = None,
    domain: str | None = None,
    score_mode: str = "platform",
    start_date: str | None = None,
    end_date: str | None = None,
    enforce_date_overlap: bool = True,
) -> list[dict[str, Any]]:
    """
    Compute Stage 4 + Step 3 fair ranking per app using Bayesian shrinkage and intervals.

    Computes TWO scores for every app:
      - `platform_score`: uses only platform-controlled aspects
        (`app_experience`, `customer_support`, `pricing_fees`, `offers`).
      - `overall_experience_score`: uses all 9 food-delivery aspects.

    Ranks by `platform_score` by default (`score_mode="platform"`), or by
    `overall_experience_score` when `score_mode="overall"`.
    """
    mode = (score_mode or "platform").strip().lower()
    if mode not in {"platform", "overall"}:
        raise ValueError(f"Invalid score_mode '{score_mode}'. Must be 'platform' or 'overall'.")

    scoped_reviews, scoped_aspects, resolved_dataset, resolved_domain = ensure_single_dataset_scope(
        reviews_df, aspects_df, dataset_id=dataset_id, domain=domain
    )
    scoped_reviews, scoped_aspects, _ = check_date_range_overlap(
        scoped_reviews,
        scoped_aspects,
        start_date=start_date,
        end_date=end_date,
        enforce=enforce_date_overlap,
    )
    if len(scoped_reviews) == 0:
        return []
    if scoped_aspects is None:
        scoped_aspects = pd.DataFrame(columns=["app_name", "aspect", "sentiment_score", "sentiment_label"])

    cfg = load_aggregation_config()
    prior_strength = float(cfg["bayesian_prior_strength"])
    z = float(cfg["wilson_z"])
    overlap_threshold = float(cfg["significance_overlap_threshold"])
    min_full_conf = int(cfg["min_reviews_for_full_confidence"])

    def _net_array(df_slice: pd.DataFrame) -> np.ndarray:
        vals = np.where(
            df_slice["hf_label"] == "positive",
            100.0,
            np.where(df_slice["hf_label"] == "negative", -100.0, 0.0),
        )
        return vals.astype(float)

    global_net_vals = _net_array(scoped_reviews)
    global_net_mean = float(np.mean(global_net_vals)) if len(global_net_vals) else 0.0
    global_net_std = float(np.std(global_net_vals, ddof=1)) if len(global_net_vals) > 1 else 60.0

    # Global aspect priors for overall (all aspects) vs platform-only aspects
    global_feat_vals = (
        scoped_aspects["sentiment_score"].astype(float).to_numpy() * 100.0
        if len(scoped_aspects) > 0
        else np.array([], dtype=float)
    )
    global_feat_mean = float(np.mean(global_feat_vals)) if len(global_feat_vals) else 0.0
    global_feat_std = float(np.std(global_feat_vals, ddof=1)) if len(global_feat_vals) > 1 else 50.0

    plat_mask = scoped_aspects["aspect"].isin(PLATFORM_ASPECTS) if len(scoped_aspects) > 0 else pd.Series([], dtype=bool)
    global_plat_vals = (
        scoped_aspects.loc[plat_mask, "sentiment_score"].astype(float).to_numpy() * 100.0
        if len(scoped_aspects) > 0 and plat_mask.any()
        else global_feat_vals
    )
    global_plat_mean = float(np.mean(global_plat_vals)) if len(global_plat_vals) else 0.0
    global_plat_std = float(np.std(global_plat_vals, ddof=1)) if len(global_plat_vals) > 1 else 50.0

    def _build_composite(net_ci: dict[str, Any], feat_ci: dict[str, Any], review_total: int) -> dict[str, Any]:
        raw_comp = round(0.6 * net_ci["raw_value"] + 0.4 * feat_ci["raw_value"], 2)
        shrunk_comp = round(0.6 * net_ci["value"] + 0.4 * feat_ci["value"], 2)
        net_half = max(
            abs(net_ci["upper_bound"] - net_ci["value"]),
            abs(net_ci["value"] - net_ci["lower_bound"]),
        )
        feat_half = max(
            abs(feat_ci["upper_bound"] - feat_ci["value"]),
            abs(feat_ci["value"] - feat_ci["lower_bound"]),
        )
        combined_half = 0.6 * net_half + 0.4 * feat_half
        low_b = round(max(-100.0, shrunk_comp - combined_half), 2)
        high_b = round(min(100.0, shrunk_comp + combined_half), 2)
        return {
            "value": shrunk_comp,
            "raw_value": raw_comp,
            "lower_bound": low_b,
            "upper_bound": high_b,
            "review_count": review_total,
            "avg_feature_score": round(feat_ci["value"], 1),
        }

    summaries = compute_app_summaries(scoped_reviews, dataset_id=resolved_dataset, domain=resolved_domain)
    ranked: list[dict[str, Any]] = []

    for item in summaries:
        app_name = item["app_name"]
        total = item["total_reviews"]
        app_reviews = scoped_reviews[scoped_reviews["app_name"] == app_name]

        net_ci = bayesian_shrinkage_interval(
            _net_array(app_reviews),
            global_mean=global_net_mean,
            global_std=global_net_std,
            prior_strength=prior_strength,
            z=z,
            min_bound=-100.0,
            max_bound=100.0,
            decimals=2,
        )

        features = compute_feature_breakdown(app_name, scoped_aspects)
        reliable_feats = [f for f in features.values() if f["status"] == "ok"]
        reliable_aspect_names = {f["aspect"] for f in reliable_feats}
        platform_reliable_names = reliable_aspect_names & PLATFORM_ASPECTS

        app_all_rows = scoped_aspects[
            (scoped_aspects["app_name"].str.lower() == app_name.lower())
            & (scoped_aspects["aspect"].isin(reliable_aspect_names))
        ]
        all_vals_100 = (
            app_all_rows["sentiment_score"].astype(float).to_numpy() * 100.0
            if len(app_all_rows) > 0
            else np.array([], dtype=float)
        )
        overall_feat_ci = bayesian_shrinkage_interval(
            all_vals_100,
            global_mean=global_feat_mean,
            global_std=global_feat_std,
            prior_strength=prior_strength,
            z=z,
            min_bound=-100.0,
            max_bound=100.0,
            decimals=2,
        )

        app_plat_rows = scoped_aspects[
            (scoped_aspects["app_name"].str.lower() == app_name.lower())
            & (scoped_aspects["aspect"].isin(platform_reliable_names))
        ]
        plat_vals_100 = (
            app_plat_rows["sentiment_score"].astype(float).to_numpy() * 100.0
            if len(app_plat_rows) > 0
            else np.array([], dtype=float)
        )
        platform_feat_ci = bayesian_shrinkage_interval(
            plat_vals_100,
            global_mean=global_plat_mean,
            global_std=global_plat_std,
            prior_strength=prior_strength,
            z=z,
            min_bound=-100.0,
            max_bound=100.0,
            decimals=2,
        )

        overall_score_details = _build_composite(net_ci, overall_feat_ci, total)
        platform_score_details = _build_composite(net_ci, platform_feat_ci, total)

        active_details = platform_score_details if mode == "platform" else overall_score_details
        active_feats = (
            [f for f in reliable_feats if f["aspect"] in PLATFORM_ASPECTS]
            if mode == "platform"
            else reliable_feats
        )
        # Fallback cleanly if platform-only features are below threshold
        sorted_feats = sorted(
            active_feats if active_feats else reliable_feats,
            key=lambda f: float(f["score_100"]),
            reverse=True,
        )

        party_breakdown = compute_party_complaint_breakdown(app_name, scoped_aspects)
        confidence_factor = min(1.0, total / float(min_full_conf))

        ranked.append(
            {
                **item,
                "score_mode": mode,
                "net_sentiment": round(net_ci["raw_value"], 1),
                "shrunk_net_sentiment": net_ci["value"],
                "avg_feature_score": active_details["avg_feature_score"],
                "confidence_factor": round(confidence_factor, 2),
                "raw_score": active_details["raw_value"],
                "final_score": active_details["value"],
                "lower_bound": active_details["lower_bound"],
                "upper_bound": active_details["upper_bound"],
                "score_details": {
                    k: active_details[k]
                    for k in ("value", "raw_value", "lower_bound", "upper_bound", "review_count")
                },
                "platform_score": platform_score_details["value"],
                "platform_score_details": {
                    k: platform_score_details[k]
                    for k in ("value", "raw_value", "lower_bound", "upper_bound", "review_count")
                },
                "overall_experience_score": overall_score_details["value"],
                "overall_experience_score_details": {
                    k: overall_score_details[k]
                    for k in ("value", "raw_value", "lower_bound", "upper_bound", "review_count")
                },
                "party_complaints": party_breakdown,
                "feature_scores": {k: v["score_100"] for k, v in features.items()},
                "feature_details": {k: v["score"] for k, v in features.items()},
                "_sorted_feats": sorted_feats,
            }
        )

    ranked.sort(key=lambda x: x["final_score"], reverse=True)

    leader_details = ranked[0]["score_details"] if ranked else None
    for idx, entry in enumerate(ranked, start=1):
        entry["rank"] = idx
        feats = entry.pop("_sorted_feats")

        # Pairwise significance vs next ranked app and vs #1 leader
        if idx < len(ranked):
            nxt = ranked[idx]
            cmp_next = compare_score_intervals(
                entry["score_details"],
                nxt["score_details"],
                overlap_threshold=overlap_threshold,
            )
            entry["significance_vs_next"] = cmp_next["status"]
            entry["overlap_ratio_vs_next"] = cmp_next["overlap_ratio"]
            if cmp_next["status"] == "not significant":
                entry["significance_note"] = (
                    f"Difference vs #{idx + 1} {nxt['app_name']} is not significant "
                    f"(intervals overlap: [{entry['lower_bound']}, {entry['upper_bound']}] "
                    f"vs [{nxt['lower_bound']}, {nxt['upper_bound']}])."
                )
            else:
                entry["significance_note"] = (
                    f"Statistically separated from #{idx + 1} {nxt['app_name']}."
                )
        else:
            entry["significance_vs_next"] = None
            entry["overlap_ratio_vs_next"] = None
            entry["significance_note"] = "Lowest-ranked app in this dataset."

        if idx == 1:
            entry["significance_vs_leader"] = "leader"
        elif leader_details is not None:
            cmp_leader = compare_score_intervals(
                leader_details,
                entry["score_details"],
                overlap_threshold=overlap_threshold,
            )
            entry["significance_vs_leader"] = cmp_leader["status"]

        if idx == 1 and len(feats) >= 2:
            f1, f2 = feats[0], feats[1]
            reason = (
                f"Ranks #{idx} mainly because of strong {f1['aspect']} ({float(f1['score_100']):+.1f}) "
                f"and {f2['aspect']} ({float(f2['score_100']):+.1f}) scores, with "
                f"{entry['positive_pct']}% positive reviews (Bayesian score {entry['final_score']:+.1f})."
            )
        elif len(feats) >= 2:
            best_f = feats[0]
            worst_f = feats[-1]
            reason = (
                f"Ranks #{idx} with {best_f['aspect']} as its strongest area ({float(best_f['score_100']):+.1f}), "
                f"held back by {worst_f['aspect']} ({float(worst_f['score_100']):+.1f})."
            )
        else:
            reason = (
                f"Ranks #{idx} based on {entry['positive_pct']}% positive vs "
                f"{entry['negative_pct']}% negative reviews (insufficient feature mentions for full aspect breakdown)."
            )

        if entry["low_sample_warning"]:
            reason += (
                f" Note: Bayesian shrinkage pulled toward dataset mean ({entry['total_reviews']} reviews < {min_full_conf})."
            )
        if entry["significance_vs_next"] == "not significant":
            reason += " Lead over the next app is not significant (overlapping intervals)."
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
    std_multiplier: float | None = None,
    rolling_window: int | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Compute monthly sentiment trend (with rolling-window smoothing & Wilson CIs)
    per app and flag sentiment spike alerts.

    Documented Spike Detection Rule:
      Across apps with >= 3 months and non-zero monthly negative-rate variance
      (std_negative_pct > 0), month `t` is flagged as a spike whenever:
          negative_pct[t] > mean_negative_pct + spike_std_multiplier * std_negative_pct
      (`spike_std_multiplier` and `rolling_window_months` come from config/settings.yaml.)
    """
    cfg = load_aggregation_config()
    mult = float(cfg["spike_std_multiplier"] if std_multiplier is None else std_multiplier)
    window = max(1, int(cfg["rolling_window_months"] if rolling_window is None else rolling_window))
    z = float(cfg["wilson_z"])

    app_reviews = reviews_df[reviews_df["app_name"].str.lower() == app_name.lower()].copy()
    if len(app_reviews) == 0:
        return [], {
            "mean_negative_pct": 0.0,
            "std_negative_pct": 0.0,
            "threshold_pct": 0.0,
            "rolling_window_months": window,
            "trend_direction": "stable",
            "rule": (
                f"Flag month when negative_pct > mean + {mult} * std across >= 3 months "
                f"with std > 0; smooth trends with a {window}-month rolling average."
            ),
            "alerts": [],
        }

    app_reviews["month"] = app_reviews["date"].str.slice(0, 7)
    app_lower = app_name.lower()

    trend: list[dict[str, Any]] = []
    for month, grp in app_reviews.groupby("month"):
        n_m = int(len(grp))
        pos_m = int((grp["hf_label"] == "positive").sum())
        neu_m = int((grp["hf_label"] == "neutral").sum())
        neg_m = int((grp["hf_label"] == "negative").sum())
        trend.append(
            {
                "month": month,
                "review_count": n_m,
                "positive_pct": round(float(pos_m / n_m * 100), 1),
                "neutral_pct": round(float(neu_m / n_m * 100), 1),
                "negative_pct": round(float(neg_m / n_m * 100), 1),
                "positive_rate": wilson_score_interval(pos_m, n_m, z=z, scale=100.0, decimals=2),
                "avg_sentiment_score": round(float(grp["hf_signed_score"].mean()), 3),
                "is_spike": False,
            }
        )
    trend.sort(key=lambda x: x["month"])

    # Compute trailing rolling-window averages for smoothed trend visibility
    for idx in range(len(trend)):
        start_idx = max(0, idx - window + 1)
        win_slice = trend[start_idx : idx + 1]
        trend[idx]["rolling_avg_sentiment"] = round(
            float(np.mean([m["avg_sentiment_score"] for m in win_slice])), 3
        )
        trend[idx]["rolling_negative_pct"] = round(
            float(np.mean([m["negative_pct"] for m in win_slice])), 1
        )
        trend[idx]["rolling_positive_pct"] = round(
            float(np.mean([m["positive_pct"] for m in win_slice])), 1
        )

    neg_series = [m["negative_pct"] for m in trend]
    mean_neg = float(np.mean(neg_series))
    std_neg = float(np.std(neg_series, ddof=0))
    threshold = mean_neg + mult * std_neg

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

    trend_direction = "stable"
    if len(trend) >= 2:
        delta_roll = trend[-1]["rolling_avg_sentiment"] - trend[0]["rolling_avg_sentiment"]
        if delta_roll >= 0.05:
            trend_direction = "improving"
        elif delta_roll <= -0.05:
            trend_direction = "declining"

    spike_meta = {
        "mean_negative_pct": round(mean_neg, 1),
        "std_negative_pct": round(std_neg, 1),
        "threshold_pct": round(threshold, 1),
        "rolling_window_months": window,
        "trend_direction": trend_direction,
        "rule": (
            f"Flag month when negative_pct > mean + {mult} * std across >= 3 months "
            f"with std > 0; smooth trends with a {window}-month rolling average."
        ),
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
    Uses Stage 2 SentimentEngine (calibrated VADER + HF + multilingual ensemble +
    uncertain flag) while preserving Emotion Detection, preprocessing tokens,
    and per-feature sentiment fields.
    """
    cleaned = " ".join(text.strip().split())
    text_hash = hashlib.sha256(f"v5_food:{cleaned}".encode("utf-8")).hexdigest()

    with get_connection(db_path) as conn:
        cached = conn.execute(
            "SELECT payload_json FROM live_analysis_cache WHERE text_hash = ?",
            (text_hash,),
        ).fetchone()
        if cached:
            return json.loads(cached["payload_json"])

    from backend.core.security import sanitize_ui_text
    from backend.engine.sentiment_engine import get_sentiment_engine

    engine = get_sentiment_engine()
    ens_pred = engine.predict([cleaned])[0]
    is_degraded = bool(ens_pred.get("degraded_mode", False))

    hf_model = get_hf_model(allow_degraded=True)
    emotion_model = None if is_degraded else get_emotion_model(allow_degraded=True)
    language = ens_pred["language"]
    emo_pred = (
        emotion_model.predict_batch([cleaned])[0]
        if emotion_model is not None
        else {"label": "neutral", "confidence": 0.0, "scores": {"neutral": 1.0}}
    )
    vader_vote = ens_pred["model_votes"]["vader"]
    vader_full = analyze_vader(cleaned)
    hf_vote = ens_pred["model_votes"].get("huggingface")
    multi_vote = ens_pred["model_votes"].get("multilingual_hf")
    tokens = preprocess_text_steps(cleaned)["lemmatized"]

    multilingual_result = None
    if multi_vote is not None:
        multilingual_result = {
            "model_used": multi_vote["model"],
            "sentiment": multi_vote["label"],
            "confidence": multi_vote["confidence"],
            "signed_score": round(
                multi_vote["probs"]["positive"] - multi_vote["probs"]["negative"], 4
            ),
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
        if hf_model is not None:
            clause_preds = hf_model.predict_batch(all_aspect_clauses)
        else:
            clause_preds = [
                {
                    "label": v["label"],
                    "confidence": round(min(1.0, abs(v["compound"]) + 0.5), 3),
                    "signed_score": v["compound"],
                }
                for v in (analyze_vader(c) for c in all_aspect_clauses)
            ]
        clause_emos = (
            emotion_model.predict_batch(all_aspect_clauses)
            if emotion_model is not None
            else [{"label": "neutral", "confidence": 0.0} for _ in all_aspect_clauses]
        )
        idx = 0
        for aspect, clist in aspect_hits.items():
            preds_for_aspect = clause_preds[idx : idx + len(clist)]
            emos_for_aspect = clause_emos[idx : idx + len(clist)]
            idx += len(clist)
            adjusted_pairs = [
                apply_negation_adjustment(cl, p["signed_score"], p["label"])
                for cl, p in zip(clist, preds_for_aspect)
            ]
            avg_score = float(np.mean([sc for sc, _ in adjusted_pairs]))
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
                    "responsible_party": infer_responsible_party(aspect, clist[0]),
                    "sentiment": lbl,
                    "score": round(avg_score, 3),
                    "confidence": round(avg_conf, 3),
                    "dominant_emotion": emos_for_aspect[0]["label"],
                    "matched_clauses": [sanitize_ui_text(c) for c in clist],
                }
            )

    result = {
        "input_text": sanitize_ui_text(text),
        "cleaned_text": sanitize_ui_text(cleaned),
        "language_detected": language,
        "degraded_mode": is_degraded,
        "model_warning": ens_pred.get("model_warning"),
        "model_used": ens_pred["model_version"],
        "emotion_model_used": emotion_model.model_name if emotion_model is not None else "unavailable (degraded)",
        "sentiment": ens_pred["label"],
        "label": ens_pred["label"],
        "raw_sentiment": ens_pred["raw_label"],
        "confidence": ens_pred["confidence"],
        "signed_score": ens_pred["score"],
        "uncertain": ens_pred["uncertain"],
        "uncertainty_reason": ens_pred["uncertainty_reason"],
        "model_votes": ens_pred["model_votes"],
        "model_version": ens_pred["model_version"],
        "multilingual_sentiment": multilingual_result,
        "emotion": emo_pred,
        "vader": vader_full,
        "models_agree": (hf_vote["label"] == vader_vote["label"]) if hf_vote else False,
        "detected_features": detected_features,
        "lemmatized_tokens": tokens[:25],
    }

    if not is_degraded:
        with get_connection(db_path) as conn:
            conn.execute(
                "INSERT OR REPLACE INTO live_analysis_cache (text_hash, payload_json) VALUES (?, ?)",
                (text_hash, json.dumps(result)),
            )

    return result
