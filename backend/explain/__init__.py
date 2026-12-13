"""Stage 7: Per-review Explainability and Dataset Quality Reporting."""

from backend.explain.explainer import build_quality_report, explain_review

__all__ = ["explain_review", "build_quality_report"]
