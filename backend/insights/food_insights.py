"""
backend/insights/food_insights.py
---------------------------------
Step 5 Food Delivery Insights (real numbers + deterministic templates only):
  - `app_type` classification (`restaurant_delivery` vs `quick_commerce`) from `config/food_delivery.json`
  - Biggest strength and weakness per app (by `platform_score` aspects)
  - Which party (`platform`, `delivery_partner`, `restaurant`) gets the most complaints per app
  - Peak complaint themes (late delivery, refund delays, fee complaints, etc.) with counts & trends
  - Sentiment spikes with dates and the top aspect driving each spike
  - Observational time-of-month and festival-period effects clearly labeled `"possible"`
"""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path
from typing import Any

import pandas as pd

from backend.nlp_pipeline import (
    ASPECT_LABELS,
    PLATFORM_ASPECTS,
    compute_feature_breakdown,
    compute_monthly_trend_with_spikes,
    compute_party_complaint_breakdown,
    compute_ranking,
    load_food_delivery_config,
)

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
FOOD_CONFIG_PATH = PROJECT_ROOT / "config" / "food_delivery.json"

COMPLAINT_THEME_LABELS = {
    "delivery_time": "Late Delivery Complaints",
    "pricing_fees": "Fee & Surge Complaints",
    "customer_support": "Refund & Support Delays",
    "app_experience": "App Crash & Payment Glitches",
    "food_quality": "Cold / Stale Food Complaints",
    "packaging": "Spilled & Damaged Packaging",
    "order_accuracy": "Wrong / Missing Items",
    "delivery_partner": "Delivery Partner Behaviour",
    "offers": "Coupon & Offer Failures",
}


def load_app_types(config_path: Path = FOOD_CONFIG_PATH) -> dict[str, dict[str, Any]]:
    """Load `app_types` (`restaurant_delivery`, `quick_commerce`) from `config/food_delivery.json`."""
    cfg = load_food_delivery_config(config_path)
    return cfg.get("app_types") or {
        "restaurant_delivery": {
            "label": "Restaurant Delivery",
            "apps": ["Zomato", "Swiggy"],
        },
        "quick_commerce": {
            "label": "Quick Commerce & Groceries",
            "apps": ["Blinkit", "Zepto", "BigBasket"],
        },
    }


def get_app_type(app_name: str, config_path: Path = FOOD_CONFIG_PATH) -> tuple[str, str]:
    """Return `(app_type_key, display_label)` for an app name."""
    target = (app_name or "").strip().lower()
    app_types = load_app_types(config_path)
    for type_key, info in app_types.items():
        apps_lower = {str(a).strip().lower() for a in info.get("apps", [])}
        if target in apps_lower:
            return type_key, str(info.get("label") or type_key)
    # Reasonable fallback for custom uploaded restaurant delivery apps
    return "restaurant_delivery", "Restaurant Delivery"


