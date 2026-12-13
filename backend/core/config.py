"""
backend/core/config.py
----------------------
Central typed configuration loader backed by `config/settings.yaml` with optional
environment variable overrides for secrets and runtime settings.
No hardcoded magic numbers across the codebase.
"""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
DEFAULT_SETTINGS_PATH = PROJECT_ROOT / "config" / "settings.yaml"


class EvaluationConfig(BaseModel):
    labeled_sample_path: str = "data/labeled_sample.csv"
    golden_set_path: str = "tests/golden_set.csv"
    results_dir: str = "eval/results"
    dev_ratio: float = 0.60
    test_ratio: float = 0.40
    split_seed: int = 42
    short_review_max_words: int = 8
    golden_min_macro_f1: float = 0.45


class ModelsConfig(BaseModel):
    primary_hf_model: str = "cardiffnlp/twitter-roberta-base-sentiment-latest"
    fallback_hf_model: str = "distilbert-base-uncased-finetuned-sst-2-english"
    multilingual_hf_model: str = "cardiffnlp/twitter-xlm-roberta-base-sentiment"
    enable_multilingual: bool = True
    batch_size: int = 32


class EnsembleConfig(BaseModel):
    vader_weight: float = 0.45
    hf_weight: float = 0.55
    multilingual_hf_weight: float = 0.85
    temperature: float = 0.90
    uncertain_confidence_threshold: float = 0.50


class LLMConfig(BaseModel):
    enabled: bool = False
    max_calls_per_job: int = 20
    timeout_seconds: int = 10
    max_retries: int = 2


class AggregationConfig(BaseModel):
    min_reviews_for_feature: int = 10
    min_reviews_for_full_confidence: int = 50
    wilson_z: float = 1.96
    spike_std_multiplier: float = 1.5
    bayesian_prior_strength: float = 20.0
    significance_overlap_threshold: float = 0.50
    rolling_window_months: int = 3


class UploadConfig(BaseModel):
    max_file_mb: int = 10
    max_rows: int = 10000
    min_words: int = 5
    allowed_languages: list[str] = Field(default_factory=lambda: ["english", "hinglish", "hindi"])
    enforce_language_filter: bool = True


class APIConfig(BaseModel):
    version_prefix: str = "/api/v1"
    rate_limit_requests: int = 120
    rate_limit_window_seconds: int = 60
    max_request_bytes: int = 12582912
    warm_up_text: str = "Delivery was fast and food tasted fresh."
    enable_model_warmup: bool = True


class AspectsConfig(BaseModel):
    default_domain: str = "food_delivery"
    domains_dir: str = "config/domains"
    embedding_model: str = "all-MiniLM-L6-v2"
    spacy_model: str = "en_core_web_sm"
    min_candidate_freq: int = 3
    max_candidates: int = 60
    cluster_distance_threshold: float = 1.05
    contrast_words: list[str] = Field(
        default_factory=lambda: [
            "but", "however", "although", "though", "yet", "even though", "par", "lekin", "magar"
        ]
    )


class Settings(BaseModel):
    config_version: str = "1.0.0"
    evaluation: EvaluationConfig = Field(default_factory=EvaluationConfig)
    models: ModelsConfig = Field(default_factory=ModelsConfig)
    ensemble: EnsembleConfig = Field(default_factory=EnsembleConfig)
    llm: LLMConfig = Field(default_factory=LLMConfig)
    aggregation: AggregationConfig = Field(default_factory=AggregationConfig)
    upload: UploadConfig = Field(default_factory=UploadConfig)
    api: APIConfig = Field(default_factory=APIConfig)
    aspects: AspectsConfig = Field(default_factory=AspectsConfig)


@lru_cache(maxsize=1)
def get_settings(config_path: str | None = None) -> Settings:
    """Load and validate typed application settings from YAML."""
    resolved = Path(config_path or os.getenv("APPSENSE_CONFIG_PATH") or DEFAULT_SETTINGS_PATH)
    raw: dict[str, Any] = {}
    if resolved.exists():
        with open(resolved, "r", encoding="utf-8") as fh:
            raw = yaml.safe_load(fh) or {}
    return Settings(**raw)
