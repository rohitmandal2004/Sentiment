import React, { useEffect, useState } from "react";
import { Calculator, Crown } from "lucide-react";
import { api } from "../api/client";
import {
  AppMonogram,
  EmptyState,
  ErrorBanner,
  LoadingState,
  LowSampleBadge,
  ReviewCountPill,
  StarRatingNote,
} from "../components/CommonUI";

export default function RankingPage({ onSelectApp, excludeLowQuality = false }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchRanking = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.getRanking(excludeLowQuality);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRanking();
  }, [excludeLowQuality]);

  if (loading) return <LoadingState message="Calculating app rankings..." />;
  if (error) return <ErrorBanner error={error} onRetry={fetchRanking} />;
  if (!data || !data.rankings || data.rankings.length === 0) {
    return <EmptyState title="No rankings available" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-widest text-teal-700">
          Weighted Score Leaderboard
        </span>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-stone-900 sm:text-3xl">
          App Sentiment Leaderboard
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-stone-600">
          Which food delivery app customers feel most positive about, and the feature-level reason why.
        </p>
      </div>

      {/* Top Winner Callout */}
      {data.top_app && (
        <section className="rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/90 via-teal-50/70 to-white p-6 shadow-card">
          <div className="flex items-start gap-4">
            <div className="rounded-xl bg-emerald-600 p-3 text-white shadow-sm shrink-0">
              <Crown className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                #1 Overall Sentiment Leader
              </span>
              <h2 className="text-xl font-extrabold tracking-tight text-stone-900">
                {data.top_app}{" "}
                <span className="ml-1 font-mono text-sm font-bold tabular-nums text-emerald-700">
                  (Score: {data.rankings[0].final_score} · {data.rankings[0].total_reviews} reviews)
                </span>
              </h2>
              <p className="text-sm leading-relaxed text-stone-700">{data.top_reason}</p>
            </div>
          </div>
        </section>
      )}

      {/* Documented Formula Card */}
      <section className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-teal-50 p-2 text-teal-700 shrink-0">
            <Calculator className="h-5 w-5" />
          </div>
          <div className="space-y-2 flex-1">
            <h3 className="text-sm font-bold text-stone-900">Documented Ranking Formula</h3>
            <code className="block rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 font-mono text-xs font-semibold text-teal-900">
              {data.formula}
            </code>
            <p className="text-xs leading-relaxed text-stone-600">
              {data.formula_details?.explanation}
            </p>
          </div>
        </div>
      </section>

      <StarRatingNote />

      {/* Ranked Cards */}
      <div className="space-y-4">
        {data.rankings.map((item) => (
          <article
            key={item.app_name}
            className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card transition-all duration-200 hover:border-teal-300/80 hover:shadow-card-hover"
          >
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div className="flex items-start gap-3.5">
                <span
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-extrabold tabular-nums ${
                    item.rank === 1
                      ? "bg-amber-400 text-amber-950 shadow-sm"
                      : item.rank === 2
                      ? "bg-stone-200 text-stone-800"
                      : item.rank === 3
                      ? "bg-orange-100 text-orange-900"
                      : "bg-stone-100 text-stone-600"
                  }`}
                >
                  #{item.rank}
                </span>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <AppMonogram name={item.app_name} />
                    <button
                      onClick={() => onSelectApp(item.app_name)}
                      className="text-lg font-bold tracking-tight text-stone-900 hover:text-teal-700 hover:underline"
                    >
                      {item.app_name}
                    </button>
                    <ReviewCountPill count={item.total_reviews} />
                    <LowSampleBadge totalReviews={item.total_reviews} />
                    {excludeLowQuality && (item.rank_change !== 0 || item.score_change !== 0) && (
                      <span className="rounded-md border border-teal-200 bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-teal-800">
                        Rank {item.rank_change > 0 ? `↑${item.rank_change}` : item.rank_change < 0 ? `↓${Math.abs(item.rank_change)}` : "—"} · Score {item.score_change >= 0 ? "+" : ""}{item.score_change}
                      </span>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed text-stone-600">{item.reason}</p>
                </div>
              </div>

              <div className="shrink-0 rounded-xl border border-stone-200/80 bg-stone-50/90 px-4 py-3 text-right">
                <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Final Score ({item.total_reviews} reviews)
                </div>
                <div
                  className={`font-mono text-2xl font-extrabold tabular-nums ${
                    item.final_score >= 0 ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {item.final_score >= 0 ? "+" : ""}
                  {item.final_score}
                </div>
                <div className="font-mono text-[11px] tabular-nums text-stone-500">
                  Net: {item.net_sentiment >= 0 ? "+" : ""}
                  {item.net_sentiment}% · Feat: {item.avg_feature_score >= 0 ? "+" : ""}
                  {item.avg_feature_score} · Conf: {item.confidence_factor}
                </div>
              </div>
            </div>

            {/* Feature Score Chips */}
            <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-100 pt-3.5">
              {Object.entries(item.feature_scores || {}).map(([feat, score]) => (
                <span
                  key={feat}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium tabular-nums ${
                    score >= 15
                      ? "border-emerald-200 bg-emerald-50/80 text-emerald-900"
                      : score <= -15
                      ? "border-rose-200 bg-rose-50/80 text-rose-900"
                      : "border-stone-200 bg-stone-50 text-stone-700"
                  }`}
                >
                  <span className="capitalize">{feat}:</span>
                  <strong className="font-mono">
                    {score >= 0 ? "+" : ""}
                    {score}
                  </strong>
                </span>
              ))}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
