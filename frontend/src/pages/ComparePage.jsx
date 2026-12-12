import React, { useEffect, useState } from "react";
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
  EmptyState,
  ErrorBanner,
  LoadingState,
  LowSampleBadge,
  ReviewCountPill,
  StarRatingNote,
} from "../components/CommonUI";

const RADAR_COLORS = ["#0f766e", "#ea580c", "#7c3aed"];

export default function ComparePage({ allApps, excludeLowQuality = false }) {
  const [selected, setSelected] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (allApps && allApps.length >= 2 && selected.length === 0) {
      setSelected(allApps.slice(0, 2));
    }
  }, [allApps]);

  const fetchComparison = async (appsToCompare) => {
    if (appsToCompare.length < 2) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.compareApps(appsToCompare, excludeLowQuality);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selected.length >= 2) {
      fetchComparison(selected);
    }
  }, [selected, excludeLowQuality]);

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

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-stone-200/90 bg-white p-6 shadow-card">
        <span className="text-[11px] font-bold uppercase tracking-widest text-teal-700">
          Head-to-Head Analysis
        </span>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-stone-900 sm:text-3xl">
          Compare Apps Side-by-Side
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Select <strong>2 or 3 apps</strong> below to compare their feature-level sentiment radar and scores.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {(allApps || []).map((appName) => {
            const active = selected.includes(appName);
            return (
              <button
                key={appName}
                onClick={() => toggleApp(appName)}
                className={`rounded-xl px-4 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                  active
                    ? "bg-teal-700 text-white shadow-sm"
                    : "border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                }`}
              >
                {appName} {active ? "✓" : ""}
              </button>
            );
          })}
        </div>
      </section>

      <StarRatingNote />

      {loading && <LoadingState message="Comparing selected apps..." />}
      {error && <ErrorBanner error={error} onRetry={() => fetchComparison(selected)} />}

      {!loading && !error && data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Radar Chart */}
          <div className="rounded-2xl border border-stone-200/90 bg-white p-6 shadow-card">
            <h2 className="text-base font-bold text-stone-900">
              Feature Strength Radar (0–100 normalized)
            </h2>
            <p className="mb-3 text-xs text-stone-500">
              50 = neutral sentiment; closer to 100 = strongly positive; closer to 0 = strongly negative.
            </p>
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={data.radar_data}>
                  <PolarGrid stroke="#e7e5e4" />
                  <PolarAngleAxis dataKey="feature" tick={{ fontSize: 12, fill: "#44403c" }} />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10, fill: "#78716c" }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #e7e5e4",
                      boxShadow: "0 8px 24px -8px rgba(0,0,0,0.12)",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {data.apps.map((app, idx) => (
                    <Radar
                      key={app.app_name}
                      name={`${app.app_name} (${app.total_reviews} reviews)`}
                      dataKey={app.app_name}
                      stroke={RADAR_COLORS[idx % RADAR_COLORS.length]}
                      fill={RADAR_COLORS[idx % RADAR_COLORS.length]}
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                  ))}
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Feature Comparison Table */}
          <div className="rounded-2xl border border-stone-200/90 bg-white p-6 shadow-card overflow-x-auto">
            <h2 className="text-base font-bold text-stone-900">
              Feature-by-Feature Score Table (-100 to +100)
            </h2>
            <p className="mb-4 text-xs text-stone-500">
              Shows aspect sentiment score and sentence mention count per feature.
            </p>
            <table className="w-full text-left text-sm tabular-nums">
              <thead>
                <tr className="border-b border-stone-200 text-xs uppercase text-stone-500">
                  <th className="py-2.5 pr-3">Feature</th>
                  {data.apps.map((app) => (
                    <th key={app.app_name} className="py-2.5 px-2">
                      <div className="text-stone-900">{app.app_name}</div>
                      <div className="mt-1 flex flex-wrap gap-1 font-normal normal-case">
                        <ReviewCountPill count={app.total_reviews} />
                        <LowSampleBadge totalReviews={app.total_reviews} />
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.feature_order.map((feat) => (
                  <tr key={feat} className="hover:bg-stone-50/70">
                    <td className="py-3 pr-3 font-semibold capitalize text-stone-800">{feat}</td>
                    {data.apps.map((app) => {
                      const f = app.features[feat];
                      return (
                        <td key={app.app_name} className="py-3 px-2">
                          <span
                            className={`font-mono font-bold ${
                              f.score_100 >= 10
                                ? "text-emerald-700"
                                : f.score_100 <= -10
                                ? "text-rose-700"
                                : "text-stone-700"
                            }`}
                          >
                            {f.score_100 >= 0 ? "+" : ""}
                            {f.score_100}
                          </span>
                          <span className="ml-1.5 text-xs text-stone-400">
                            ({f.mentions})
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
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
          </div>
        </div>
      )}

      {!loading && !error && !data && <EmptyState title="Pick at least 2 apps to compare" />}
    </div>
  );
}
