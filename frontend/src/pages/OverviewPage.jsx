import React, { useEffect, useState } from "react";
import { ArrowRight, BarChart3, Star, Trophy } from "lucide-react";
import { api } from "../api/client";
import {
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
    <div className="space-y-6">
      {/* Header summary */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:flex-row md:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Food Delivery Sentiment Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Comparing <strong>{data.apps.length}</strong> apps across{" "}
            <strong>{data.total_reviews}</strong> cleaned customer reviews using{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-indigo-700">
              {data.hf_model_name}
            </code>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onNavigate("ranking")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Trophy className="h-4 w-4" />
            View Ranking
          </button>
          <button
            onClick={() => onNavigate("compare")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <BarChart3 className="h-4 w-4" />
            Compare Apps
          </button>
        </div>
      </div>

      <StarRatingNote />

      {/* App cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {data.apps.map((app) => (
          <div
            key={app.app_name}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:shadow-md"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{app.app_name}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <ReviewCountPill count={app.total_reviews} />
                    <LowSampleBadge totalReviews={app.total_reviews} />
                  </div>
                </div>
                <div className="text-right">
                  <div className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 border border-amber-200">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                    {app.avg_star_rating.toFixed(2)} / 5
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">approx. rating</p>
                </div>
              </div>

              <div className="mt-4 rounded-xl bg-slate-50 p-3.5">
                <div className="mb-2 flex items-baseline justify-between">
                  <span className="text-xs font-medium text-slate-600">
                    Avg Sentiment Score ({app.total_reviews} reviews)
                  </span>
                  <span
                    className={`text-sm font-bold ${
                      app.avg_sentiment_score >= 0 ? "text-emerald-700" : "text-rose-700"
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
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              Inspect Feature Breakdown
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
