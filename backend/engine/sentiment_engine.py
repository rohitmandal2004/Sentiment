"""
backend/engine/sentiment_engine.py
----------------------------------
Stage 2 SentimentEngine:
- Unified interface: `predict(texts) -> list[{label, score, confidence, model_votes, ...}]`
- Combines VADER, `cardiffnlp/twitter-roberta-base-sentiment-latest`, and optional
  `cardiffnlp/twitter-xlm-roberta-base-sentiment` (for Hinglish/Hindi via config flag).
- Applies dev-tuned ensemble weights + temperature scaling calibration.
- Marks reviews as `"uncertain"` when models disagree or calibrated confidence is below
  the dev-tuned threshold (instead of forcing a guess).
- Optional LLM second opinion for uncertain reviews only (off by default).
- Batched GPU/CPU inference with SQLite caching keyed by
  `sha256(normalized_text + model_version + config_version)`.
"""

from __future__ import annotations

import hashlib
import json
import logging
from pathlib import Path
from typing import Any

import numpy as np
import yaml

from backend.database import DB_PATH, get_connection, init_db
from backend.engine.llm_provider import LLMProvider, OpenAICompatibleProvider, maybe_get_second_opinion
from backend.eval.calibration import LABELS_ORDER, TemperatureScaler, build_calibration_table
from backend.nlp_pipeline import (
    analyze_vader,
    detect_language,
    get_hf_model,
    get_model_status,
    get_multilingual_hf_model,
    normalize_hinglish_text,
)

MULTILINGUAL_LANGS = {"hinglish", "hindi", "mixed"}

logger = logging.getLogger("spicemeter.engine")
ROOT_DIR = Path(__file__).resolve().parent.parent.parent
DEFAULT_CONFIG_PATH = ROOT_DIR / "config" / "settings.yaml"


