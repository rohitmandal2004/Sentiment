import React, { useEffect, useMemo, useState } from "react";
import { ArrowDownUp, ArrowRight, BarChart3, Search, Star, TrendingDown, TrendingUp, Trophy, X } from "lucide-react";
import { api } from "../api/client";
import {
  AppMonogram,
  EmptyState,
  ErrorBanner,
  LoadingState,
  LowSampleBadge,
  PlainSummaryCard,
  ReviewCountPill,
  SentimentBar,
  StarRatingNote,
} from "../components/CommonUI";
import { buildOverviewSummary } from "../utils/summaryTemplates";
import ReviewDrilldownDrawer from "../components/ReviewDrilldownDrawer";
import { fetchAnalyzedReviews, peekAnalyzedReviews } from "../utils/reviewDrilldown";
import { buildFilteredOverviewAndRanking, useDashboardFilters } from "../utils/filters";

const SORT_OPTIONS = [
  { id: "rank", label: "Top Ranked" },
  { id: "positive", label: "Most Positive" },
  { id: "rating", label: "Highest Rating" },
  { id: "reviews", label: "Most Reviewed" },
];

const SHORT_ASPECT_NAMES = {
  delivery_time: "Delivery Time",
  food_quality: "Food Quality",
  packaging: "Packaging",
  order_accuracy: "Order Accuracy",
  delivery_partner: "Delivery Partner",
  app_experience: "App UX",
  customer_support: "Support",
  pricing_fees: "Pricing & Fees",
  offers: "Offers",
};

