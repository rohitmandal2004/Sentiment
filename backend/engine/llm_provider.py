"""
backend/engine/llm_provider.py
------------------------------
Optional LLM second-opinion interface for uncertain reviews ONLY.
Disabled by default (`llm.enabled: false` in config/settings.yaml).
- Reads API key from environment (`OPENAI_API_KEY` or `LLM_API_KEY`), never hardcoded.
- Requests strict JSON: {sentiment, aspects: [{aspect, sentiment}], reason}.
- Enforces hard per-job call limit, HTTP timeouts, exponential-backoff retries,
  and SQLite response caching.
- If disabled or API key is missing, skips silently and logs cleanly.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import time
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any

import httpx

from backend.database import DB_PATH, get_connection, init_db

logger = logging.getLogger("spicemeter.llm")
VALID_SENTIMENTS = {"positive", "neutral", "negative"}


class LLMProvider(ABC):
    """Abstract provider interface for getting a structured JSON second opinion."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Identifier including provider & model name for cache keys."""

    @abstractmethod
    def is_configured(self) -> bool:
        """Return True when required credentials are present in environment."""

    @abstractmethod
    def get_second_opinion(self, text: str) -> dict[str, Any] | None:
        """Return validated `{sentiment, aspects, reason}` or None if unavailable."""


def _validate_llm_payload(raw_json_str: str) -> dict[str, Any] | None:
    """Strictly parse and validate `{sentiment, aspects:[{aspect, sentiment}], reason}`."""
    cleaned = raw_json_str.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.startswith("json"):
            cleaned = cleaned[4:].strip()
    data = json.loads(cleaned)
    if not isinstance(data, dict):
        return None

    sentiment = str(data.get("sentiment", "")).strip().lower()
    if sentiment not in VALID_SENTIMENTS:
        return None

    raw_aspects = data.get("aspects", [])
    if not isinstance(raw_aspects, list):
        return None

    aspects_clean: list[dict[str, str]] = []
    for item in raw_aspects:
        if not isinstance(item, dict):
            continue
        asp = str(item.get("aspect", "")).strip()
        asp_sent = str(item.get("sentiment", "")).strip().lower()
        if asp and asp_sent in VALID_SENTIMENTS:
            aspects_clean.append({"aspect": asp, "sentiment": asp_sent})

    reason = str(data.get("reason", "")).strip()[:300]
    if not reason:
        return None

    return {
        "sentiment": sentiment,
        "aspects": aspects_clean,
        "reason": reason,
    }


class OpenAICompatibleProvider(LLMProvider):
    """
    Calls an OpenAI-compatible Chat Completions endpoint using `httpx`
    with timeouts, exponential backoff retries, and SQLite caching.
    """

    def __init__(
        self,
        model: str | None = None,
        base_url: str | None = None,
        timeout_seconds: float = 10.0,
        max_retries: int = 2,
        db_path: Path = DB_PATH,
    ) -> None:
        self._model = model or os.environ.get("LLM_MODEL", "gpt-4o-mini")
        self._base_url = (
            base_url
            or os.environ.get("LLM_BASE_URL", "https://api.openai.com/v1")
        ).rstrip("/")
        self._timeout = float(timeout_seconds)
        self._max_retries = int(max_retries)
        self._db_path = db_path

    @property
    def provider_name(self) -> str:
        return f"openai_compatible:{self._model}"

    def _get_api_key(self) -> str:
        return os.environ.get("LLM_API_KEY") or os.environ.get("OPENAI_API_KEY") or ""

    def is_configured(self) -> bool:
        return bool(self._get_api_key().strip())

    def _cache_key(self, text: str) -> str:
        norm = " ".join(text.strip().split()).lower()
        return hashlib.sha256(f"{self.provider_name}|{norm}".encode("utf-8")).hexdigest()

    def _load_cache(self, key: str) -> dict[str, Any] | None:
        init_db(self._db_path)
        with get_connection(self._db_path) as conn:
            row = conn.execute(
                "SELECT response_json FROM llm_opinion_cache WHERE cache_key = ?",
                (key,),
            ).fetchone()
            if row:
                return json.loads(row["response_json"])
        return None

    def _save_cache(self, key: str, payload: dict[str, Any]) -> None:
        init_db(self._db_path)
        with get_connection(self._db_path) as conn:
            conn.execute(
                "INSERT INTO llm_opinion_cache (cache_key, response_json, provider_model) "
                "VALUES (?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET response_json = excluded.response_json",
                (key, json.dumps(payload), self.provider_name),
            )

    def get_second_opinion(self, text: str) -> dict[str, Any] | None:
        key = self._cache_key(text)
        cached = self._load_cache(key)
        if cached is not None:
            return {**cached, "cached": True}

        api_key = self._get_api_key().strip()
        if not api_key:
            logger.info("LLM second opinion skipped: no LLM_API_KEY or OPENAI_API_KEY set in environment.")
            return None

        system_prompt = (
            "You are a sentiment analyst. Respond ONLY with valid JSON matching: "
            '{"sentiment": "positive|neutral|negative", '
            '"aspects": [{"aspect": "<aspect>", "sentiment": "positive|neutral|negative"}], '
            '"reason": "<short plain-English reason>"}.'
        )
        body = {
            "model": self._model,
            "temperature": 0.0,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": f"Analyze this customer review:\n{text}"},
            ],
        }
        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}

        for attempt in range(self._max_retries + 1):
            try:
                with httpx.Client(timeout=self._timeout) as client:
                    resp = client.post(
                        f"{self._base_url}/chat/completions",
                        headers=headers,
                        json=body,
                    )
                resp.raise_for_status()
                content = resp.json()["choices"][0]["message"]["content"]
                parsed = _validate_llm_payload(content)
                if parsed is not None:
                    self._save_cache(key, parsed)
                    return {**parsed, "cached": False}
                logger.warning("LLM second opinion returned invalid JSON schema; ignoring.")
                return None
            except Exception as exc:
                if attempt >= self._max_retries:
                    logger.warning("LLM second opinion failed after retries: %s", exc)
                    return None
                time.sleep(0.5 * (2**attempt))
        return None


def maybe_get_second_opinion(
    text: str,
    provider: LLMProvider | None,
    enabled: bool,
    job_budget: dict[str, int] | None = None,
    max_calls_per_job: int = 20,
) -> dict[str, Any] | None:
    """
    Invoke LLM second opinion ONLY when enabled, key is set, and per-job cap allows.
    `job_budget` tracks `{"calls": int}` across a batch/job (does not count cache hits against API limit).
    """
    if not enabled or provider is None:
        return None
    if not provider.is_configured():
        logger.info("LLM second opinion skipped silently: API key not configured.")
        return None

    budget = job_budget if job_budget is not None else {"calls": 0}
    if budget.get("calls", 0) >= max_calls_per_job:
        logger.info("LLM second opinion hard cap reached (%d calls); skipping.", max_calls_per_job)
        return None

    res = provider.get_second_opinion(text)
    if res is not None and not res.get("cached"):
        budget["calls"] = budget.get("calls", 0) + 1
    return res