def _load_yaml_config(config_path: Path = DEFAULT_CONFIG_PATH) -> dict[str, Any]:
    with open(config_path, "r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def _vader_to_probs(vader_res: dict[str, Any]) -> dict[str, float]:
    """
    Convert VADER's pos/neu/neg proportions into a smooth 3-class distribution
    summing to 1.0, softly anchored by compound intensity.
    """
    p_pos = max(float(vader_res.get("pos", 0.0)), 1e-4)
    p_neu = max(float(vader_res.get("neu", 0.0)), 1e-4)
    p_neg = max(float(vader_res.get("neg", 0.0)), 1e-4)
    compound = float(vader_res.get("compound", 0.0))

    # Give compound sentiment polarity clearer weight when neutral lexicon filler dominates
    if compound >= 0.05:
        p_pos += abs(compound) * 0.6
    elif compound <= -0.05:
        p_neg += abs(compound) * 0.6

    total = p_pos + p_neu + p_neg
    return {
        "positive": round(p_pos / total, 6),
        "neutral": round(p_neu / total, 6),
        "negative": round(p_neg / total, 6),
    }


def _probs_dict_to_vec(probs: dict[str, float]) -> np.ndarray:
    return np.array(
        [
            float(probs.get("positive", 0.0)),
            float(probs.get("neutral", 0.0)),
            float(probs.get("negative", 0.0)),
        ],
        dtype=np.float64,
    )


def _vec_to_probs_dict(vec: np.ndarray) -> dict[str, float]:
    s = float(np.sum(vec)) or 1.0
    norm = vec / s
    return {
        "positive": round(float(norm[0]), 6),
        "neutral": round(float(norm[1]), 6),
        "negative": round(float(norm[2]), 6),
    }


class SentimentEngine:
    """
    Calibrated multi-model sentiment engine with uncertainty detection,
    multilingual Hinglish support, optional LLM second opinion, and SQLite caching.
    """

    def __init__(
        self,
        config_path: Path = DEFAULT_CONFIG_PATH,
        db_path: Path = DB_PATH,
        llm_provider: LLMProvider | None = None,
    ) -> None:
        self.config_path = config_path
        self.db_path = db_path
        self.cfg = _load_yaml_config(config_path)

        self.config_version = str(self.cfg.get("config_version", "1.0.0"))
        models_cfg = self.cfg.get("models", {})
        ens_cfg = self.cfg.get("ensemble", {})
        llm_cfg = self.cfg.get("llm", {})

        self.batch_size = int(models_cfg.get("batch_size", 32))
        self.enable_multilingual = bool(models_cfg.get("enable_multilingual", True))

        self.vader_weight = float(ens_cfg.get("vader_weight", 0.20))
        self.hf_weight = float(ens_cfg.get("hf_weight", 0.80))
        self.multilingual_weight = float(ens_cfg.get("multilingual_hf_weight", 0.85))
        self.temperature = float(ens_cfg.get("temperature", 1.0))
        self.uncertain_threshold = float(ens_cfg.get("uncertain_confidence_threshold", 0.60))

        self.scaler = TemperatureScaler(temperature=self.temperature)

        self.llm_enabled = bool(llm_cfg.get("enabled", False))
        self.llm_max_calls = int(llm_cfg.get("max_calls_per_job", 20))
        self.llm_provider: LLMProvider = llm_provider or OpenAICompatibleProvider(
            timeout_seconds=float(llm_cfg.get("timeout_seconds", 10.0)),
            max_retries=int(llm_cfg.get("max_retries", 2)),
            db_path=db_path,
        )

        # Lazy-loaded transformer handles
        self._hf_model = None
        self._multi_model = None

    def _get_hf(self):
        if self._hf_model is None:
            self._hf_model = get_hf_model(allow_degraded=True)
        return self._hf_model

    def _get_multi(self):
        if self._multi_model is None:
            self._multi_model = get_multilingual_hf_model(allow_degraded=True)
        return self._multi_model

    @property
    def model_version(self) -> str:
        hf_name = (
            self._hf_model.model_name
            if self._hf_model is not None
            else self.cfg["models"].get("primary_hf_model", "hf")
        )
        multi_tag = self.cfg["models"].get("multilingual_hf_model", "none") if self.enable_multilingual else "off"
        return (
            f"ens-v1|hf={hf_name}|multi={multi_tag}"
            f"|w={self.vader_weight:.2f}/{self.hf_weight:.2f}|T={self.temperature:.3f}"
        )

    def _make_cache_key(self, normalized_text: str) -> str:
        raw = f"{normalized_text}|{self.model_version}|{self.config_version}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def _fetch_cached(self, cache_keys: list[str]) -> dict[str, dict[str, Any]]:
        if not cache_keys:
            return {}
        init_db(self.db_path)
        found: dict[str, dict[str, Any]] = {}
        with get_connection(self.db_path) as conn:
            for start in range(0, len(cache_keys), 200):
                chunk = cache_keys[start : start + 200]
                placeholders = ",".join("?" for _ in chunk)
                rows = conn.execute(
                    f"SELECT cache_key, payload_json FROM ensemble_cache WHERE cache_key IN ({placeholders})",
                    chunk,
                ).fetchall()
                for row in rows:
                    found[row["cache_key"]] = json.loads(row["payload_json"])
        return found

    def _store_cached(self, items: list[tuple[str, dict[str, Any]]]) -> None:
        if not items:
            return
        init_db(self.db_path)
        ver = self.model_version
        with get_connection(self.db_path) as conn:
            conn.executemany(
                "INSERT INTO ensemble_cache (cache_key, payload_json, model_version, config_version) "
                "VALUES (?, ?, ?, ?) "
                "ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json",
                [(k, json.dumps(v), ver, self.config_version) for k, v in items],
            )

    def _combine_raw_probs(
        self,
        vader_probs: dict[str, float],
        hf_probs: dict[str, float],
        multi_probs: dict[str, float] | None,
        language: str,
    ) -> np.ndarray:
        """Combine VADER, English HF, and (for Hinglish) Multilingual HF probabilities."""
        v_vec = _probs_dict_to_vec(vader_probs)
        h_vec = _probs_dict_to_vec(hf_probs)

        if language in MULTILINGUAL_LANGS and multi_probs is not None:
            m_vec = _probs_dict_to_vec(multi_probs)
            # Emphasize multilingual XLM-RoBERTa on Hinglish/Hindi/mixed while keeping VADER + English HF
            w_m = self.multilingual_weight
            w_v = self.vader_weight * 0.5
            w_h = max(0.05, 1.0 - w_m - w_v)
            total_w = w_m + w_v + w_h
            combined = (w_m * m_vec + w_v * v_vec + w_h * h_vec) / total_w
        else:
            total_w = self.vader_weight + self.hf_weight or 1.0
            combined = (self.vader_weight * v_vec + self.hf_weight * h_vec) / total_w

        return combined / (np.sum(combined) or 1.0)

    def predict(
        self,
        texts: list[str],
        use_cache: bool = True,
        job_budget: dict[str, int] | None = None,
    ) -> list[dict[str, Any]]:
        """
        Predict calibrated sentiment for a batch of texts:
        Returns `{label, raw_label, score, confidence, raw_confidence, uncertain,
                  uncertainty_reason, language, probs, model_votes, model_version}`.
        """
        if not texts:
            return []

        norm_texts = [" ".join(str(t or "").strip().split()) for t in texts]
        keys = [self._make_cache_key(t) for t in norm_texts]
        cached_map = self._fetch_cached(keys) if use_cache else {}

        missing_indices = [i for i, k in enumerate(keys) if k not in cached_map]
        results: list[dict[str, Any] | None] = [None] * len(texts)

        for i, k in enumerate(keys):
            if k in cached_map:
                results[i] = cached_map[k]

        if missing_indices:
            miss_texts = [norm_texts[i] for i in missing_indices]
            norm_hi_texts = [normalize_hinglish_text(t) for t in miss_texts]
            vader_list = [analyze_vader(t) for t in norm_hi_texts]
            langs = [detect_language(t) for t in norm_hi_texts]

            hf_model = self._get_hf()
            degraded_mode = hf_model is None
            model_warning = get_model_status().get("warning") if degraded_mode else None

            if not degraded_mode:
                hf_list = hf_model.predict_batch(miss_texts, batch_size=self.batch_size)
            else:
                hf_list = [None] * len(miss_texts)

            multi_map: dict[int, dict[str, Any]] = {}
            if self.enable_multilingual and not degraded_mode:
                hinglish_pos = [idx for idx, lang in enumerate(langs) if lang in MULTILINGUAL_LANGS]
                if hinglish_pos:
                    multi_model = self._get_multi()
                    if multi_model is not None:
                        hinglish_texts = [norm_hi_texts[idx] for idx in hinglish_pos]
                        multi_preds = multi_model.predict_batch(hinglish_texts, batch_size=self.batch_size)
                        for pos, pred in zip(hinglish_pos, multi_preds):
                            multi_map[pos] = pred

            to_cache: list[tuple[str, dict[str, Any]]] = []
            ver = "vader-only (degraded)" if degraded_mode else self.model_version
            budget = job_budget if job_budget is not None else {"calls": 0}

            for local_idx, orig_idx in enumerate(missing_indices):
                txt = miss_texts[local_idx]
                lang = langs[local_idx]
                vader_res = vader_list[local_idx]
                hf_res = hf_list[local_idx]
                multi_res = multi_map.get(local_idx)

                vader_probs = _vader_to_probs(vader_res)
                if degraded_mode or hf_res is None:
                    raw_vec = _probs_dict_to_vec(vader_probs)
                    raw_conf = float(np.max(raw_vec))
                    cal_probs = vader_probs
                    raw_label = vader_res["label"]
                    cal_conf = raw_conf
                    signed_score = float(vader_res["compound"])
                    uncertain = bool(cal_conf < self.uncertain_threshold)
                    reason = "degraded_vader_only" if not uncertain else "degraded_low_confidence"
                else:
                    hf_probs = hf_res.get("probs") or _vader_to_probs({"compound": hf_res["signed_score"]})
                    multi_probs = multi_res.get("probs") if multi_res else None

                    raw_vec = self._combine_raw_probs(vader_probs, hf_probs, multi_probs, lang)
                    raw_conf = float(np.max(raw_vec))

                    cal_vec = self.scaler.transform(raw_vec)
                    cal_probs = _vec_to_probs_dict(cal_vec)
                    raw_label = max(cal_probs, key=cal_probs.get)
                    cal_conf = float(cal_probs[raw_label])
                    signed_score = float(cal_probs["positive"] - cal_probs["negative"])

                    # Primary transformer vote is multilingual HF when Hinglish/Hindi/mixed & enabled
                    primary_tr_label = (
                        multi_res["label"] if (lang in MULTILINGUAL_LANGS and multi_res is not None) else hf_res["label"]
                    )
                    models_disagree = vader_res["label"] != primary_tr_label
                    low_confidence = cal_conf < self.uncertain_threshold
                    uncertain = bool(models_disagree or low_confidence)

                    if models_disagree and low_confidence:
                        reason = "model_disagreement_and_low_confidence"
                    elif models_disagree:
                        reason = "model_disagreement"
                    elif low_confidence:
                        reason = "low_confidence"
                    else:
                        reason = ""

                llm_vote = None
                if uncertain:
                    llm_vote = maybe_get_second_opinion(
                        txt,
                        provider=self.llm_provider,
                        enabled=self.llm_enabled,
                        job_budget=budget,
                        max_calls_per_job=self.llm_max_calls,
                    )

                final_label = "uncertain" if uncertain else raw_label

                payload = {
                    "label": final_label,
                    "raw_label": raw_label,
                    "score": round(signed_score, 4),
                    "confidence": round(cal_conf, 4),
                    "raw_confidence": round(raw_conf, 4),
                    "uncertain": uncertain,
                    "uncertainty_reason": reason,
                    "degraded_mode": degraded_mode,
                    "model_warning": model_warning,
                    "language": lang,
                    "probs": cal_probs,
                    "model_votes": {
                        "vader": {
                            "label": vader_res["label"],
                            "compound": vader_res["compound"],
                            "probs": vader_probs,
                        },
                        "huggingface": (
                            {
                                "label": hf_res["label"],
                                "confidence": hf_res["confidence"],
                                "model": hf_model.model_name,
                                "probs": hf_probs,
                            }
                            if not degraded_mode and hf_res is not None and hf_model is not None
                            else None
                        ),
                        "multilingual_hf": (
                            {
                                "label": multi_res["label"],
                                "confidence": multi_res["confidence"],
                                "model": self.cfg["models"].get("multilingual_hf_model"),
                                "probs": multi_probs,
                            }
                            if multi_res is not None
                            else None
                        ),
                        "llm": llm_vote,
                    },
                    "model_version": ver,
                }
                results[orig_idx] = payload
                if not degraded_mode:
                    to_cache.append((keys[orig_idx], payload))

            if use_cache and to_cache:
                self._store_cached(to_cache)

        return [r for r in results if r is not None]


_ENGINE_INSTANCE: SentimentEngine | None = None


def get_sentiment_engine(reset: bool = False) -> SentimentEngine:
    """Singleton accessor for SentimentEngine."""
    global _ENGINE_INSTANCE
    if _ENGINE_INSTANCE is None or reset:
        _ENGINE_INSTANCE = SentimentEngine()
    return _ENGINE_INSTANCE


def tune_ensemble_on_dev(
    dev_texts: list[str],
    dev_labels: list[str],
    config_path: Path = DEFAULT_CONFIG_PATH,
    save_report: bool = True,
) -> dict[str, Any]:
    """
    Tune ensemble weights, temperature scaling T, and uncertainty threshold
    strictly on the 60% dev set (NEVER on the locked 40% test set).
    """
    from sklearn.metrics import accuracy_score, f1_score

    cfg = _load_yaml_config(config_path)
    batch_size = int(cfg["models"].get("batch_size", 32))
    enable_multi = bool(cfg["models"].get("enable_multilingual", True))

    hf_model = get_hf_model()
    hf_preds = hf_model.predict_batch(dev_texts, batch_size=batch_size)
    vader_preds = [analyze_vader(t) for t in dev_texts]
    langs = [detect_language(t) for t in dev_texts]

    multi_map: dict[int, dict[str, Any]] = {}
    if enable_multi:
        h_indices = [i for i, l in enumerate(langs) if l == "hinglish"]
        if h_indices:
            multi_model = get_multilingual_hf_model()
            m_preds = multi_model.predict_batch([dev_texts[i] for i in h_indices], batch_size=batch_size)
            for idx, p in zip(h_indices, m_preds):
                multi_map[idx] = p

    vader_vecs = np.array([_probs_dict_to_vec(_vader_to_probs(v)) for v in vader_preds])
    hf_vecs = np.array([_probs_dict_to_vec(h.get("probs", {})) for h in hf_preds])

    # 1. Grid search (vader_weight, hf_weight) maximizing macro-F1 on dev set
    best_vw = 0.20
    best_f1 = -1.0
    for vw in np.linspace(0.0, 0.45, 10):
        hw = 1.0 - float(vw)
        comb = float(vw) * vader_vecs + hw * hf_vecs
        for i in range(len(dev_texts)):
            if langs[i] == "hinglish" and i in multi_map:
                m_vec = _probs_dict_to_vec(multi_map[i].get("probs", {}))
                comb[i] = 0.85 * m_vec + (float(vw) * 0.5) * vader_vecs[i] + max(0.05, 0.15 - float(vw) * 0.5) * hf_vecs[i]
        comb = comb / np.sum(comb, axis=-1, keepdims=True)
        y_hat = [LABELS_ORDER[int(np.argmax(row))] for row in comb]
        f1 = float(f1_score(dev_labels, y_hat, labels=LABELS_ORDER, average="macro", zero_division=0))
        if f1 > best_f1:
            best_f1 = f1
            best_vw = round(float(vw), 2)

    best_hw = round(1.0 - best_vw, 2)
    comb_best = best_vw * vader_vecs + best_hw * hf_vecs
    for i in range(len(dev_texts)):
        if langs[i] == "hinglish" and i in multi_map:
            m_vec = _probs_dict_to_vec(multi_map[i].get("probs", {}))
            comb_best[i] = 0.85 * m_vec + (best_vw * 0.5) * vader_vecs[i] + max(0.05, 0.15 - best_vw * 0.5) * hf_vecs[i]
    comb_best = comb_best / np.sum(comb_best, axis=-1, keepdims=True)

    # 2. Fit TemperatureScaler on dev probabilities
    scaler = TemperatureScaler()
    best_temp = scaler.fit(comb_best, dev_labels)
    cal_probs = scaler.transform(comb_best)
    cal_confs = [float(np.max(row)) for row in cal_probs]
    cal_preds = [LABELS_ORDER[int(np.argmax(row))] for row in cal_probs]

    # 3. Pick uncertain threshold on dev set ensuring high decided accuracy without excessive abstention
    best_thresh = 0.60
    best_score = -1.0
    for thr in np.linspace(0.50, 0.72, 12):
        decided_idx = [i for i, c in enumerate(cal_confs) if c >= float(thr)]
        if len(decided_idx) < max(5, int(len(dev_labels) * 0.4)):
            continue
        d_acc = float(
            accuracy_score(
                [dev_labels[i] for i in decided_idx],
                [cal_preds[i] for i in decided_idx],
            )
        )
        coverage = len(decided_idx) / len(dev_labels)
        utility = d_acc * 0.7 + coverage * 0.3
        if utility > best_score:
            best_score = utility
            best_thresh = round(float(thr), 2)

    pre_cal_table = build_calibration_table([float(np.max(r)) for r in comb_best], dev_labels, cal_preds)
    post_cal_table = build_calibration_table(cal_confs, dev_labels, cal_preds)

    tuned = {
        "vader_weight": best_vw,
        "hf_weight": best_hw,
        "multilingual_hf_weight": 0.85,
        "temperature": best_temp,
        "uncertain_confidence_threshold": best_thresh,
        "dev_macro_f1_raw": round(best_f1, 4),
        "dev_calibration_before": pre_cal_table,
        "dev_calibration_after": post_cal_table,
    }

    if save_report:
        out_path = ROOT_DIR / "eval" / "results" / "ensemble_calibration.json"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(tuned, indent=2), encoding="utf-8")

    return tuned