export default function OverviewPage({ onSelectApp, onNavigate, excludeLowQuality = false }) {
  const { filters, hasActiveFilters, clearFilters, setFilters } = useDashboardFilters();
  const [data, setData] = useState(() => api.peekApps(excludeLowQuality, filters));
  const [rankingList, setRankingList] = useState(
    () => api.peekRanking(excludeLowQuality, "platform", filters)?.rankings || []
  );
  const [rawReviews, setRawReviews] = useState(() => peekAnalyzedReviews(excludeLowQuality));
  const [sortBy, setSortBy] = useState("rank");
  const [searchQuery, setSearchQuery] = useState("");
  const [drilldown, setDrilldown] = useState(null);
  const [loading, setLoading] = useState(!api.peekApps(excludeLowQuality, filters));
  const [error, setError] = useState("");
  const [qualityReport, setQualityReport] = useState(null);

  const fetchOverview = async () => {
    const hasWarm = Boolean(api.peekApps(excludeLowQuality, filters));
    if (!hasWarm) setLoading(true);
    setError("");
    try {
      const [appsRes, rankRes, qRes] = await Promise.all([
        api.getApps(excludeLowQuality, filters),
        api.getRanking(excludeLowQuality, "platform", filters).catch(() => null),
        api.getQualityReport("default").catch(() => null),
      ]);
      setData(appsRes);
      setRankingList(rankRes?.rankings || []);
      if (qRes) setQualityReport(qRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, [excludeLowQuality, filters.city, filters.orderType, filters.appType, filters.from, filters.to]);

  useEffect(() => {
    if (filters.feature === "all" && !hasActiveFilters) return;
    let mounted = true;
    fetchAnalyzedReviews(excludeLowQuality)
      .then((rows) => {
        if (mounted) setRawReviews(rows);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [filters.feature, hasActiveFilters, excludeLowQuality]);

  const effective = useMemo(() => {
    if (!data) return null;
    if ((filters.feature !== "all" || filters.app !== "all") && rawReviews) {
      const allNames = (data.apps || []).map((a) => a.app_name);
      const built = buildFilteredOverviewAndRanking(rawReviews, filters, allNames);
      return {
        appsData: { ...data, ...built.appsData },
        rankings: built.rankingData.rankings,
      };
    }
    return {
      appsData: data,
      rankings: rankingList,
    };
  }, [data, rankingList, rawReviews, filters]);

  const rankingMap = useMemo(() => {
    const map = {};
    (effective?.rankings || []).forEach((item) => {
      const entries = Object.entries(item.feature_scores || {});
      const sortedFeats = [...entries].sort((a, b) => b[1] - a[1]);
      map[item.app_name] = {
        rank: item.rank,
        final_score: item.final_score,
        bestFeature: sortedFeats[0] || null,
        weakFeature: sortedFeats.length > 1 ? sortedFeats[sortedFeats.length - 1] : null,
      };
    });
    return map;
  }, [effective]);

  const sortedApps = useMemo(() => {
    const apps = effective?.appsData?.apps || [];
    const q = searchQuery.trim().toLowerCase();
    const list = q ? apps.filter((a) => a.app_name.toLowerCase().includes(q)) : [...apps];
    list.sort((a, b) => {
      if (sortBy === "positive") return b.positive_pct - a.positive_pct;
      if (sortBy === "rating") return b.avg_star_rating - a.avg_star_rating;
      if (sortBy === "reviews") return b.total_reviews - a.total_reviews;
      const ra = rankingMap[a.app_name]?.rank ?? 999;
      const rb = rankingMap[b.app_name]?.rank ?? 999;
      return ra - rb;
    });
    return list;
  }, [effective, rankingMap, sortBy, searchQuery]);

  if (loading) return <LoadingState message="Loading app sentiment overview..." />;
  if (error) return <ErrorBanner error={error} onRetry={fetchOverview} />;
  if (!effective || !effective.appsData?.apps?.length) {
    return (
      <div className="space-y-4">
        <EmptyState
          title={hasActiveFilters ? "No reviews match current filters" : "No app review data found"}
          subtitle={
            hasActiveFilters
              ? "Try widening your date range or resetting active filters."
              : "Add a CSV dataset at data/reviews.csv and restart the backend."
          }
        />
        {hasActiveFilters && (
          <div className="text-center">
            <button
              type="button"
              onClick={clearFilters}
              className="smooth-btn min-h-[44px] rounded-xl bg-[#E00000] px-5 py-2 text-xs font-bold text-[#FFECCB]"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>
    );
  }

  const activeData = effective.appsData;
  const activeRankings = effective.rankings;

  return (
    <div className="space-y-5 md:space-y-6">
      {/* Header */}
      <section className="relative overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-card">
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-[#68d332] via-[#FFA97B] to-[#E00000]"
        />
        <div className="flex flex-col justify-between gap-4 p-5 md:p-6 lg:flex-row lg:items-center">
          <div className="space-y-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 lg:text-3xl">
              Food Delivery Sentiment Overview
            </h1>
            <p className="text-sm text-stone-600">
              <strong className="tabular-nums text-[#153B24]">{activeData.apps.length}</strong> apps ·{" "}
              <strong className="tabular-nums text-[#153B24]">{activeData.total_reviews}</strong> reviews ·{" "}
              Model: <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs text-stone-700">{activeData.hf_model_name}</code>
            </p>
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row shrink-0">
            <button
              onClick={() => onNavigate("ranking")}
              className="smooth-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#E00000] to-[#C20000] px-4 py-2 text-xs font-semibold text-[#FFECCB] shadow-[0_4px_12px_-2px_rgba(224,0,0,0.35)] hover:from-[#B80000] hover:to-[#9A0000]"
            >
              <Trophy className="h-4 w-4" />
              View Ranking
            </button>
            <button
              onClick={() => onNavigate("compare")}
              className="smooth-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#79d147]/80 bg-[#F2FDE9] px-4 py-2 text-xs font-semibold text-[#153B24] hover:bg-[#9FED72]/45"
            >
              <BarChart3 className="h-4 w-4 text-[#226B06]" />
              Compare Apps
            </button>
          </div>
        </div>
      </section>

      <PlainSummaryCard text={buildOverviewSummary(activeData, activeRankings)} />

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-stone-200/90 bg-white px-4 py-3.5 shadow-card">
          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
            Apps Tracked
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-stone-900">
            {activeData.apps.length}
          </div>
        </div>
        <div className="rounded-2xl border border-stone-200/90 bg-white px-4 py-3.5 shadow-card">
          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
            Total Reviews
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-stone-900">
            {Number(activeData.total_reviews || 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-2xl border border-stone-200/90 bg-white px-4 py-3.5 shadow-card">
          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
            Avg Positive Rate
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#2c8206]">
            {(
              activeData.apps.reduce((acc, a) => acc + Number(a.positive_pct || 0), 0) /
              Math.max(1, activeData.apps.length)
            ).toFixed(1)}
            %
          </div>
        </div>
        <div className="rounded-2xl border border-[#79d147]/70 bg-[#F5FFF0] px-4 py-3.5 shadow-card">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#226B06]">
            #1 Sentiment Leader
          </div>
          <div className="mt-1 truncate text-xl font-extrabold text-[#153B24]">
            {activeRankings?.[0]?.app_name || activeData.apps[0]?.app_name || "—"}
          </div>
        </div>
      </div>

      {(qualityReport?.unequal_counts_warning || qualityReport?.non_overlapping_dates_warning) && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 space-y-1.5">
          {qualityReport.unequal_counts_warning && (
            <p className="font-semibold">
              Sample Size Check: {qualityReport.unequal_counts_warning}
            </p>
          )}
          {qualityReport.non_overlapping_dates_warning && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">
                Date Overlap Check: {qualityReport.non_overlapping_dates_warning}
              </p>
              {qualityReport.suggested_common_range?.start_date && (
                <button
                  type="button"
                  onClick={() =>
                    setFilters({
                      from: qualityReport.suggested_common_range.start_date,
                      to: qualityReport.suggested_common_range.end_date,
                    })
                  }
                  className="rounded-lg bg-amber-900 px-3 py-1 font-bold text-amber-50 hover:bg-amber-800"
                >
                  Use Common Range ({qualityReport.suggested_common_range.start_date} → {qualityReport.suggested_common_range.end_date})
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <StarRatingNote />

      {/* Quick Sort + Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200/90 bg-white px-4 py-2.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-600">
            <ArrowDownUp className="h-3.5 w-3.5 text-[#226B06]" />
            Sort Apps
          </span>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${activeData.apps.length} apps...`}
              aria-label="Search apps"
              className="h-9 w-44 sm:w-52 rounded-full border border-stone-200 bg-stone-50/80 pl-8 pr-7 text-xs font-medium text-stone-800 placeholder:text-stone-400 focus:border-[#153B24] focus:bg-white focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SORT_OPTIONS.map((opt) => {
            const active = sortBy === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortBy(opt.id)}
                className={`smooth-btn min-h-[36px] rounded-full px-3.5 py-1 text-xs font-semibold ${
                  active
                    ? "bg-[#153B24] text-[#FFECCB] shadow-sm"
                    : "border border-stone-200 bg-white text-stone-700 hover:bg-[#F2FDE9] hover:text-[#153B24]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* App cards: 1 col mobile, 2 cols tablet (md:), 3 cols laptop (lg:) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5 lg:grid-cols-3">
        {sortedApps.map((app) => {
          const rankInfo = rankingMap[app.app_name];
          const bestF = rankInfo?.bestFeature;
          const weakF = rankInfo?.weakFeature;
          const isLeader = rankInfo?.rank === 1;
          return (
          <article
            key={app.app_name}
            className={`smooth-card flex flex-col justify-between rounded-2xl border p-5 shadow-card hover:-translate-y-0.5 hover:shadow-card-hover ${
              isLeader
                ? "border-[#79d147]/80 bg-gradient-to-b from-[#F5FFF0] via-white to-white ring-1 ring-[#9FED72]/45 hover:border-[#3ca80e]"
                : "border-stone-200/90 bg-white hover:border-[#FFA97B]"
            }`}
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <AppMonogram name={app.app_name} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {rankInfo?.rank && (
                        <span
                          className={`inline-flex h-5 shrink-0 items-center rounded-md px-1.5 font-mono text-[11px] font-extrabold ${
                            rankInfo.rank === 1
                              ? "bg-[#9FED72] text-stone-900"
                              : "bg-[#FFECCB] text-[#8A0000]"
                          }`}
                        >
                          #{rankInfo.rank}
                        </span>
                      )}
                      <h2 className="truncate text-lg font-bold tracking-tight text-stone-900">
                        {app.app_name}
                      </h2>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <ReviewCountPill count={app.total_reviews} />
                      <LowSampleBadge totalReviews={app.total_reviews} />
                      {app.app_type_label && (
                        <span className="rounded-md border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600">
                          {app.app_type_label}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="inline-flex items-center gap-1 rounded-lg border border-[#FFA97B] bg-[#FFECCB]/80 px-2.5 py-1 text-xs font-bold tabular-nums text-stone-900">
                    <Star className="h-3.5 w-3.5 fill-[#FFA97B] text-[#E00000]" />
                    {app.avg_star_rating.toFixed(2)} / 5
                  </div>
                  <p className="mt-1 text-[10px] font-medium text-stone-500">approx. rating</p>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-stone-200/80 bg-stone-50/90 p-3.5">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-stone-700">
                    Avg Sentiment ({app.total_reviews} reviews)
                  </span>
                  <span
                    className={`font-mono text-sm font-bold tabular-nums ${
                      app.avg_sentiment_score >= 0
                        ? "text-[#2c8206]"
                        : "text-[#E00000]"
                    }`}
                  >
                    {app.avg_sentiment_score >= 0 ? "+" : ""}
                    {app.avg_sentiment_score.toFixed(3)}
                    {app.sentiment_score?.lower_bound !== undefined && (
                      <span className="ml-1 text-[11px] font-normal text-stone-500">
                        [{app.sentiment_score.lower_bound}, {app.sentiment_score.upper_bound}]
                      </span>
                    )}
                  </span>
                </div>
                <SentimentBar
                  positive={app.positive_pct}
                  neutral={app.neutral_pct}
                  negative={app.negative_pct}
                  onSegmentClick={(sentiment) =>
                    setDrilldown({ appName: app.app_name, sentiment })
                  }
                />
              </div>

              {(bestF || weakF) && (
                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] tabular-nums">
                  {bestF && (
                    <button
                      type="button"
                      onClick={() =>
                        setDrilldown({ appName: app.app_name, aspect: bestF[0] })
                      }
                      className="smooth-btn inline-flex items-center gap-1 rounded-lg border border-[#9FED72] bg-[#9FED72]/25 px-2.5 py-1 font-semibold text-emerald-950 hover:bg-[#9FED72]/45"
                    >
                      <TrendingUp className="h-3 w-3 text-[#2c8206]" />
                      Best: {SHORT_ASPECT_NAMES[bestF[0]] || bestF[0]} ({bestF[1] >= 0 ? "+" : ""}
                      {bestF[1]})
                    </button>
                  )}
                  {weakF && (
                    <button
                      type="button"
                      onClick={() =>
                        setDrilldown({ appName: app.app_name, aspect: weakF[0] })
                      }
                      className="smooth-btn inline-flex items-center gap-1 rounded-lg border border-[#FFA97B] bg-[#FFECCB]/65 px-2.5 py-1 font-semibold text-[#8A0000] hover:bg-[#FFA97B]/40"
                    >
                      <TrendingDown className="h-3 w-3 text-[#E00000]" />
                      Lowest: {SHORT_ASPECT_NAMES[weakF[0]] || weakF[0]} ({weakF[1] >= 0 ? "+" : ""}
                      {weakF[1]})
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              onClick={() => onSelectApp(app.app_name)}
              className="smooth-btn mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm md:text-xs font-semibold text-[#153B24] hover:border-[#153B24] hover:bg-[#153B24] hover:text-[#FFECCB]"
            >
              Inspect Feature Breakdown
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </article>
          );
        })}
      </div>

      <ReviewDrilldownDrawer
        target={drilldown}
        excludeLowQuality={excludeLowQuality}
        onClose={() => setDrilldown(null)}
      />
    </div>
  );
}
