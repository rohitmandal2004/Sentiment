"""
backend/aggregation/stats.py
----------------------------
Stage 4 statistical primitives for fair, beginner-friendly aggregation & ranking:

1. Wilson Score Interval (for positive review rate %):
   Unlike raw percentage (which makes 2/2 = 100% look better than 90/100 = 90%),
   the Wilson score interval produces a conservative lower and upper bound that
   is wide for small sample sizes and tight when review_count is large.

2. Bayesian Shrinkage Average (Empirical Bayes):
   Pulls noisy small-sample averages toward the overall dataset mean:
       shrunk = (n * raw_mean + m * global_mean) / (n + m)
   where `n` is the app/feature sample count and `m` is `bayesian_prior_strength`
   from `config/settings.yaml`. Confidence bounds combine pooled variance with
   sample size so low-volume apps visibly show wider intervals.

3. Significance / Overlap Check:
   Two apps with heavily overlapping intervals (overlap >= threshold of the
   narrower interval, or mutual containment of point estimates) are explicitly
   marked `"not significant"` instead of claiming a false winner.

4. Dataset / Domain Scope Guard:
   Ensures rankings and comparisons never mix reviews from multiple datasets
   or domains in one calculation.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Sequence

import numpy as np
import pandas as pd
import yaml

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
SETTINGS_PATH = PROJECT_ROOT / "config" / "settings.yaml"

_DEFAULT_AGG_CONFIG: dict[str, Any] = {
    "min_reviews_for_feature": 10,
    "min_reviews_for_full_confidence": 50,
    "wilson_z": 1.96,
    "spike_std_multiplier": 1.5,
    "bayesian_prior_strength": 20.0,
    "significance_overlap_threshold": 0.50,
    "rolling_window_months": 3,
}

_AGG_CONFIG_CACHE_KEY: tuple[str, int | None] | None = None
_AGG_CONFIG_CACHE_VAL: dict[str, Any] | None = None


def load_aggregation_config() -> dict[str, Any]:
    """Load Stage 4 aggregation settings from config/settings.yaml (cached by path + mtime)."""
    global _AGG_CONFIG_CACHE_KEY, _AGG_CONFIG_CACHE_VAL
    path = SETTINGS_PATH
    mtime_ns = path.stat().st_mtime_ns if path.exists() else None
    key = (str(path), mtime_ns)
    if _AGG_CONFIG_CACHE_KEY == key and _AGG_CONFIG_CACHE_VAL is not None:
        return dict(_AGG_CONFIG_CACHE_VAL)

    cfg = dict(_DEFAULT_AGG_CONFIG)
    if mtime_ns is not None:
        with open(path, "r", encoding="utf-8") as fh:
            raw = yaml.safe_load(fh) or {}
        section = raw.get("aggregation") or {}
        for k, default_val in _DEFAULT_AGG_CONFIG.items():
            if k in section and section[k] is not None:
                cfg[k] = type(default_val)(section[k])

    _AGG_CONFIG_CACHE_KEY = key
    _AGG_CONFIG_CACHE_VAL = cfg
    return dict(cfg)


def wilson_score_interval(
    successes: int,
    total: int,
    z: float | None = None,
    scale: float = 100.0,
    decimals: int = 2,
) -> dict[str, Any]:
    """
    Compute the Wilson score confidence interval for a binomial proportion.

    Returns `{value, lower_bound, upper_bound, review_count}` scaled by `scale`
    (default 0..100%). Always safe when `total == 0`.
    """
    if z is None:
        z = float(load_aggregation_config()["wilson_z"])

    n = int(max(0, total))
    k = int(max(0, min(successes, n)))
    if n == 0:
        return {
            "value": 0.0,
            "lower_bound": 0.0,
            "upper_bound": 0.0,
            "review_count": 0,
        }

    p = k / float(n)
    z2 = float(z) ** 2
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    half_width = (float(z) / denom) * math.sqrt((p * (1.0 - p)) / n + z2 / (4.0 * n * n))

    low = max(0.0, center - half_width) * scale
    high = min(1.0, center + half_width) * scale
    val = p * scale
    return {
        "value": round(val, decimals),
        "lower_bound": round(low, decimals),
        "upper_bound": round(high, decimals),
        "review_count": n,
    }


def bayesian_shrinkage_interval(
    values: Sequence[float] | np.ndarray | pd.Series,
    global_mean: float,
    global_std: float,
    prior_strength: float | None = None,
    z: float | None = None,
    min_bound: float = -100.0,
    max_bound: float = 100.0,
    decimals: int = 2,
) -> dict[str, Any]:
    """
    Compute Bayesian (shrinkage) average and confidence interval around it.

    Formula:
      shrunk_value = (n * raw_mean + m * global_mean) / (n + m)
      pooled_var   = ((max(n - 1, 0) * sample_var) + m * global_var) / (max(n - 1, 0) + m)
      se           = sqrt(pooled_var / max(n, 1))
      bounds       = shrunk_value +/- z * se  (clamped to [min_bound, max_bound])

    Every returned dict includes `{value, raw_value, lower_bound, upper_bound, review_count}`.
    """
    cfg = load_aggregation_config()
    m = float(cfg["bayesian_prior_strength"] if prior_strength is None else prior_strength)
    z_val = float(cfg["wilson_z"] if z is None else z)

    arr = np.asarray(list(values), dtype=float)
    arr = arr[~np.isnan(arr)]
    n = int(len(arr))

    if n == 0:
        fallback_val = max(min_bound, min(max_bound, float(global_mean)))
        half_w = z_val * max(float(global_std), 0.0)
        return {
            "value": round(fallback_val, decimals),
            "raw_value": 0.0,
            "lower_bound": round(max(min_bound, fallback_val - half_w), decimals),
            "upper_bound": round(min(max_bound, fallback_val + half_w), decimals),
            "review_count": 0,
        }

    raw_mean = float(np.mean(arr))
    shrunk = (n * raw_mean + m * float(global_mean)) / (n + m) if (n + m) > 0 else raw_mean

    sample_var = float(np.var(arr, ddof=1)) if n > 1 else float(global_std) ** 2
    global_var = float(global_std) ** 2
    dof = max(n - 1, 0)
    pooled_var = (
        (dof * sample_var + m * global_var) / (dof + m)
        if (dof + m) > 0
        else sample_var
    )
    se = math.sqrt(max(pooled_var, 0.0) / n)

    low = max(min_bound, shrunk - z_val * se)
    high = min(max_bound, shrunk + z_val * se)
    return {
        "value": round(shrunk, decimals),
        "raw_value": round(raw_mean, decimals),
        "lower_bound": round(low, decimals),
        "upper_bound": round(high, decimals),
        "review_count": n,
    }


def compare_score_intervals(
    score_a: dict[str, Any],
    score_b: dict[str, Any],
    overlap_threshold: float | None = None,
) -> dict[str, Any]:
    """
    Compare two `{value, lower_bound, upper_bound}` intervals to judge whether
    the difference between two ranked items is statistically meaningful.

    Rule:
      - Compute `overlap = max(0, min(high_a, high_b) - max(low_a, low_b))`.
      - Divide by the narrower interval's width (`min_span`) -> `overlap_ratio`.
      - Mark `"not significant"` when `overlap_ratio >= overlap_threshold` OR when
        both point estimates lie inside the other item's confidence interval.
    """
    if overlap_threshold is None:
        overlap_threshold = float(load_aggregation_config()["significance_overlap_threshold"])

    a_val = float(score_a["value"])
    a_low = float(score_a["lower_bound"])
    a_high = float(score_a["upper_bound"])
    b_val = float(score_b["value"])
    b_low = float(score_b["lower_bound"])
    b_high = float(score_b["upper_bound"])

    overlap = max(0.0, min(a_high, b_high) - max(a_low, b_low))
    span_a = max(0.0, a_high - a_low)
    span_b = max(0.0, b_high - b_low)
    min_span = min(span_a, span_b)

    if min_span > 0:
        overlap_ratio = round(overlap / min_span, 3)
    else:
        overlap_ratio = 1.0 if a_val == b_val else 0.0

    mutual_containment = (a_low <= b_val <= a_high) and (b_low <= a_val <= b_high)
    not_significant = (overlap_ratio >= overlap_threshold) or mutual_containment

    return {
        "status": "not significant" if not_significant else "significant",
        "is_significant": not not_significant,
        "overlap_ratio": overlap_ratio,
        "overlap_width": round(overlap, 2),
    }


def ensure_single_dataset_scope(
    reviews_df: pd.DataFrame,
    aspects_df: pd.DataFrame | None = None,
    dataset_id: str | None = None,
    domain: str | None = None,
) -> tuple[pd.DataFrame, pd.DataFrame | None, str, str]:
    """
    Enforce Stage 4 rule: 'Compare only within one dataset or domain.
    Never mix datasets in a ranking.'

    - If `dataset_id` or `domain` is passed and matching columns exist, filter to it.
    - If multiple distinct `dataset_id` or `domain` values remain in the frame,
      raise ValueError so callers fail loudly rather than mixing incompatible scales.
    """
    r_df = reviews_df.copy()
    a_df = aspects_df.copy() if aspects_df is not None else None

    if "dataset_id" in r_df.columns and dataset_id is not None:
        r_df = r_df[r_df["dataset_id"].astype(str) == str(dataset_id)].copy()
        if a_df is not None and "dataset_id" in a_df.columns:
            a_df = a_df[a_df["dataset_id"].astype(str) == str(dataset_id)].copy()

    if "domain" in r_df.columns and domain is not None:
        r_df = r_df[r_df["domain"].astype(str) == str(domain)].copy()
        if a_df is not None and "domain" in a_df.columns:
            a_df = a_df[a_df["domain"].astype(str) == str(domain)].copy()

    if "dataset_id" in r_df.columns and len(r_df) > 0:
        unique_ds = sorted({str(v) for v in r_df["dataset_id"].dropna().tolist()})
        if len(unique_ds) > 1:
            raise ValueError(
                f"Cannot mix multiple datasets in one ranking or comparison: {unique_ds}"
            )
        resolved_dataset = unique_ds[0]
    else:
        resolved_dataset = dataset_id or "default"

    if "domain" in r_df.columns and len(r_df) > 0:
        unique_dom = sorted({str(v) for v in r_df["domain"].dropna().tolist()})
        if len(unique_dom) > 1:
            raise ValueError(
                f"Cannot mix multiple domains in one ranking or comparison: {unique_dom}"
            )
        resolved_domain = unique_dom[0]
    else:
        resolved_domain = domain or "food_delivery"

    return r_df, a_df, resolved_dataset, resolved_domain


class DateRangeMismatchError(ValueError):
    """Raised when ranked/compared apps span non-overlapping or very different time periods."""

    def __init__(
        self,
        message: str,
        suggested_common_range: dict[str, str] | None = None,
        per_app_ranges: dict[str, dict[str, Any]] | None = None,
    ) -> None:
        super().__init__(message)
        self.suggested_common_range = suggested_common_range
        self.per_app_ranges = per_app_ranges or {}


def check_date_range_overlap(
    reviews_df: pd.DataFrame,
    aspects_df: pd.DataFrame | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    min_overlap_ratio: float = 0.25,
    enforce: bool = True,
) -> tuple[pd.DataFrame, pd.DataFrame | None, dict[str, Any]]:
    """
    Filter by optional `[start_date, end_date]` and verify that apps being
    ranked or compared cover overlapping time periods.

    Raises `DateRangeMismatchError` when apps cover disjoint or heavily
    non-overlapping date ranges (`overlap_days == 0` or `< 25%` of union span
    when span >= 30 days) so the UI asks the user to choose a common range.
    """
    r_df = reviews_df.copy()
    a_df = aspects_df.copy() if aspects_df is not None else None

    if len(r_df) == 0 or "date" not in r_df.columns:
        return r_df, a_df, {"has_mismatch": False, "per_app_ranges": {}, "suggested_common_range": None}

    if start_date:
        r_df = r_df[r_df["date"].astype(str).str.slice(0, 10) >= str(start_date)[:10]].copy()
    if end_date:
        r_df = r_df[r_df["date"].astype(str).str.slice(0, 10) <= str(end_date)[:10]].copy()

    if (start_date or end_date) and a_df is not None and "review_id" in a_df.columns and "id" in r_df.columns:
        kept_ids = set(r_df["id"].tolist())
        a_df = a_df[a_df["review_id"].isin(kept_ids)].copy()

    if len(r_df) == 0:
        return r_df, a_df, {"has_mismatch": False, "per_app_ranges": {}, "suggested_common_range": None}

    parsed = pd.to_datetime(r_df["date"], errors="coerce")
    valid = r_df[parsed.notna()].copy()
    if len(valid) == 0:
        return r_df, a_df, {"has_mismatch": False, "per_app_ranges": {}, "suggested_common_range": None}

    valid["_dt"] = parsed.loc[valid.index]
    per_app: dict[str, dict[str, Any]] = {}
    min_dates = []
    max_dates = []

    for app_name, grp in valid.groupby("app_name"):
        mn = grp["_dt"].min()
        mx = grp["_dt"].max()
        per_app[str(app_name)] = {
            "min_date": mn.strftime("%Y-%m-%d"),
            "max_date": mx.strftime("%Y-%m-%d"),
            "span_days": int((mx - mn).days) + 1,
        }
        min_dates.append(mn)
        max_dates.append(mx)

    if len(per_app) < 2:
        return r_df, a_df, {"has_mismatch": False, "per_app_ranges": per_app, "suggested_common_range": None}

    overlap_start = max(min_dates)
    overlap_end = min(max_dates)
    union_start = min(min_dates)
    union_end = max(max_dates)
    union_days = max(1, int((union_end - union_start).days) + 1)
    overlap_days = max(0, int((overlap_end - overlap_start).days) + 1) if overlap_end >= overlap_start else 0
    overlap_ratio = round(overlap_days / float(union_days), 3)

    suggested = (
        {
            "start_date": overlap_start.strftime("%Y-%m-%d"),
            "end_date": overlap_end.strftime("%Y-%m-%d"),
        }
        if overlap_days > 0
        else None
    )

    has_mismatch = (overlap_days == 0) or (union_days >= 30 and overlap_ratio < min_overlap_ratio)
    meta = {
        "has_mismatch": has_mismatch,
        "overlap_days": overlap_days,
        "union_days": union_days,
        "overlap_ratio": overlap_ratio,
        "per_app_ranges": per_app,
        "suggested_common_range": suggested,
    }

    if enforce and has_mismatch:
        ranges_desc = "; ".join(f"{k}: {v['min_date']}..{v['max_date']}" for k, v in per_app.items())
        raise DateRangeMismatchError(
            f"Apps cover very different or non-overlapping time periods ({ranges_desc}). "
            "Please select a common start_date and end_date range to rank or compare fairly.",
            suggested_common_range=suggested,
            per_app_ranges=per_app,
        )

    return r_df, a_df, meta
