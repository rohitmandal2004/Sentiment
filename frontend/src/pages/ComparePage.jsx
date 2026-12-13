import React, { useEffect, useMemo, useState } from "react";
import {
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { api } from "../api/client";
import {
  AppMonogram,
  ChartTooltip,
  EmptyState,
  ErrorBanner,
  LoadingState,
  LowSampleBadge,
  PlainSummaryCard,
  ReviewCountPill,
  StarRatingNote,
} from "../components/CommonUI";
import { buildCompareSummary } from "../utils/summaryTemplates";
import ReviewDrilldownDrawer from "../components/ReviewDrilldownDrawer";
import { fetchAnalyzedReviews, peekAnalyzedReviews } from "../utils/reviewDrilldown";
import { buildFilteredCompare, useDashboardFilters } from "../utils/filters";

const RADAR_COLORS = ["#E00000", "#55b822", "#FFA97B"];
const SHORT_ASPECT_LABEL = {
  Delivery_Time: "Delivery Time",
  "Delivery Time": "Delivery Time",
  Food_Quality: "Food Quality",
  "Food Quality": "Food Quality",
  Packaging: "Packaging",
  Order_Accuracy: "Order Accuracy",
  "Order Accuracy": "Order Accuracy",
  Delivery_Partner: "Rider",
  "Delivery Partner": "Rider",
  App_Experience: "App UX",
  "App Experience": "App UX",
  Customer_Support: "Support",
  "Customer Support": "Support",
  Pricing_Fees: "Fees & Price",
  "Pricing Fees": "Fees & Price",
  Offers: "Offers",
};

export default function ComparePage({ allApps, excludeLowQuality = false }) {
  const { filters, setFilters } = useDashboardFilters();
  const gridColor = "#e7e5e4";
  const tickColor = "#44403c";
  const axisMuted = "#78716c";
  const radarPalette = RADAR_COLORS;
  const initialSelected = useMemo(
    () => (allApps && allApps.length >= 2 ? allApps.slice(0, 2) : []),
    [allApps]
  );
  const [selected, setSelected] = useState(initialSelected);
  const [rawData, setRawData] = useState(() =>
    api.peekCompareApps(initialSelected, excludeLowQuality, filters)
  );
  const [rawReviews, setRawReviews] = useState(() => peekAnalyzedReviews(excludeLowQuality));
  const [drilldown, setDrilldown] = useState(null);
  const [loading, setLoading] = useState(
    () => initialSelected.length >= 2 && !api.peekCompareApps(initialSelected, excludeLowQuality, filters)
  );
  const [error, setError] = useState("");
  const [dateMismatchDetails, setDateMismatchDetails] = useState(null);

  const hasDateFilter = false; // Backend `/compare` now handles start_date/end_date/city/order_type directly

  useEffect(() => {
    if (allApps && allApps.length >= 2 && selected.length === 0) {
      setSelected(allApps.slice(0, 2));
    }
  }, [allApps]);

  useEffect(() => {
    if (
      filters.app !== "all" &&
      allApps?.includes(filters.app) &&
      !selected.includes(filters.app)
    ) {
      setSelected((prev) =>
        prev.length >= 3 ? [...prev.slice(1), filters.app] : [...prev, filters.app]
      );
    }
  }, [filters.app, allApps]);

  const fetchComparison = async (appsToCompare) => {
    if (appsToCompare.length < 2) return;
    const warm = api.peekCompareApps(appsToCompare, excludeLowQuality, filters);
    if (warm) {
      setRawData(warm);
      setLoading(false);
      setDateMismatchDetails(null);
      return;
    }
    setLoading(true);
    setError("");
    setDateMismatchDetails(null);
    try {
      const res = await api.compareApps(appsToCompare, excludeLowQuality, filters);
      setRawData(res);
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
    if (selected.length >= 2) {
      fetchComparison(selected);
    }
  }, [selected, excludeLowQuality, filters.city, filters.orderType, filters.appType, filters.from, filters.to]);

  useEffect(() => {
    if (!hasDateFilter) return;
    let mounted = true;
    fetchAnalyzedReviews(excludeLowQuality)
      .then((rows) => {
        if (mounted) setRawReviews(rows);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [hasDateFilter, excludeLowQuality]);

  const data = useMemo(() => {
    if (!rawData) return null;
    if (hasDateFilter && rawReviews && selected.length >= 2) {
      return buildFilteredCompare(rawReviews, selected, filters);
    }
    return rawData;
  }, [rawData, rawReviews, hasDateFilter, selected, filters]);

  const toggleApp = (appName) => {
    setSelected((prev) => {
      if (prev.includes(appName)) {
        if (prev.length <= 2) return prev;
        return prev.filter((a) => a !== appName);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), appName];
      }
      return [...prev, appName];
    });
  };

  const radarDataFormatted = (data?.radar_data || []).map((row) => ({
    ...row,
    shortFeature: SHORT_ASPECT_LABEL[row.feature] || row.feature,
  }));

  return (
    <div className="space-y-5 md:space-y-6">
      <section className="relative overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-card">
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-[#68d332] via-[#FFA97B] to-[#E00000]"
        />
        <div className="p-5 md:p-6">
          <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 lg:text-3xl">
            Compare Apps
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Pick 2 or 3 apps to compare feature scores side by side.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {(allApps || []).map((appName) => {
              const active = selected.includes(appName);
              return (
                <button
                  key={appName}
                  onClick={() => toggleApp(appName)}
                  className={`smooth-btn inline-flex items-center gap-2 min-h-[44px] md:min-h-[38px] rounded-xl px-3.5 py-2 text-sm md:text-xs font-semibold ${
                    active
                      ? "bg-[#153B24] text-[#FFECCB] shadow-sm"
                      : "border border-stone-200 bg-stone-50 text-stone-800 hover:bg-[#F2FDE9] hover:border-[#79d147]/70"
                  }`}
                >
                  <AppMonogram name={appName} size="xs" />
                  <span>{appName} {active ? "✓" : ""}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <StarRatingNote />

      {loading && <LoadingState message="Comparing selected apps..." />}
      {error && (
        <div className="space-y-3">
          <ErrorBanner error={error} onRetry={() => fetchComparison(selected)} />
          {dateMismatchDetails?.suggested_common_range && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-2">
              <p className="font-bold">
                These apps cover non-overlapping dates. Apply the suggested overlapping date range:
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
                Use Common Range ({dateMismatchDetails.suggested_common_range.start_date} → {dateMismatchDetails.suggested_common_range.end_date})
              </button>
            </div>
          )}
        </div>
      )}

      {!loading && !error && data && (
        <div className="space-y-6">
          {data.app_type_warning && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs font-semibold text-amber-950">
              Peer-Type Note: {data.app_type_warning}
            </div>
          )}
          <PlainSummaryCard text={buildCompareSummary(data)} />
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Radar Chart */}
          <section className="rounded-2xl border border-stone-200/90 bg-white p-5 md:p-6 shadow-card">
            <h2 className="text-base font-bold text-stone-900">
              Feature Strength Radar (0–100)
            </h2>
            <p className="mb-3 text-xs text-stone-500">
              50 = neutral; closer to 100 = strongly positive; closer to 0 = negative.
            </p>
            <div className="h-[260px] md:h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarDataFormatted}>
                  <PolarGrid stroke={gridColor} />
                  <PolarAngleAxis dataKey="shortFeature" tick={{ fontSize: 11, fill: tickColor }} />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10, fill: axisMuted }} />
                  <Tooltip
                    content={
                      <ChartTooltip
                        valueFormatter={(val, name) => [`${val} / 100`, name]}
                      />
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: tickColor }} />
                  {data.apps.map((app, idx) => (
                    <Radar
                      key={app.app_name}
                      name={`${app.app_name} (${app.total_reviews})`}
                      dataKey={app.app_name}
                      stroke={radarPalette[idx % radarPalette.length]}
                      fill={radarPalette[idx % radarPalette.length]}
                      fillOpacity={0.2}
                      strokeWidth={2}
                    />
                  ))}
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* MOBILE (<768px): Stacked Feature Comparison Cards */}
          <section className="space-y-3 md:hidden">
            <h2 className="text-base font-bold text-stone-900">Feature-by-Feature Scores</h2>
            {data.feature_order.map((feat) => (
              <div
                key={feat}
                className="rounded-2xl border border-stone-200/90 bg-white p-4 shadow-card space-y-2.5"
              >
                <div className="text-sm font-bold capitalize text-stone-900">{feat}</div>
                <div className="divide-y divide-stone-100">
                  {data.apps.map((app) => {
                    const f = app.features[feat];
                    return (
                      <div key={app.app_name} className="flex items-center justify-between py-2 text-sm tabular-nums">
                        <span className="font-semibold text-stone-700">
                          {app.app_name}{" "}
                          <span className="text-xs font-normal text-stone-500">
                            ({app.total_reviews} reviews)
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setDrilldown({ appName: app.app_name, aspect: feat })}
                          className={`rounded-lg px-2 py-1 font-mono font-bold hover:bg-[#FFECCB] transition-colors ${
                            typeof f?.score_100 !== "number"
                              ? "text-stone-400"
                              : f.score_100 >= 10
                              ? "text-emerald-700"
                              : f.score_100 <= -10
                              ? "text-rose-700"
                              : "text-stone-700"
                          }`}
                          title={`Inspect ${app.app_name} ${feat} reviews`}
                        >
                          {typeof f?.score_100 === "number" ? (
                            <>
                              {f.score_100 >= 0 ? "+" : ""}
                              {f.score_100}
                            </>
                          ) : (
                            "insufficient data"
                          )}{" "}
                          <span className="text-xs font-normal text-stone-400">
                            ({f?.mentions ?? 0})
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>

          {/* TABLET & LAPTOP (>=768px): Side-by-Side Feature Table */}
          <section className="hidden md:block rounded-2xl border border-stone-200/90 bg-white p-6 shadow-card overflow-x-auto">
            <h2 className="text-base font-bold text-stone-900">
              Feature-by-Feature Score Table (-100 to +100)
            </h2>
            <p className="mb-4 text-xs text-stone-500">
              Click any feature score to inspect the underlying customer reviews.
            </p>
            <table className="w-full text-left text-sm tabular-nums">
              <thead>
                <tr className="border-b border-stone-200 text-xs uppercase text-stone-500">
                  <th className="py-2.5 pr-3">Feature</th>
                  {data.apps.map((app) => (
                    <th key={app.app_name} className="py-2.5 px-2">
                      <div className="flex items-center gap-1.5 text-stone-900">
                        <AppMonogram name={app.app_name} size="xs" />
                        <span>{app.app_name}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1 font-normal normal-case">
                        <ReviewCountPill count={app.total_reviews} />
                        <LowSampleBadge totalReviews={app.total_reviews} />
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.feature_order.map((feat) => {
                  const isFocused = filters.feature === feat;
                  return (
                  <tr
                    key={feat}
                    className={
                      isFocused
                        ? "bg-[#FFECCB]/55 ring-1 ring-inset ring-[#FFA97B]"
                        : "hover:bg-stone-50/70"
                    }
                  >
                    <td className="py-3 pr-3 font-semibold capitalize text-stone-800">{feat}</td>
                    {data.apps.map((app) => {
                      const f = app.features[feat];
                      return (
                        <td key={app.app_name} className="py-3 px-2">
                          <button
                            type="button"
                            onClick={() => setDrilldown({ appName: app.app_name, aspect: feat })}
                            className="inline-flex items-center rounded-lg px-2 py-1 hover:bg-[#FFECCB]/80 transition-colors"
                            title={`Inspect ${app.app_name} ${feat} reviews`}
                          >
                            <span
                              className={`font-mono font-bold ${
                                typeof f?.score_100 !== "number"
                                  ? "text-stone-400 text-xs"
                                  : f.score_100 >= 10
                                  ? "text-emerald-700"
                                  : f.score_100 <= -10
                                  ? "text-rose-700"
                                  : "text-stone-700"
                              }`}
                            >
                              {typeof f?.score_100 === "number" ? (
                                <>
                                  {f.score_100 >= 0 ? "+" : ""}
                                  {f.score_100}
                                </>
                              ) : (
                                "insufficient data"
                              )}
                            </span>
                            <span className="ml-1.5 text-xs text-stone-400">
                              ({f?.mentions ?? 0})
                            </span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                  );
                })}
                <tr className="bg-stone-50/90 font-semibold">
                  <td className="py-3 pr-3 text-stone-800">Overall % Positive</td>
                  {data.apps.map((app) => (
                    <td key={app.app_name} className="py-3 px-2 text-emerald-700">
                      {app.positive_pct}% ({app.total_reviews} reviews)
                    </td>
                  ))}
                </tr>
                <tr className="bg-stone-50/90 font-semibold">
                  <td className="py-3 pr-3 text-stone-800">Approx. Star Rating</td>
                  {data.apps.map((app) => (
                    <td key={app.app_name} className="py-3 px-2 text-amber-700">
                      {app.avg_star_rating.toFixed(2)} ★
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </section>
          </div>
        </div>
      )}

      {!loading && !error && !data && <EmptyState title="Pick at least 2 apps to compare" />}

      <ReviewDrilldownDrawer
        target={drilldown}
        excludeLowQuality={excludeLowQuality}
        onClose={() => setDrilldown(null)}
      />
    </div>
  );
}
