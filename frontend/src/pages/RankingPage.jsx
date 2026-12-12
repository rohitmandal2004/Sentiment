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
    <div className="space-y-5 md:space-y-6">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-widest text-[#E00000]">
          Weighted Score Leaderboard
        </span>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-stone-900 lg:text-3xl">
          App Sentiment Leaderboard
        </h1>
        <p className="mt-1 max-w-2xl text-base md:text-sm text-stone-600">
          Which food delivery app customers feel most positive about, and the feature-level reason why.
        </p>
      </div>

      {/* Top Winner Callout */}
      {data.top_app && (
        <section className="rounded-2xl border border-[#9FED72] bg-gradient-to-br from-[#9FED72]/35 via-[#FFECCB]/60 to-white p-5 md:p-6 shadow-card">
          <div className="flex items-start gap-3.5">
            <div className="rounded-xl bg-[#9FED72] p-2.5 text-stone-900 shadow-sm shrink-0 border border-[#72c943]">
              <Crown className="h-5 w-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-950">
                #1 Overall Sentiment Leader
              </span>
              <h2 className="flex flex-wrap items-center gap-2 text-xl font-extrabold tracking-tight text-stone-900">
                <AppMonogram name={data.top_app} size="sm" />
                <span>{data.top_app}</span>
                <span className="block sm:inline font-mono text-sm font-bold tabular-nums text-[#2c8206]">
                  (Score: {data.rankings[0].final_score} · {data.rankings[0].total_reviews} reviews)
                </span>
              </h2>
              <p className="text-base md:text-sm leading-relaxed text-stone-800">{data.top_reason}</p>
            </div>
          </div>
        </section>
      )}

      {/* Documented Formula Card */}
      <section className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-[#FFECCB] p-2 text-[#E00000] shrink-0">
            <Calculator className="h-5 w-5" />
          </div>
          <div className="space-y-2 flex-1 min-w-0">
            <h3 className="text-sm font-bold text-stone-900">Documented Ranking Formula</h3>
            <div className="overflow-x-auto">
              <code className="block rounded-xl border border-[#E00000]/15 bg-[#FFECCB]/40 px-3.5 py-2.5 font-mono text-xs font-semibold text-[#8A0000] whitespace-nowrap md:whitespace-normal">
                {data.formula}
              </code>
            </div>
            <p className="text-xs leading-relaxed text-stone-600">
              {data.formula_details?.explanation}
            </p>
          </div>
        </div>
      </section>

      <StarRatingNote />

      {/* MOBILE (<768px): Stacked Leaderboard Cards */}
      <div className="space-y-3.5 md:hidden">
        {data.rankings.map((item) => (
          <article
            key={item.app_name}
            className="rounded-2xl border border-stone-200/90 bg-white p-4 shadow-card space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-extrabold tabular-nums ${
                    item.rank === 1
                      ? "bg-[#9FED72] text-stone-900"
                      : item.rank === 2
                      ? "bg-[#FFA97B] text-stone-900"
                      : item.rank === 3
                      ? "bg-[#FFECCB] text-stone-900"
                      : "bg-stone-100 text-stone-600"
                  }`}
                >
                  #{item.rank}
                </span>
                <AppMonogram name={item.app_name} />
                <div className="min-w-0">
                  <button
                    onClick={() => onSelectApp(item.app_name)}
                    className="truncate text-lg font-bold text-stone-900 hover:text-[#E00000]"
                  >
                    {item.app_name}
                  </button>
                  <div className="flex flex-wrap gap-1">
                    <ReviewCountPill count={item.total_reviews} />
                    <LowSampleBadge totalReviews={item.total_reviews} />
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-[10px] font-bold uppercase text-stone-500">Score</div>
                <div
                  className={`font-mono text-xl font-extrabold tabular-nums ${
                    item.final_score >= 0 ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {item.final_score >= 0 ? "+" : ""}
                  {item.final_score}
                </div>
              </div>
            </div>

            <p className="text-base leading-snug text-stone-700">{item.reason}</p>

            {excludeLowQuality && (item.rank_change !== 0 || item.score_change !== 0) && (
              <div className="rounded-lg border border-[#E00000]/20 bg-[#FFECCB]/60 px-3 py-1.5 font-mono text-xs font-semibold text-[#8A0000]">
                Rank {item.rank_change > 0 ? `↑${item.rank_change}` : item.rank_change < 0 ? `↓${Math.abs(item.rank_change)}` : "—"} · Score {item.score_change >= 0 ? "+" : ""}{item.score_change}
              </div>
            )}
          </article>
        ))}
      </div>

      {/* TABLET & LAPTOP (>=768px): Full Comparison Table */}
      <section className="hidden md:block rounded-2xl border border-stone-200/90 bg-white shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="border-b border-stone-200 bg-stone-50/90 text-[11px] font-bold uppercase tracking-wider text-stone-500">
              <tr>
                <th className="py-3.5 pl-5 pr-3">Rank</th>
                <th className="py-3.5 px-3">App</th>
                <th className="py-3.5 px-3">Reviews</th>
                <th className="py-3.5 px-3">Pos / Neg</th>
                <th className="py-3.5 px-3">Net %</th>
                <th className="py-3.5 px-3">Avg Features</th>
                <th className="py-3.5 px-3">Conf.</th>
                <th className="py-3.5 px-3">Final Score</th>
                <th className="py-3.5 pl-3 pr-5">Plain-English Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {data.rankings.map((item) => (
                <tr key={item.app_name} className="hover:bg-stone-50/70 transition-colors">
                  <td className="py-4 pl-5 pr-3 align-top">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg font-mono text-xs font-extrabold ${
                        item.rank === 1
                          ? "bg-[#9FED72] text-stone-900"
                          : item.rank === 2
                          ? "bg-[#FFA97B] text-stone-900"
                          : item.rank === 3
                          ? "bg-[#FFECCB] text-stone-900"
                          : "bg-stone-100 text-stone-600"
                      }`}
                    >
                      #{item.rank}
                    </span>
                  </td>
                  <td className="py-4 px-3 align-top whitespace-nowrap">
                    <button
                      onClick={() => onSelectApp(item.app_name)}
                      className="flex items-center gap-2.5 font-bold text-stone-900 hover:text-[#E00000] hover:underline"
                    >
                      <AppMonogram name={item.app_name} size="sm" />
                      <span>{item.app_name}</span>
                    </button>
                  </td>
                  <td className="py-4 px-3 align-top whitespace-nowrap">
                    <div className="flex flex-col gap-1 items-start">
                      <ReviewCountPill count={item.total_reviews} />
                      <LowSampleBadge totalReviews={item.total_reviews} />
                    </div>
                  </td>
                  <td className="py-4 px-3 align-top whitespace-nowrap text-xs">
                    <span className="font-semibold text-emerald-700">{item.positive_pct}%</span>
                    <span className="mx-1 text-stone-400">/</span>
                    <span className="font-semibold text-rose-700">{item.negative_pct}%</span>
                  </td>
                  <td className="py-4 px-3 align-top font-mono text-xs font-semibold text-stone-700 whitespace-nowrap">
                    {item.net_sentiment >= 0 ? "+" : ""}
                    {item.net_sentiment}%
                  </td>
                  <td className="py-4 px-3 align-top font-mono text-xs font-semibold text-stone-700 whitespace-nowrap">
                    {item.avg_feature_score >= 0 ? "+" : ""}
                    {item.avg_feature_score}
                  </td>
                  <td className="py-4 px-3 align-top font-mono text-xs text-stone-600 whitespace-nowrap">
                    {item.confidence_factor}
                  </td>
                  <td className="py-4 px-3 align-top whitespace-nowrap">
                    <div
                      className={`font-mono text-lg font-extrabold ${
                        item.final_score >= 0 ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {item.final_score >= 0 ? "+" : ""}
                      {item.final_score}
                    </div>
                    {excludeLowQuality && (item.rank_change !== 0 || item.score_change !== 0) && (
                      <div className="font-mono text-[11px] font-semibold text-[#B80000]">
                        {item.rank_change > 0 ? `↑${item.rank_change}` : item.rank_change < 0 ? `↓${Math.abs(item.rank_change)}` : "—"} ({item.score_change >= 0 ? "+" : ""}{item.score_change})
                      </div>
                    )}
                  </td>
                  <td className="py-4 pl-3 pr-5 align-top text-xs leading-relaxed text-stone-600 min-w-[220px]">
                    {item.reason}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
