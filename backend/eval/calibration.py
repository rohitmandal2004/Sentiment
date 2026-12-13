"""
backend/eval/calibration.py
---------------------------
Probability calibration (temperature scaling) and calibration bucket reporting
fitted ONLY on the 60% dev set so confidence scores track empirical accuracy.
"""

from __future__ import annotations

from typing import Any

import numpy as np

LABELS_ORDER = ["positive", "neutral", "negative"]
LABEL_TO_IDX = {lbl: idx for idx, lbl in enumerate(LABELS_ORDER)}


def _softmax_with_temp(probs: np.ndarray, temperature: float) -> np.ndarray:
    """Apply temperature scaling in log-probability space."""
    clipped = np.clip(probs, 1e-7, 1.0)
    logits = np.log(clipped) / max(float(temperature), 1e-3)
    logits -= np.max(logits, axis=-1, keepdims=True)
    exp_l = np.exp(logits)
    return exp_l / np.sum(exp_l, axis=-1, keepdims=True)


class TemperatureScaler:
    """
    Fits a single positive scalar `temperature` T on dev-set probabilities
    to minimize multiclass Negative Log-Likelihood (cross-entropy).
    """

    def __init__(self, temperature: float = 1.0) -> None:
        self.temperature = float(temperature)

    def fit(self, probs: np.ndarray, y_true: list[str]) -> float:
        """Fit T using a two-stage grid search on dev probabilities ONLY."""
        if len(probs) == 0 or len(y_true) == 0:
            self.temperature = 1.0
            return self.temperature

        targets = np.array([LABEL_TO_IDX.get(lbl, 1) for lbl in y_true], dtype=np.int64)
        idx_rows = np.arange(len(targets))

        def objective(t: float) -> float:
            scaled = _softmax_with_temp(probs, t)
            p_true = np.clip(scaled[idx_rows, targets], 1e-7, 1.0)
            nll_val = float(-np.mean(np.log(p_true)))
            confs = [float(np.max(row)) for row in scaled]
            preds = [LABELS_ORDER[int(np.argmax(row))] for row in scaled]
            ece_val = build_calibration_table(confs, y_true, preds)["ece"]
            # Balance proper scoring (NLL) with empirical calibration (ECE)
            return nll_val + 1.5 * ece_val

        # Coarse grid [0.4, 2.5] then fine grid around best candidate
        coarse_grid = np.linspace(0.4, 2.5, 43)
        best_t = min(coarse_grid, key=objective)
        fine_low = max(0.3, float(best_t) - 0.12)
        fine_high = min(3.0, float(best_t) + 0.12)
        fine_grid = np.linspace(fine_low, fine_high, 49)
        best_t = float(min(fine_grid, key=objective))

        self.temperature = round(best_t, 4)
        return self.temperature

    def transform(self, probs: np.ndarray) -> np.ndarray:
        """Return temperature-scaled probability matrix."""
        arr = np.asarray(probs, dtype=np.float64)
        if arr.ndim == 1:
            arr = arr[None, :]
            return _softmax_with_temp(arr, self.temperature)[0]
        return _softmax_with_temp(arr, self.temperature)


def build_calibration_table(
    confidences: list[float],
    y_true: list[str],
    y_pred: list[str],
    n_bins: int = 5,
) -> dict[str, Any]:
    """
    Build calibration buckets (confidence bucket vs actual accuracy) and ECE.
    """
    if not confidences or not y_true or not y_pred:
        return {"ece": 0.0, "buckets": []}

    edges = np.linspace(0.0, 1.0, n_bins + 1)
    buckets: list[dict[str, Any]] = []
    total = len(y_true)
    ece = 0.0

    confs = np.asarray(confidences, dtype=np.float64)
    correct = np.array([1.0 if yt == yp else 0.0 for yt, yp in zip(y_true, y_pred)], dtype=np.float64)

    for b in range(n_bins):
        low = float(edges[b])
        high = float(edges[b + 1])
        if b == n_bins - 1:
            mask = (confs >= low) & (confs <= high)
        else:
            mask = (confs >= low) & (confs < high)

        cnt = int(np.sum(mask))
        if cnt == 0:
            buckets.append(
                {
                    "bucket": f"{int(low * 100)}-{int(high * 100)}%",
                    "lower": round(low, 2),
                    "upper": round(high, 2),
                    "count": 0,
                    "avg_confidence": None,
                    "actual_accuracy": None,
                    "gap": None,
                }
            )
            continue

        avg_conf = float(np.mean(confs[mask]))
        acc = float(np.mean(correct[mask]))
        gap = abs(avg_conf - acc)
        ece += (cnt / total) * gap

        buckets.append(
            {
                "bucket": f"{int(low * 100)}-{int(high * 100)}%",
                "lower": round(low, 2),
                "upper": round(high, 2),
                "count": cnt,
                "avg_confidence": round(avg_conf, 4),
                "actual_accuracy": round(acc, 4),
                "gap": round(gap, 4),
            }
        )

    return {
        "ece": round(float(ece), 4),
        "buckets": buckets,
    }
