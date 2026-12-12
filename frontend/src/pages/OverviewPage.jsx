import React, { useEffect, useState } from "react";
import { ArrowRight, BarChart3, Star, Trophy } from "lucide-react";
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

export default function OverviewPage({ onSelectApp, onNavigate, excludeLowQuality = false }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchOverview = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.getApps(excludeLowQuality);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, [excludeLowQuality]);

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
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#E00000] px-4 py-2.5 text-sm md:text-xs font-semibold text-[#FFECCB] shadow-sm transition duration-150 hover:bg-[#B80000] active:scale-[0.98]"
            >
              <Trophy className="h-4 w-4" />
              View Ranking
            </button>
            <button
              onClick={() => onNavigate("compare")}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#FFA97B] bg-[#FFECCB]/70 px-4 py-2.5 text-sm md:text-xs font-semibold text-stone-900 transition duration-150 hover:bg-[#FFA97B]/45 active:scale-[0.98]"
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

      {/* App cards: 1 col mobile, 2 cols tablet (md:), 3 cols laptop (lg:) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5 lg:grid-cols-3">
        {data.apps.map((app) => (
          <article
            key={app.app_name}
            className="flex flex-col justify-between rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E00000]/40 hover:shadow-card-hover"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <AppMonogram name={app.app_name} />
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-bold tracking-tight text-stone-900">
                      {app.app_name}
                    </h2>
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
            </div>

            <button
              onClick={() => onSelectApp(app.app_name)}
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#E00000]/25 bg-[#FFECCB]/55 px-3.5 py-2.5 text-sm md:text-xs font-semibold text-[#8A0000] transition duration-150 hover:bg-[#FFECCB] active:scale-[0.98]"
            >
              Inspect Feature Breakdown
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
