import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ASPECT_KEYWORDS,
  clauseMatchesAspect,
  getClauseSentiment,
  splitIntoClauses,
} from "./reviewDrilldown.js";

export const FEATURE_OPTIONS = Object.keys(ASPECT_KEYWORDS);

export const ASPECT_DISPLAY_LABELS = {
  delivery_time: "Delivery Time",
  food_quality: "Food Quality",
  packaging: "Packaging",
  order_accuracy: "Order Accuracy",
  delivery_partner: "Delivery Partner",
  app_experience: "App Experience",
  customer_support: "Customer Support",
  pricing_fees: "Pricing & Fees",
  offers: "Offers",
};

export function useDashboardFilters() {
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo(
    () => ({
      app: searchParams.get("app") || "all",
      from: searchParams.get("from") || "",
      to: searchParams.get("to") || "",
      feature: searchParams.get("feature") || "all",
      city: searchParams.get("city") || "all",
      orderType: searchParams.get("order_type") || "all",
      appType: searchParams.get("app_type") || "all",
    }),
    [searchParams]
  );

  const setFilters = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams);
      const merged = { ...filters, ...patch };

      if (!merged.app || merged.app === "all") next.delete("app");
      else next.set("app", merged.app);

      if (!merged.from) next.delete("from");
      else next.set("from", merged.from);

      if (!merged.to) next.delete("to");
      else next.set("to", merged.to);

      if (!merged.feature || merged.feature === "all") next.delete("feature");
      else next.set("feature", merged.feature);

      if (!merged.city || merged.city === "all") next.delete("city");
      else next.set("city", merged.city);

      if (!merged.orderType || merged.orderType === "all") next.delete("order_type");
      else next.set("order_type", merged.orderType);

      if (!merged.appType || merged.appType === "all") next.delete("app_type");
      else next.set("app_type", merged.appType);

      setSearchParams(next, { replace: true });
    },
    [filters, searchParams, setSearchParams]
  );

  const clearFilters = useCallback(() => {
    const next = new URLSearchParams(searchParams);
    next.delete("app");
    next.delete("from");
    next.delete("to");
    next.delete("feature");
    next.delete("city");
    next.delete("order_type");
    next.delete("app_type");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const activeCount = useMemo(() => {
    let count = 0;
    if (filters.app && filters.app !== "all") count += 1;
    if (filters.from || filters.to) count += 1;
    if (filters.feature && filters.feature !== "all") count += 1;
    if (filters.city && filters.city !== "all") count += 1;
    if (filters.orderType && filters.orderType !== "all") count += 1;
    if (filters.appType && filters.appType !== "all") count += 1;
    return count;
  }, [filters]);

  return {
    filters,
    setFilters,
    clearFilters,
    activeCount,
    hasActiveFilters: activeCount > 0,
  };
}

export function normalizeDateBound(val, isEnd = false) {
  if (!val) return "";
  // Support YYYY-MM or YYYY-MM-DD cleanly
  if (/^\d{4}-\d{2}$/.test(val)) {
    return `${val}-${isEnd ? "31" : "01"}`;
  }
  return val;
}

export function matchesDateRange(dateStr, from, to) {
  if (!from && !to) return true;
  const d = (dateStr || "").slice(0, 10);
  if (!d) return false;
  const minBound = normalizeDateBound(from, false);
  const maxBound = normalizeDateBound(to, true);
  if (minBound && d < minBound) return false;
  if (maxBound && d > maxBound) return false;
  return true;
}

export function reviewMentionsFeature(review, feature) {
  if (!feature || feature === "all") return true;
  const clauses = splitIntoClauses(review.original_text || "");
  return clauses.some((c) => clauseMatchesAspect(c, feature));
}

function sentimentToSigned(label) {
  if (label === "positive") return 1;
  if (label === "negative") return -1;
  return 0;
}

function summarizeGroup(appName, appReviews) {
  const total = appReviews.length;
  if (total === 0) {
    return {
      app_name: appName,
      total_reviews: 0,
      positive_pct: 0,
      neutral_pct: 0,
      negative_pct: 0,
      avg_sentiment_score: 0,
      avg_star_rating: 0,
    };
  }
  let pos = 0;
  let neu = 0;
  let neg = 0;
  let scoreSum = 0;
  let starSum = 0;

  appReviews.forEach((r) => {
    if (r.hf_label === "positive") pos += 1;
    else if (r.hf_label === "negative") neg += 1;
    else neu += 1;
    scoreSum += Number(r.hf_signed_score) || 0;
    starSum += Number(r.rating) || 0;
  });

  return {
    app_name: appName,
    total_reviews: total,
    positive_pct: Number(((pos / total) * 100).toFixed(1)),
    neutral_pct: Number(((neu / total) * 100).toFixed(1)),
    negative_pct: Number(((neg / total) * 100).toFixed(1)),
    avg_sentiment_score: Number((scoreSum / total).toFixed(3)),
    avg_star_rating: Number((starSum / total).toFixed(2)),
  };
}

function computeAppFeaturesFromReviews(appReviews) {
  const result = {};
  FEATURE_OPTIONS.forEach((aspect) => {
    const scores = [];
    const emotions = {};
    appReviews.forEach((rev) => {
      const clauses = splitIntoClauses(rev.original_text || "");
      clauses.forEach((clause) => {
        if (clauseMatchesAspect(clause, aspect)) {
          const sent = getClauseSentiment(clause, rev.hf_label);
          scores.push(sentimentToSigned(sent));
          const emo = rev.emotion_label || "neutral";
          emotions[emo] = (emotions[emo] || 0) + 1;
        }
      });
    });

    const mentions = scores.length;
    const avg = mentions > 0 ? scores.reduce((a, b) => a + b, 0) / mentions : 0;
    const dominantEmotion =
      Object.entries(emotions).sort((a, b) => b[1] - a[1])[0]?.[0] || "neutral";

    result[aspect] = {
      aspect,
      mentions,
      score_100: Number((avg * 100).toFixed(1)),
      dominant_emotion: dominantEmotion,
    };
  });
  return result;
}

/**
 * Filter reviews and rebuild Overview + Ranking summaries client-side when filters are active.
 */
export function buildFilteredOverviewAndRanking(allReviews, filters, allAppNames = []) {
  const filtered = allReviews.filter((r) => {
    if (filters.app !== "all" && r.app_name.toLowerCase() !== filters.app.toLowerCase()) {
      return false;
    }
    if (filters.city && filters.city !== "all" && (r.city || "").trim().toLowerCase() !== filters.city.toLowerCase()) {
      return false;
    }
    if (filters.orderType && filters.orderType !== "all" && (r.order_type || "").trim().toLowerCase() !== filters.orderType.toLowerCase()) {
      return false;
    }
    if (!matchesDateRange(r.date, filters.from, filters.to)) return false;
    if (!reviewMentionsFeature(r, filters.feature)) return false;
    return true;
  });

  const targetApps =
    filters.app !== "all"
      ? [filters.app]
      : allAppNames.length > 0
      ? allAppNames
      : [...new Set(allReviews.map((r) => r.app_name))];

  const apps = [];
  const rankings = [];

  targetApps.forEach((appName) => {
    const appRevs = filtered.filter((r) => r.app_name.toLowerCase() === appName.toLowerCase());
    if (appRevs.length === 0) return;

    const summary = summarizeGroup(appName, appRevs);
    const featMap = computeAppFeaturesFromReviews(appRevs);
    const featureScoresObj = {};
    const mentionedScores = [];
    Object.values(featMap).forEach((f) => {
      featureScoresObj[f.aspect] = f.score_100;
      if (f.mentions > 0) mentionedScores.push(f.score_100);
    });

    const netSentiment = summary.positive_pct - summary.negative_pct;
    const avgFeatureScore =
      mentionedScores.length > 0
        ? mentionedScores.reduce((a, b) => a + b, 0) / mentionedScores.length
        : 0;
    const confidenceFactor = Math.min(1, summary.total_reviews / 50);
    const rawScore = 0.6 * netSentiment + 0.4 * avgFeatureScore;
    const finalScore = Number((rawScore * confidenceFactor).toFixed(2));

    const sortedFeats = Object.values(featMap)
      .filter((f) => f.mentions > 0)
      .sort((a, b) => b.score_100 - a.score_100);

    apps.push(summary);
    rankings.push({
      ...summary,
      net_sentiment: Number(netSentiment.toFixed(1)),
      avg_feature_score: Number(avgFeatureScore.toFixed(1)),
      confidence_factor: Number(confidenceFactor.toFixed(2)),
      final_score: finalScore,
      feature_scores: featureScoresObj,
      _sorted_feats: sortedFeats,
      rank_change: 0,
      score_change: 0,
    });
  });

  rankings.sort((a, b) => b.final_score - a.final_score);
  rankings.forEach((entry, idx) => {
    entry.rank = idx + 1;
    const feats = entry._sorted_feats;
    delete entry._sorted_feats;
    if (feats.length >= 2) {
      entry.reason =
        idx === 0
          ? `Ranks #${entry.rank} led by ${feats[0].aspect} (${feats[0].score_100 >= 0 ? "+" : ""}${feats[0].score_100}) with ${entry.positive_pct}% positive reviews.`
          : `Ranks #${entry.rank} with ${feats[0].aspect} (${feats[0].score_100 >= 0 ? "+" : ""}${feats[0].score_100}) strongest and ${feats[feats.length - 1].aspect} (${feats[feats.length - 1].score_100 >= 0 ? "+" : ""}${feats[feats.length - 1].score_100}) lowest.`;
    } else {
      entry.reason = `Ranks #${entry.rank} based on ${entry.positive_pct}% positive vs ${entry.negative_pct}% negative reviews.`;
    }
  });

  return {
    appsData: {
      total_reviews: filtered.length,
      apps,
    },
    rankingData: {
      top_app: rankings[0]?.app_name || null,
      top_reason: rankings[0]?.reason || "",
      rankings,
    },
  };
}

/**
 * Rebuild App Detail analytics client-side when date or feature filters are active.
 */
export function buildFilteredAppDetail(allReviews, appName, filters, fallbackDetail) {
  const dateOnly = allReviews.filter(
    (r) =>
      r.app_name.toLowerCase() === appName.toLowerCase() &&
      matchesDateRange(r.date, filters.from, filters.to)
  );
  const scoped = dateOnly.filter((r) => reviewMentionsFeature(r, filters.feature));

  const summary = summarizeGroup(appName, scoped);
  const featMap = computeAppFeaturesFromReviews(dateOnly);
  const features = FEATURE_OPTIONS.map((a) => featMap[a]);

  // Emotion breakdown
  const emoCounts = {};
  scoped.forEach((r) => {
    const e = r.emotion_label || "neutral";
    emoCounts[e] = (emoCounts[e] || 0) + 1;
  });
  const totalScoped = scoped.length || 1;
  const emotion_breakdown = Object.entries(emoCounts)
    .map(([emotion, count]) => ({
      emotion,
      count,
      pct: Number(((count / totalScoped) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.count - a.count);

  // Monthly trend
  const monthBuckets = {};
  scoped.forEach((r) => {
    const month = (r.date || "").slice(0, 7);
    if (!month) return;
    if (!monthBuckets[month]) monthBuckets[month] = { total: 0, pos: 0, neg: 0 };
    monthBuckets[month].total += 1;
    if (r.hf_label === "positive") monthBuckets[month].pos += 1;
    if (r.hf_label === "negative") monthBuckets[month].neg += 1;
  });
  const monthly_trend = Object.keys(monthBuckets)
    .sort()
    .map((month) => {
      const b = monthBuckets[month];
      return {
        month,
        total_reviews: b.total,
        positive_pct: Number(((b.pos / b.total) * 100).toFixed(1)),
        negative_pct: Number(((b.neg / b.total) * 100).toFixed(1)),
      };
    });

  // Top positive & negative reviews
  const mapRev = (r) => ({
    id: r.id,
    text: r.original_text,
    date: r.date,
    rating: r.rating,
    hf_confidence: r.hf_confidence,
    is_low_quality: r.is_low_quality,
    quality_flag_reason: r.quality_flag_reason,
  });

  const top_positive_reviews = [...scoped]
    .filter((r) => r.hf_label === "positive")
    .sort((a, b) => b.hf_confidence - a.hf_confidence)
    .slice(0, 5)
    .map(mapRev);

  const top_negative_reviews = [...scoped]
    .filter((r) => r.hf_label === "negative")
    .sort((a, b) => b.hf_confidence - a.hf_confidence)
    .slice(0, 5)
    .map(mapRev);

  return {
    ...(fallbackDetail || {}),
    summary,
    features,
    emotion_breakdown,
    monthly_trend,
    spike_alerts: { mean_negative_pct: 0, std_negative_pct: 0, threshold_pct: 0, alerts: [] },
    top_positive_reviews,
    top_negative_reviews,
    complaint_keywords: fallbackDetail?.complaint_keywords || [],
    complaint_topics: fallbackDetail?.complaint_topics || [],
  };
}

/**
 * Rebuild Compare radar + feature table client-side when date range is active.
 */
export function buildFilteredCompare(allReviews, selectedApps, filters) {
  const dateFiltered = allReviews.filter((r) => matchesDateRange(r.date, filters.from, filters.to));
  const apps = selectedApps.map((appName) => {
    const appRevs = dateFiltered.filter((r) => r.app_name.toLowerCase() === appName.toLowerCase());
    const summary = summarizeGroup(appName, appRevs);
    const features = computeAppFeaturesFromReviews(appRevs);
    return {
      ...summary,
      features,
    };
  });

  const radar_data = FEATURE_OPTIONS.map((aspect) => {
    const label = aspect.replace(/\b\w/g, (c) => c.toUpperCase());
    const row = { feature: label, aspect };
    apps.forEach((app) => {
      const s = app.features[aspect]?.score_100 ?? 0;
      row[app.app_name] = Number(((s + 100) / 2).toFixed(1));
    });
    return row;
  });

  return {
    feature_order: FEATURE_OPTIONS,
    apps,
    radar_data,
  };
}
