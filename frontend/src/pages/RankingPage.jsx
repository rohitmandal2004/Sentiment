import React, { useEffect, useState } from "react";
import { Calculator, Crown, Info } from "lucide-react";
import { api } from "../api/client";
import {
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
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          App Sentiment Leaderboard
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Which food delivery app customers feel most positive about, and the feature-level reason why.
        </p>
      </div>

      {/* Top Winner Callout */}
      {data.top_app && (
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-emerald-600 p-2.5 text-white shrink-0">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                #1 Overall Sentiment Leader
              </span>
              <h2 className="mt-0.5 text-xl font-bold text-slate-900">
                {data.top_app}{" "}
                <span className="text-sm font-semibold text-emerald-700">
                  (Score: {data.rankings[0].final_score} | {data.rankings[0].total_reviews} reviews)
                </span>
              </h2>
              <p className="mt-1 text-sm text-slate-700">{data.top_reason}</p>
            </div>
          </div>
        </div>
      )}

      {/* Documented Formula Card */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5">
        <div className="flex items-start gap-3">
          <Calculator className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-indigo-950">
              Documented Ranking Formula
            </h3>
            <code className="block rounded-lg bg-white px-3 py-2 text-xs font-semibold text-indigo-800 border border-indigo-100">
              {data.formula}
            </code>
            <p className="text-xs text-indigo-900/90">
              {data.formula_details?.explanation}
            </p>
          </div>
        </div>
      </div>

      <StarRatingNote />

      {/* Ranked Cards */}
      <div className="space-y-4">
        {data.rankings.map((item) => (
          <div
            key={item.app_name}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300"
          >
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${
                      item.rank === 1
                        ? "bg-amber-400 text-amber-950"
                        : item.rank === 2
                        ? "bg-slate-200 text-slate-800"
                        : item.rank === 3
                        ? "bg-orange-200 text-orange-900"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    #{item.rank}
                  </span>
                  <button
                    onClick={() => onSelectApp(item.app_name)}
                    className="text-lg font-bold text-slate-900 hover:text-indigo-600 hover:underline"
                  >
                    {item.app_name}
                  </button>
                  <ReviewCountPill count={item.total_reviews} />
                  <LowSampleBadge totalReviews={item.total_reviews} />
                  {excludeLowQuality && (item.rank_change !== 0 || item.score_change !== 0) && (
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                      Rank {item.rank_change > 0 ? `↑${item.rank_change}` : item.rank_change < 0 ? `↓${Math.abs(item.rank_change)}` : "—"} · Score {item.score_change >= 0 ? "+" : ""}{item.score_change}
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-700">{item.reason}</p>
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <div className="rounded-xl bg-slate-50 px-4 py-2.5 text-right border border-slate-200">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    Final Score ({item.total_reviews} reviews)
                  </div>
                  <div
                    className={`text-2xl font-extrabold ${
                      item.final_score >= 0 ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {item.final_score >= 0 ? "+" : ""}
                    {item.final_score}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Net: {item.net_sentiment >= 0 ? "+" : ""}
                    {item.net_sentiment}% · Features: {item.avg_feature_score >= 0 ? "+" : ""}
                    {item.avg_feature_score} · Conf: {item.confidence_factor}
                  </div>
                </div>
              </div>
            </div>

            {/* Feature Score Chips */}
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              {Object.entries(item.feature_scores).map(([feat, score]) => (
                <span
                  key={feat}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                    score >= 15
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : score <= -15
                      ? "border-rose-200 bg-rose-50 text-rose-800"
                      : "border-slate-200 bg-slate-50 text-slate-700"
                  }`}
                >
                  <span className="capitalize">{feat}:</span>
                  <strong>
                    {score >= 0 ? "+" : ""}
                    {score}
                  </strong>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