def _compute_peak_complaint_themes(
    reviews_df: pd.DataFrame,
    aspects_df: pd.DataFrame,
) -> list[dict[str, Any]]:
    """Count negative mentions per food-delivery complaint theme + trend direction."""
    if len(aspects_df) == 0:
        return []

    neg = aspects_df[aspects_df["sentiment_label"] == "negative"].copy()
    if len(neg) == 0:
        return []

    date_lookup: dict[int, str] = {}
    if len(reviews_df) > 0 and "id" in reviews_df.columns and "date" in reviews_df.columns:
        date_lookup = {
            int(r["id"]): str(r["date"])[:7]
            for r in reviews_df[["id", "date"]].to_dict(orient="records")
        }

    if "review_id" in neg.columns:
        neg["month"] = neg["review_id"].map(lambda rid: date_lookup.get(int(rid), ""))
    else:
        neg["month"] = ""

    all_months = sorted({m for m in neg["month"].tolist() if m})
    mid_idx = max(1, len(all_months) // 2)
    early_months = set(all_months[:mid_idx])
    late_months = set(all_months[mid_idx:])

    themes: list[dict[str, Any]] = []
    total_neg = int(len(neg))
    for asp, grp in neg.groupby("aspect"):
        cnt = int(len(grp))
        early_cnt = int(grp["month"].isin(early_months).sum()) if late_months else cnt
        late_cnt = int(grp["month"].isin(late_months).sum()) if late_months else 0
        if not late_months or early_cnt == 0:
            trend = "stable"
        elif late_cnt > early_cnt * 1.15:
            trend = "rising"
        elif late_cnt < early_cnt * 0.85:
            trend = "falling"
        else:
            trend = "stable"

        themes.append(
            {
                "aspect": str(asp),
                "theme": COMPLAINT_THEME_LABELS.get(str(asp), str(asp).replace("_", " ").title()),
                "complaint_count": cnt,
                "share_pct": round(cnt / total_neg * 100.0, 1) if total_neg else 0.0,
                "trend": trend,
                "early_count": early_cnt,
                "late_count": late_cnt,
            }
        )

    themes.sort(key=lambda t: t["complaint_count"], reverse=True)
    return themes


def _compute_calendar_effects(app_reviews: pd.DataFrame) -> dict[str, Any]:
    """
    Inspect time-of-month (days 1-10 vs 11-20 vs 21-31) and Oct-Nov festival
    window negative-review rates, ALWAYS labeled `'possible'` (observational only).
    """
    if len(app_reviews) < 15 or "date" not in app_reviews.columns:
        return {
            "status": "insufficient_data",
            "time_of_month": None,
            "festival_period": None,
        }

    parsed = pd.to_datetime(app_reviews["date"], errors="coerce")
    valid = app_reviews[parsed.notna()].copy()
    if len(valid) < 15:
        return {"status": "insufficient_data", "time_of_month": None, "festival_period": None}

    valid["day"] = parsed.loc[valid.index].dt.day
    valid["month_num"] = parsed.loc[valid.index].dt.month
    valid["is_neg"] = (valid["hf_label"] == "negative").astype(int)

    early = valid[valid["day"] <= 10]
    mid = valid[(valid["day"] >= 11) & (valid["day"] <= 20)]
    late = valid[valid["day"] >= 21]

    buckets = [
        ("start_of_month (days 1-10)", early),
        ("mid_month (days 11-20)", mid),
        ("end_of_month (days 21-31)", late),
    ]
    tom_stats = []
    for label, sub in buckets:
        if len(sub) >= 5:
            tom_stats.append(
                {
                    "period": label,
                    "review_count": int(len(sub)),
                    "negative_pct": round(float(sub["is_neg"].mean() * 100.0), 1),
                }
            )

    time_of_month = None
    if len(tom_stats) >= 2:
        highest = max(tom_stats, key=lambda x: x["negative_pct"])
        lowest = min(tom_stats, key=lambda x: x["negative_pct"])
        diff = round(highest["negative_pct"] - lowest["negative_pct"], 1)
        time_of_month = {
            "status": "possible",
            "buckets": tom_stats,
            "summary": (
                f"Possible time-of-month pattern: negative rate is {highest['negative_pct']}% during "
                f"{highest['period']} vs {lowest['negative_pct']}% during {lowest['period']} "
                f"(difference of {diff} percentage points; observational only, not proven)."
            ),
        }

    # Indian festival season months (Oct-Nov: Navratri / Dussehra / Diwali)
    fest = valid[valid["month_num"].isin([10, 11])]
    non_fest = valid[~valid["month_num"].isin([10, 11])]
    festival_period = None
    if len(fest) >= 5 and len(non_fest) >= 5:
        fest_neg = round(float(fest["is_neg"].mean() * 100.0), 1)
        other_neg = round(float(non_fest["is_neg"].mean() * 100.0), 1)
        delta = round(fest_neg - other_neg, 1)
        festival_period = {
            "status": "possible",
            "festival_months": ["October", "November"],
            "festival_review_count": int(len(fest)),
            "festival_negative_pct": fest_neg,
            "non_festival_review_count": int(len(non_fest)),
            "non_festival_negative_pct": other_neg,
            "delta_pct": delta,
            "summary": (
                f"Possible festival-period effect (Oct–Nov): negative rate is {fest_neg}% "
                f"({len(fest)} reviews) vs {other_neg}% in non-festival months "
                f"({len(non_fest)} reviews; observational only, not proven)."
            ),
        }

    return {
        "status": "possible",
        "time_of_month": time_of_month,
        "festival_period": festival_period,
    }


def build_food_delivery_insights(
    reviews_df: pd.DataFrame,
    aspects_df: pd.DataFrame,
    app_name: str | None = None,
) -> dict[str, Any]:
    """
    Generate template-driven Indian food-delivery insights strictly from real numbers.
    Separates rankings cleanly by `app_type` (`restaurant_delivery` vs `quick_commerce`).
    """
    if len(reviews_df) == 0:
        return {
            "per_app": [],
            "peak_complaint_themes": [],
            "rankings_by_app_type": {},
        }

    app_types_cfg = load_app_types()
    rankings_by_type: dict[str, list[dict[str, Any]]] = {}
    for type_key in app_types_cfg:
        type_apps = {str(a).lower() for a in app_types_cfg[type_key].get("apps", [])}
        sub_r = reviews_df[reviews_df["app_name"].str.lower().isin(type_apps)].copy()
        if len(sub_r) > 0:
            sub_a = (
                aspects_df[aspects_df["app_name"].str.lower().isin(type_apps)].copy()
                if len(aspects_df) > 0
                else aspects_df
            )
            rankings_by_type[type_key] = compute_ranking(sub_r, sub_a, score_mode="platform")
        else:
            rankings_by_type[type_key] = []

    target_apps = (
        [app_name]
        if app_name
        else sorted(reviews_df["app_name"].unique().tolist())
    )
    per_app_insights: list[dict[str, Any]] = []

    for app in target_apps:
        app_rev = reviews_df[reviews_df["app_name"].str.lower() == app.lower()]
        if len(app_rev) == 0:
            continue

        app_type_key, app_type_label = get_app_type(app)
        fb = compute_feature_breakdown(app, aspects_df)
        reliable_plat = [
            f for f in fb.values() if f["status"] == "ok" and f["aspect"] in PLATFORM_ASPECTS
        ]
        reliable_all = [f for f in fb.values() if f["status"] == "ok"]
        pool = reliable_plat if reliable_plat else reliable_all

        if pool:
            best_asp = max(pool, key=lambda x: float(x["score_100"]))
            worst_asp = min(pool, key=lambda x: float(x["score_100"]))
            strength = {
                "aspect": best_asp["aspect"],
                "label": ASPECT_LABELS.get(best_asp["aspect"], best_asp["aspect"]),
                "score_100": best_asp["score_100"],
                "mentions": best_asp["mentions"],
                "sentence": (
                    f"{app}'s biggest platform strength is {ASPECT_LABELS.get(best_asp['aspect'], best_asp['aspect'])} "
                    f"({best_asp['score_100']:+.1f} across {best_asp['mentions']} mentions)."
                ),
            }
            weakness = {
                "aspect": worst_asp["aspect"],
                "label": ASPECT_LABELS.get(worst_asp["aspect"], worst_asp["aspect"]),
                "score_100": worst_asp["score_100"],
                "mentions": worst_asp["mentions"],
                "sentence": (
                    f"{app}'s biggest platform weakness is {ASPECT_LABELS.get(worst_asp['aspect'], worst_asp['aspect'])} "
                    f"({worst_asp['score_100']:+.1f} across {worst_asp['mentions']} mentions)."
                ),
            }
        else:
            strength = {"aspect": None, "sentence": f"{app} has insufficient reliable aspect mentions."}
            weakness = {"aspect": None, "sentence": f"{app} has insufficient reliable aspect mentions."}

        party_info = compute_party_complaint_breakdown(app, aspects_df)
        dom_party = party_info.get("dominant_complaint_party")
        top_party_obj = (party_info.get("parties") or [{}])[0]
        if dom_party:
            party_summary = (
                f"Most negative mentions for {app} point to '{dom_party.replace('_', ' ')}' "
                f"({top_party_obj.get('share_pct', 0)}% of {party_info['total_negative_mentions']} complaints)."
            )
        else:
            party_summary = f"No negative party complaints recorded for {app}."

        # Spikes + top aspect driving each spike
        trend, spike_meta = compute_monthly_trend_with_spikes(reviews_df, app)
        spike_details = []
        app_neg_asp = (
            aspects_df[
                (aspects_df["app_name"].str.lower() == app.lower())
                & (aspects_df["sentiment_label"] == "negative")
            ].copy()
            if len(aspects_df) > 0
            else pd.DataFrame()
        )
        rev_month_map = {
            int(r["id"]): str(r["date"])[:7]
            for r in app_rev[["id", "date"]].to_dict(orient="records")
        }
        if len(app_neg_asp) > 0 and "review_id" in app_neg_asp.columns:
            app_neg_asp["month"] = app_neg_asp["review_id"].map(lambda rid: rev_month_map.get(int(rid), ""))

        for alert in spike_meta.get("alerts", []):
            m_str = alert["month"]
            top_driver = None
            top_driver_cnt = 0
            if len(app_neg_asp) > 0 and "month" in app_neg_asp.columns:
                sub_m = app_neg_asp[app_neg_asp["month"] == m_str]
                if len(sub_m) > 0:
                    asp_counts = Counter(sub_m["aspect"].tolist())
                    top_driver, top_driver_cnt = asp_counts.most_common(1)[0]
            spike_details.append(
                {
                    **alert,
                    "top_driving_aspect": top_driver,
                    "top_driving_aspect_label": ASPECT_LABELS.get(top_driver, top_driver) if top_driver else None,
                    "top_driving_aspect_mentions": int(top_driver_cnt),
                }
            )

        calendar_effects = _compute_calendar_effects(app_rev)

        per_app_insights.append(
            {
                "app_name": app,
                "app_type": app_type_key,
                "app_type_label": app_type_label,
                "review_count": int(len(app_rev)),
                "platform_strength": strength,
                "platform_weakness": weakness,
                "top_complaint_party": dom_party,
                "party_complaint_summary": party_summary,
                "party_complaints": party_info,
                "sentiment_spikes": spike_details,
                "calendar_effects": calendar_effects,
            }
        )

    peak_themes = _compute_peak_complaint_themes(reviews_df, aspects_df)

    return {
        "per_app": per_app_insights,
        "peak_complaint_themes": peak_themes,
        "rankings_by_app_type": rankings_by_type,
        "app_types_meta": app_types_cfg,
    }
