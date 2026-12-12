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

const RADAR_COLORS = ["#4f46e5", "#10b981", "#f97316"];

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
        if (prev.length <= 2) return prev; // Keep at least 2 selected
        return prev.filter((a) => a !== appName);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), appName]; // Keep max 3 selected
      }
      return [...prev, appName];
    });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Compare Apps Side-by-Side
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Select <strong>2 or 3 apps</strong> below to compare their feature-level sentiment radar and scores.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {(allApps || []).map((appName) => {
            const active = selected.includes(appName);
            return (
              <button
                key={appName}
                onClick={() => toggleApp(appName)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {appName} {active ? "✓" : ""}
              </button>
            );
          })}
        </div>
      </div>

      <StarRatingNote />

      {loading && <LoadingState message="Comparing selected apps..." />}
      {error && <ErrorBanner error={error} onRetry={() => fetchComparison(selected)} />}

      {!loading && !error && data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Radar Chart */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">
              Feature Strength Radar (0–100 normalized)
            </h2>
            <p className="mb-3 text-xs text-slate-500">
              50 = neutral sentiment; closer to 100 = strongly positive; closer to 0 = strongly negative.
            </p>
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={data.radar_data}>
                  <PolarGrid stroke="#e2e8f0" />
                  <PolarAngleAxis dataKey="feature" tick={{ fontSize: 12 }} />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {data.apps.map((app, idx) => (
                    <Radar
                      key={app.app_name}
                      name={`${app.app_name} (${app.total_reviews} reviews)`}
                      dataKey={app.app_name}
                      stroke={RADAR_COLORS[idx % RADAR_COLORS.length]}
                      fill={RADAR_COLORS[idx % RADAR_COLORS.length]}
                      fillOpacity={0.2}
                    />
                  ))}
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Feature Comparison Table */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm overflow-x-auto">
            <h2 className="text-base font-bold text-slate-900">
              Feature-by-Feature Score Table (-100 to +100)
            </h2>
            <p className="mb-4 text-xs text-slate-500">
              Shows aspect sentiment score and sentence mention count per feature.
            </p>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Feature</th>
                  {data.apps.map((app) => (
                    <th key={app.app_name} className="py-2.5 px-2">
                      <div>{app.app_name}</div>
                      <div className="mt-1 flex flex-wrap gap-1 font-normal normal-case">
                        <ReviewCountPill count={app.total_reviews} />
                        <LowSampleBadge totalReviews={app.total_reviews} />
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.feature_order.map((feat) => (
                  <tr key={feat}>
                    <td className="py-3 pr-3 font-semibold capitalize text-slate-800">{feat}</td>
                    {data.apps.map((app) => {
                      const f = app.features[feat];
                      return (
                        <td key={app.app_name} className="py-3 px-2">
                          <span
                            className={`font-bold ${
                              f.score_100 >= 10
                                ? "text-emerald-700"
                                : f.score_100 <= -10
                                ? "text-rose-700"
                                : "text-slate-700"
                            }`}
                          >
                            {f.score_100 >= 0 ? "+" : ""}
                            {f.score_100}
                          </span>
                          <span className="ml-1.5 text-xs text-slate-400">
                            ({f.mentions} mentions)
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold">
                  <td className="py-3 pr-3 text-slate-800">Overall % Positive</td>
                  {data.apps.map((app) => (
                    <td key={app.app_name} className="py-3 px-2 text-emerald-700">
                      {app.positive_pct}% ({app.total_reviews} reviews)
                    </td>
                  ))}
                </tr>
                <tr className="bg-slate-50 font-semibold">
                  <td className="py-3 pr-3 text-slate-800">Approx. Star Rating</td>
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
