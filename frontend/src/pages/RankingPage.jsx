import React, { useEffect, useMemo, useState } from "react";
import { Calculator, Crown } from "lucide-react";
import { api } from "../api/client";
import {
  AppMonogram,
  EmptyState,
  ErrorBanner,
  LoadingState,
  LowSampleBadge,
  PlainSummaryCard,
  ReviewCountPill,
  StarRatingNote,
} from "../components/CommonUI";
import { buildRankingSummary } from "../utils/summaryTemplates";
import { fetchAnalyzedReviews, peekAnalyzedReviews } from "../utils/reviewDrilldown";
import { buildFilteredOverviewAndRanking, useDashboardFilters } from "../utils/filters";

export default function RankingPage({ onSelectApp, excludeLowQuality = false }) {
  const { filters, hasActiveFilters, clearFilters, setFilters } = useDashboardFilters();
  const [scoreMode, setScoreMode] = useState("platform");
  const [rawRanking, setRawRanking] = useState(() =>
    api.peekRanking(excludeLowQuality, scoreMode, filters)
  );
  const [rawReviews, setRawReviews] = useState(() => peekAnalyzedReviews(excludeLowQuality));
  const [loading, setLoading] = useState(!api.peekRanking(excludeLowQuality, scoreMode, filters));
  const [error, setError] = useState("");
  const [dateMismatchDetails, setDateMismatchDetails] = useState(null);

  const fetchRanking = async (mode = scoreMode) => {
    const hasWarm = Boolean(api.peekRanking(excludeLowQuality, mode, filters));
    if (!hasWarm) setLoading(true);
    setError("");
    setDateMismatchDetails(null);
    try {
      const res = await api.getRanking(excludeLowQuality, mode, filters);
      setRawRanking(res);
    } catch (err) {
      setError(err.message);
      if (err.code === "DATE_RANGE_MISMATCH" && err.details) {
        setDateMismatchDetails(err.details);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRanking(scoreMode);
  }, [excludeLowQuality, scoreMode, filters.city, filters.orderType, filters.appType, filters.from, filters.to]);

  useEffect(() => {
    if (filters.feature === "all" && filters.app === "all") return;
    let mounted = true;
    fetchAnalyzedReviews(excludeLowQuality)
      .then((rows) => {
        if (mounted) setRawReviews(rows);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [filters.feature, filters.app, excludeLowQuality]);

  const data = useMemo(() => {
    if (!rawRanking) return null;
    if ((filters.feature !== "all" || filters.app !== "all") && rawReviews) {
      const allNames = (rawRanking.rankings || []).map((r) => r.app_name);
      const built = buildFilteredOverviewAndRanking(rawReviews, filters, allNames);
      return {
        ...rawRanking,
        ...built.rankingData,
      };
    }
    return rawRanking;
  }, [rawRanking, rawReviews, filters]);

  if (loading) return <LoadingState message="Calculating app rankings..." />;
  if (error) {
    return (
      <div className="space-y-4">
        <ErrorBanner error={error} onRetry={() => fetchRanking(scoreMode)} />
        {dateMismatchDetails?.suggested_common_range && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-2">
            <p className="font-bold">
              Select a common date range before comparing these apps:
            </p>
            <button
              type="button"
              onClick={() =>
                setFilters({
                  from: dateMismatchDetails.suggested_common_range.start_date,
                  to: dateMismatchDetails.suggested_common_range.end_date,
                })
              }
              className="smooth-btn rounded-xl bg-[#E00000] px-4 py-2 font-bold text-[#FFECCB]"
            >
              Use Overlapping Window ({dateMismatchDetails.suggested_common_range.start_date} → {dateMismatchDetails.suggested_common_range.end_date})
            </button>
          </div>
        )}
      </div>
    );
  }
  if (!data || !data.rankings || data.rankings.length === 0) {
    return (
      <div className="space-y-4">
        <EmptyState
          title={hasActiveFilters ? "No rankings match current filters" : "No rankings available"}
          subtitle={hasActiveFilters ? "Try clearing or widening your filters." : ""}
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

  return (
    <div className="space-y-5 md:space-y-6">
      <section className="relative overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-card">
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-[#68d332] via-[#FFA97B] to-[#E00000]"
        />
        <div className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center md:p-6">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 lg:text-3xl">
              App Sentiment Leaderboard
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              {scoreMode === "platform"
                ? "Default ranking using Platform-controlled aspects (app UX, support, fees, offers)."
                : "Overall experience ranking across all 9 food-delivery aspects (including rider & restaurant)."}
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1 self-start">
            <button
              type="button"
              onClick={() => setScoreMode("platform")}
              className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                scoreMode === "platform"
                  ? "bg-[#E00000] text-[#FFECCB] shadow-sm"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              Platform Score
            </button>
            <button
              type="button"
              onClick={() => setScoreMode("overall")}
              className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                scoreMode === "overall"
                  ? "bg-[#153B24] text-[#FFECCB] shadow-sm"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              Overall Experience
            </button>
          </div>
        </div>
      </section>

      <PlainSummaryCard text={buildRankingSummary(data)} />

      {/* Peer Group Selector (Restaurant Delivery vs Quick Commerce) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200/90 bg-white px-4 py-3 shadow-sm">
        <span className="text-xs font-bold uppercase tracking-wider text-stone-600">
          Compare Peer Group Only
        </span>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "all", label: "All Food Delivery" },
            { id: "restaurant_delivery", label: "Restaurant Delivery (Zomato, Swiggy)" },
            { id: "quick_commerce", label: "Quick Commerce (Blinkit, Zepto, BigBasket)" },
          ].map((grp) => {
            const active = (filters.appType || "all") === grp.id;
            return (
              <button
                key={grp.id}
                type="button"
                onClick={() => setFilters({ appType: grp.id })}
                className={`min-h-[34px] rounded-xl px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? "bg-[#153B24] text-[#FFECCB]"
                    : "border border-stone-200 bg-stone-50 text-stone-700 hover:bg-[#FFECCB]/50"
                }`}
              >
                {grp.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Top Winner Callout */}
      {data.top_app && (
        <section className="rounded-2xl border border-[#9FED72] bg-gradient-to-br from-[#9FED72]/30 via-[#FFF8ED] to-white p-5 md:p-6 shadow-card">
          <div className="flex items-start gap-3.5">
            <div className="rounded-xl bg-[#9FED72] p-2.5 text-stone-900 shadow-sm shrink-0 border border-[#72c943]">
              <Crown className="h-5 w-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-950">
                #1 Sentiment Leader
              </span>
              <h2 className="flex flex-wrap items-center gap-2.5 text-xl font-extrabold tracking-tight text-stone-900">
                <AppMonogram name={data.top_app} size="md" />
                <span>{data.top_app}</span>
                <span className="font-mono text-sm font-bold tabular-nums text-[#2c8206]">
                  +{data.rankings[0].final_score} ({data.rankings[0].total_reviews} reviews)
                </span>
              </h2>
              <p className="text-sm leading-relaxed text-stone-800">{data.top_reason}</p>
            </div>
          </div>
        </section>
      )}

      {/* Compact Collapsible Formula */}
      <details className="rounded-2xl border border-stone-200/90 bg-white px-5 py-3.5 shadow-card group">
        <summary className="flex cursor-pointer items-center justify-between gap-3 text-sm font-bold text-stone-900 list-none">
          <span className="inline-flex items-center gap-2">
            <Calculator className="h-4 w-4 text-[#E00000]" />
            Ranking Formula
          </span>
          <span className="text-xs font-semibold text-[#E00000] group-open:hidden">Show formula</span>
          <span className="text-xs font-semibold text-stone-500 hidden group-open:inline">Hide</span>
        </summary>
        <div className="mt-3 space-y-2 border-t border-stone-100 pt-3">
          <div className="overflow-x-auto">
            <code className="block rounded-xl border border-[#E00000]/15 bg-[#FFECCB]/40 px-3.5 py-2 font-mono text-xs font-semibold text-[#8A0000] whitespace-nowrap md:whitespace-normal">
              {data.formula}
            </code>
          </div>
          <p className="text-xs text-stone-600">{data.formula_details?.explanation}</p>
        </div>
      </details>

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
                    item.final_score >= 0
                      ? "text-emerald-700"
                      : "text-rose-700"
                  }`}
                >
                  {item.final_score >= 0 ? "+" : ""}
                  {item.final_score}
                </div>
                {item.lower_bound !== undefined && (
                  <div className="font-mono text-[10px] text-stone-500">
                    [{item.lower_bound}, {item.upper_bound}]
                  </div>
                )}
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
                <th className="py-3.5 px-3">Platform Score</th>
                <th className="py-3.5 px-3">Overall Score</th>
                <th className="py-3.5 px-3">Active Interval</th>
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
                      <div className="text-left">
                        <div>{item.app_name}</div>
                        {item.app_type_label && (
                          <div className="text-[10px] font-medium text-stone-500">
                            {item.app_type_label}
                          </div>
                        )}
                      </div>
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
                  <td className="py-4 px-3 align-top font-mono text-xs font-bold whitespace-nowrap">
                    <span className={item.platform_score >= 0 ? "text-emerald-700" : "text-rose-700"}>
                      {(item.platform_score ?? item.final_score) >= 0 ? "+" : ""}
                      {item.platform_score ?? item.final_score}
                    </span>
                  </td>
                  <td className="py-4 px-3 align-top font-mono text-xs font-bold whitespace-nowrap">
                    <span className={(item.overall_experience_score ?? item.final_score) >= 0 ? "text-emerald-700" : "text-rose-700"}>
                      {(item.overall_experience_score ?? item.final_score) >= 0 ? "+" : ""}
                      {item.overall_experience_score ?? item.final_score}
                    </span>
                  </td>
                  <td className="py-4 px-3 align-top whitespace-nowrap">
                    <div
                      className={`font-mono text-lg font-extrabold ${
                        item.final_score >= 0
                          ? "text-emerald-700"
                          : "text-rose-700"
                      }`}
                    >
                      {item.final_score >= 0 ? "+" : ""}
                      {item.final_score}
                    </div>
                    {item.lower_bound !== undefined && (
                      <div className="font-mono text-[10px] text-stone-500">
                        [{item.lower_bound}, {item.upper_bound}]
                      </div>
                    )}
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
