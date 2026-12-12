import React, { useEffect, useMemo, useState } from "react";
import { ArrowDownUp, ArrowRight, BarChart3, Star, TrendingDown, TrendingUp, Trophy } from "lucide-react";
import { api } from "../api/client";
import {
  AppMonogram,
  EmptyState,
  ErrorBanner,
  LoadingState,
  LowSampleBadge,
  ReviewCountPill,
  SentimentBar,
  StarRatingNote,
} from "../components/CommonUI";

const SORT_OPTIONS = [
  { id: "rank", label: "Top Ranked" },
  { id: "positive", label: "Most Positive" },
  { id: "rating", label: "Highest Rating" },
  { id: "reviews", label: "Most Reviewed" },
];

const SHORT_ASPECT_NAMES = {
  delivery: "Delivery",
  "food quality": "Food",
  "app experience": "App UX",
  "customer support": "Support",
  price: "Price",
};

export default function OverviewPage({ onSelectApp, onNavigate, excludeLowQuality = false }) {
  const [data, setData] = useState(null);
  const [rankingMap, setRankingMap] = useState({});
  const [sortBy, setSortBy] = useState("rank");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchOverview = async () => {
    setLoading(true);
    setError("");
    try {
      const [appsRes, rankRes] = await Promise.all([
        api.getApps(excludeLowQuality),
        api.getRanking(excludeLowQuality).catch(() => null),
      ]);
      setData(appsRes);
      const map = {};
      (rankRes?.rankings || []).forEach((item) => {
        const entries = Object.entries(item.feature_scores || {});
        const sortedFeats = [...entries].sort((a, b) => b[1] - a[1]);
        map[item.app_name] = {
          rank: item.rank,
          final_score: item.final_score,
          bestFeature: sortedFeats[0] || null,
          weakFeature: sortedFeats.length > 1 ? sortedFeats[sortedFeats.length - 1] : null,
        };
      });
      setRankingMap(map);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, [excludeLowQuality]);

  const sortedApps = useMemo(() => {
    if (!data?.apps) return [];
    const list = [...data.apps];
    list.sort((a, b) => {
      if (sortBy === "positive") return b.positive_pct - a.positive_pct;
      if (sortBy === "rating") return b.avg_star_rating - a.avg_star_rating;
      if (sortBy === "reviews") return b.total_reviews - a.total_reviews;
      const ra = rankingMap[a.app_name]?.rank ?? 999;
      const rb = rankingMap[b.app_name]?.rank ?? 999;
      return ra - rb;
    });
    return list;
  }, [data, rankingMap, sortBy]);

  if (loading) return <LoadingState message="Loading app sentiment overview..." />;
  if (error) return <ErrorBanner error={error} onRetry={fetchOverview} />;
  if (!data || !data.apps || data.apps.length === 0) {
    return (
      <EmptyState
        title="No app review data found"
        subtitle="Add a CSV dataset at data/reviews.csv and restart the backend."
      />
    );
  }

  return (
    <div className="space-y-5 md:space-y-6">
      {/* Header + Laptop Summary Strip */}
      <section className="rounded-2xl border border-stone-200/90 bg-white p-5 md:p-6 shadow-card space-y-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#E00000]">
              Sentiment Landscape
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 lg:text-3xl">
              Food Delivery Sentiment Overview
            </h1>
            <p className="max-w-2xl text-base md:text-sm leading-relaxed text-stone-600">
              Comparing <strong className="tabular-nums text-stone-900">{data.apps.length}</strong> apps across{" "}
              <strong className="tabular-nums text-stone-900">{data.total_reviews}</strong> cleaned customer reviews.
            </p>
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <button
              onClick={() => onNavigate("ranking")}
              className="smooth-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#E00000] px-4 py-2.5 text-sm md:text-xs font-semibold text-[#FFECCB] shadow-sm hover:bg-[#B80000]"
            >
              <Trophy className="h-4 w-4" />
              View Ranking
            </button>
            <button
              onClick={() => onNavigate("compare")}
              className="smooth-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#FFA97B] bg-[#FFECCB]/70 px-4 py-2.5 text-sm md:text-xs font-semibold text-stone-900 hover:bg-[#FFA97B]/45"
            >
              <BarChart3 className="h-4 w-4" />
              Compare Apps
            </button>
          </div>
        </div>

        {/* Summary Strip on Laptop (visible cleanly on lg+, compact 3-up on md+) */}
        <div className="grid grid-cols-1 gap-3 border-t border-stone-100 pt-4 sm:grid-cols-3">
          <div className="rounded-xl bg-[#FFECCB]/55 px-4 py-3 border border-[#FFA97B]/50">
            <div className="text-[11px] font-bold uppercase tracking-wider text-stone-600">
              Apps Compared
            </div>
            <div className="mt-0.5 font-mono text-xl font-extrabold tabular-nums text-stone-900">
              {data.apps.length}
            </div>
          </div>
          <div className="rounded-xl bg-[#9FED72]/25 px-4 py-3 border border-[#9FED72]/70">
            <div className="text-[11px] font-bold uppercase tracking-wider text-stone-700">
              Cleaned Reviews
            </div>
            <div className="mt-0.5 font-mono text-xl font-extrabold tabular-nums text-emerald-950">
              {data.total_reviews}
            </div>
          </div>
          <div className="rounded-xl bg-[#FFA97B]/25 px-4 py-3 border border-[#FFA97B]/60">
            <div className="text-[11px] font-bold uppercase tracking-wider text-stone-600">
              Main Transformer Model
            </div>
            <div className="mt-1 truncate font-mono text-xs font-semibold text-stone-800" title={data.hf_model_name}>
              {data.hf_model_name}
            </div>
          </div>
        </div>
      </section>

      <StarRatingNote />

      {/* Quick Sort Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FFA97B]/50 bg-white/80 px-4 py-2.5 shadow-sm">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-600">
          <ArrowDownUp className="h-3.5 w-3.5 text-[#E00000]" />
          Sort Apps
        </span>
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
                    ? "bg-[#E00000] text-[#FFECCB] shadow-sm"
                    : "border border-stone-200 bg-white text-stone-700 hover:bg-[#FFECCB]/70"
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
          return (
          <article
            key={app.app_name}
            className="smooth-card flex flex-col justify-between rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card hover:-translate-y-0.5 hover:border-[#E00000]/40 hover:shadow-card-hover"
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

              <div className="mt-4 rounded-xl border border-[#FFA97B]/35 bg-[#FFECCB]/35 p-3.5">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-stone-700">
                    Avg Sentiment ({app.total_reviews} reviews)
                  </span>
                  <span
                    className={`font-mono text-sm font-bold tabular-nums ${
                      app.avg_sentiment_score >= 0 ? "text-[#2c8206]" : "text-[#E00000]"
                    }`}
                  >
                    {app.avg_sentiment_score >= 0 ? "+" : ""}
                    {app.avg_sentiment_score.toFixed(3)}
                  </span>
                </div>
                <SentimentBar
                  positive={app.positive_pct}
                  neutral={app.neutral_pct}
                  negative={app.negative_pct}
                />
              </div>

              {(bestF || weakF) && (
                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] tabular-nums">
                  {bestF && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#9FED72] bg-[#9FED72]/25 px-2.5 py-1 font-semibold text-emerald-950">
                      <TrendingUp className="h-3 w-3 text-[#2c8206]" />
                      Best: {SHORT_ASPECT_NAMES[bestF[0]] || bestF[0]} ({bestF[1] >= 0 ? "+" : ""}
                      {bestF[1]})
                    </span>
                  )}
                  {weakF && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#FFA97B] bg-[#FFECCB]/65 px-2.5 py-1 font-semibold text-[#8A0000]">
                      <TrendingDown className="h-3 w-3 text-[#E00000]" />
                      Lowest: {SHORT_ASPECT_NAMES[weakF[0]] || weakF[0]} ({weakF[1] >= 0 ? "+" : ""}
                      {weakF[1]})
                    </span>
                  )}
                </div>
              )}
            </div>

            <button
              onClick={() => onSelectApp(app.app_name)}
              className="smooth-btn mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#E00000]/25 bg-[#FFECCB]/55 px-3.5 py-2.5 text-sm md:text-xs font-semibold text-[#8A0000] hover:bg-[#FFECCB]"
            >
              Inspect Feature Breakdown
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </article>
          );
        })}
      </div>
    </div>
  );
}
