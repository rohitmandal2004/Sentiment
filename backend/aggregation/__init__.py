"""Stage 4: Fair Statistical Aggregation, Intervals, and Dataset-Scoped Ranking."""

from backend.aggregation.stats import (
    DateRangeMismatchError,
    bayesian_shrinkage_interval,
    check_date_range_overlap,
    compare_score_intervals,
    ensure_single_dataset_scope,
    load_aggregation_config,
    wilson_score_interval,
)

__all__ = [
    "load_aggregation_config",
    "wilson_score_interval",
    "bayesian_shrinkage_interval",
    "compare_score_intervals",
    "ensure_single_dataset_scope",
    "DateRangeMismatchError",
    "check_date_range_overlap",
]
