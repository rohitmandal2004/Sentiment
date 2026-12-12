import React, { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, ThumbsDown, ThumbsUp } from "lucide-react";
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

export default function AppDetailPage({
  selectedApp,
  allApps,
  onSelectApp,
  excludeLowQuality = false,
}) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedTopic, setSelectedTopic] = useState(null);

  const activeApp = selectedApp || (allApps && allApps[0]) || "Swiggy";

  const fetchDetail = async (appName) => {
    if (!appName) return;
    setLoading(true);
    setError("");
    setSelectedTopic(null);
    try {
      const res = await api.getAppDetail(appName, excludeLowQuality);
      setDetail(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail(activeApp);
  }, [activeApp, excludeLowQuality]);

  if (loading) return <LoadingState message={`Loading ${activeApp} analytics...`} />;
  if (error) return <ErrorBanner error={error} onRetry={() => fetchDetail(activeApp)} />;
  if (!detail) return <EmptyState title="Select an app to inspect" />;

  const {
    summary,
    features,
    emotion_breakdown = [],
    monthly_trend,
    spike_alerts = { mean_negative_pct: 0, std_negative_pct: 0, threshold_pct: 0, alerts: [] },
    top_positive_reviews,
    top_negative_reviews,
    complaint_keywords,
    complaint_topics = [],
  } = detail;

  const barData = features.map((f) => ({
    feature: f.aspect.replace(/\b\w/g, (c) => c.toUpperCase()),
    score: f.score_100,
    mentions: f.mentions,
    dominant_emotion: f.dominant_emotion || "neutral",
  }));

  const emotionColors = {
    joy: "#10b981",
    anger: "#ef4444",
    sadness: "#3b82f6",
    disgust: "#a855f7",
    fear: "#f59e0b",
    surprise: "#06b6d4",
    neutral: "#94a3b8",
  };

  return (
    <div className="space-y-6">
      {/* App selector bar */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-stone-200/90 bg-white p-6 shadow-card md:flex-row md:items-center">
        <div className="flex items-start gap-3.5">
          <AppMonogram name={summary.app_name} />
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-extrabold tracking-tight text-stone-900">
                {summary.app_name} Deep Dive
              </h1>
              <ReviewCountPill count={summary.total_reviews} />
              <LowSampleBadge totalReviews={summary.total_reviews} />
            </div>
            <p className="mt-1 text-sm text-stone-600">
              Feature-level sentiment, emotions, monthly trend, complaint themes, and top reviews.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(allApps || []).map((appName) => (
            <button
              key={appName}
              onClick={() => onSelectApp(appName)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                appName === summary.app_name
                  ? "bg-teal-700 text-white shadow-sm"
                  : "border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
              }`}
            >
              {appName}
            </button>
          ))}
        </div>
      </section>

      <StarRatingNote />

      {/* Summary Bar */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card md:col-span-2">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-500">
              Sentiment Distribution ({summary.total_reviews} reviews)
            </span>
            <span className="font-mono text-sm font-bold tabular-nums text-stone-800">
              Avg Score: {summary.avg_sentiment_score >= 0 ? "+" : ""}
              {summary.avg_sentiment_score}
            </span>
          </div>
          <SentimentBar
            positive={summary.positive_pct}
            neutral={summary.neutral_pct}
            negative={summary.negative_pct}
          />
        </div>
        <div className="flex flex-col justify-center rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card">
          <span className="text-xs font-bold uppercase tracking-wider text-stone-500">
            Approx. Star Rating ({summary.total_reviews} reviews)
          </span>
          <span className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-amber-600">
            {summary.avg_star_rating.toFixed(2)} / 5.0
          </span>
          <span className="text-[11px] text-stone-500">Approximate label only</span>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Feature-wise Bar Chart */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">
            Feature-wise Sentiment Score (-100 to +100)
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            Computed only on sentences mentioning each feature’s keywords.
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} margin={{ top: 10, right: 15, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="feature" tick={{ fontSize: 11 }} interval={0} angle={-12} textAnchor="end" />
                <YAxis domain={[-100, 100]} tick={{ fontSize: 11 }} />
                <ReferenceLine y={0} stroke="#64748b" />
                <Tooltip
                  formatter={(value, _name, props) => [
                    `${value > 0 ? "+" : ""}${value} (${props.payload.mentions} mentions · mostly ${props.payload.dominant_emotion})`,
                    "Score",
                  ]}
                />
                <Bar dataKey="score" radius={[6, 6, 0, 0]}>
                  {barData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.score >= 0 ? "#10b981" : "#f43f5e"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
            {features.map((f) => (
              <span
                key={f.aspect}
                className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700"
              >
                <strong className="capitalize">{f.aspect}:</strong> mostly{" "}
                <span className="font-semibold capitalize text-indigo-700">
                  {f.dominant_emotion || "neutral"}
                </span>
              </span>
            ))}
          </div>
        </div>

        {/* Monthly Sentiment Trend */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">
            Sentiment Trend Over Time (Monthly)
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            Percentage of positive vs negative reviews each month.
          </p>
          {monthly_trend.length === 0 ? (
            <EmptyState title="No monthly trend data" />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthly_trend} margin={{ top: 10, right: 15, left: 0, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="positive_pct"
                    name="% Positive"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="negative_pct"
                    name="% Negative"
                    stroke="#f43f5e"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                  {spike_alerts.threshold_pct > 0 && (
                    <ReferenceLine
                      y={spike_alerts.threshold_pct}
                      stroke="#dc2626"
                      strokeDasharray="4 4"
                    />
                  )}
                  {(spike_alerts.alerts || []).map((alert) => (
                    <ReferenceDot
                      key={alert.month}
                      x={alert.month}
                      y={alert.negative_pct}
                      r={7}
                      fill="#dc2626"
                      stroke="#ffffff"
                      strokeWidth={2}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Spike Alert Summary */}
          <div className="mt-3 border-t border-slate-100 pt-3">
            {spike_alerts.alerts && spike_alerts.alerts.length > 0 ? (
              <div className="space-y-2">
                {spike_alerts.alerts.map((alert) => (
                  <div
                    key={alert.month}
                    className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                      Spike Alert in {alert.month}: {alert.negative_pct}% negative (+
                      {alert.delta_above_avg}% above {spike_alerts.mean_negative_pct}% avg,
                      threshold {spike_alerts.threshold_pct}%)
                    </div>
                    {alert.top_complaint_words && alert.top_complaint_words.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold">Top complaint words:</span>
                        {alert.top_complaint_words.map((w) => (
                          <span
                            key={w.word}
                            className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-rose-800 border border-rose-200"
                          >
                            {w.word} ({w.count})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No abnormal negative spike detected (alert threshold: &gt;{" "}
                {spike_alerts.threshold_pct}% = mean + 1.5&sigma;).
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Emotion Breakdown Chart */}
      {emotion_breakdown.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">
            Emotion Detection Breakdown (7 Emotions)
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            Detected via <code>j-hartmann/emotion-english-distilroberta-base</code> across {summary.total_reviews} reviews.
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={emotion_breakdown} margin={{ top: 5, right: 15, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="emotion" tick={{ fontSize: 11 }} />
                <YAxis unit="%" tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(val, _name, props) => [`${val}% (${props.payload.count} reviews)`, "Share"]}
                />
                <Bar dataKey="pct" radius={[6, 6, 0, 0]}>
                  {emotion_breakdown.map((entry) => (
                    <Cell key={entry.emotion} fill={emotionColors[entry.emotion] || "#6366f1"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Complaint Keywords */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Most Common Complaint Keywords</h2>
        <p className="mb-3 text-xs text-slate-500">
          Lemmatized frequent words extracted from negative reviews for {summary.app_name}.
        </p>
        {complaint_keywords.length === 0 ? (
          <p className="text-xs text-slate-500">No negative reviews to extract keywords from.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {complaint_keywords.map((kw) => (
              <span
                key={kw.word}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-800"
              >
                <span>{kw.word}</span>
                <span className="rounded-full bg-rose-200/80 px-1.5 py-0.5 text-[10px] font-bold">
                  {kw.count}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Complaint Topics (TF-IDF + KMeans) */}
      {complaint_topics.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Complaint Themes (TF-IDF + KMeans Clustering)
            </h2>
            <p className="text-xs text-slate-500">
              Click any theme to view all negative reviews grouped into that complaint cluster.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {complaint_topics.map((topic) => {
              const active = selectedTopic?.topic_id === topic.topic_id;
              return (
                <button
                  type="button"
                  key={topic.topic_id}
                  onClick={() => setSelectedTopic(active ? null : topic)}
                  className={`text-left rounded-xl border p-4 transition ${
                    active
                      ? "border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-200"
                      : "border-slate-200 bg-slate-50 hover:border-indigo-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{topic.label}</h3>
                    <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                      {topic.review_count} reviews
                    </span>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {topic.example_reviews.map((ex) => (
                      <p key={ex.id} className="text-xs text-slate-600 line-clamp-2">
                        • {ex.text}
                      </p>
                    ))}
                  </div>
                  <div className="mt-2 text-[11px] font-semibold text-indigo-700">
                    {active ? "Click to collapse full list" : "Click to see all reviews in this theme →"}
                  </div>
                </button>
              );
            })}
          </div>

          {selectedTopic && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-indigo-950">
                  All {selectedTopic.review_count} reviews in “{selectedTopic.label}”
                </h3>
                <button
                  onClick={() => setSelectedTopic(null)}
                  className="text-xs font-semibold text-indigo-700 hover:underline"
                >
                  Close
                </button>
              </div>
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {selectedTopic.all_reviews.map((rev) => (
                  <div key={rev.id} className="rounded-lg border border-indigo-100 bg-white p-3 text-xs text-slate-800">
                    <p>{rev.text}</p>
                    <div className="mt-1 flex gap-3 text-[11px] text-slate-500">
                      <span>Date: {rev.date}</span>
                      <span>Rating: {rev.rating}★</span>
                      <span className="capitalize">Emotion: {rev.emotion_label}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top 5 Positive & Top 5 Negative Reviews */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2 text-emerald-700">
            <ThumbsUp className="h-4 w-4" />
            <h2 className="text-base font-bold">Top 5 Positive Reviews</h2>
          </div>
          {top_positive_reviews.length === 0 ? (
            <EmptyState title="No positive reviews found" />
          ) : (
            <div className="space-y-3">
              {top_positive_reviews.map((rev) => (
                <div key={rev.id} className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3.5">
                  <p className="text-sm text-slate-800">{rev.text}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    <span>Date: {rev.date}</span>
                    <span>Rating: {rev.rating}★ (approx.)</span>
                    <span>HF Conf: {(rev.hf_confidence * 100).toFixed(0)}%</span>
                    <span>VADER: {rev.vader_label}</span>
                    {rev.is_low_quality && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                        {rev.quality_flag_reason || "possibly low-quality"}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2 text-rose-700">
            <ThumbsDown className="h-4 w-4" />
            <h2 className="text-base font-bold">Top 5 Negative Reviews</h2>
          </div>
          {top_negative_reviews.length === 0 ? (
            <EmptyState title="No negative reviews found" />
          ) : (
            <div className="space-y-3">
              {top_negative_reviews.map((rev) => (
                <div key={rev.id} className="rounded-xl border border-rose-100 bg-rose-50/40 p-3.5">
                  <p className="text-sm text-slate-800">{rev.text}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    <span>Date: {rev.date}</span>
                    <span>Rating: {rev.rating}★ (approx.)</span>
                    <span>HF Conf: {(rev.hf_confidence * 100).toFixed(0)}%</span>
                    <span>VADER: {rev.vader_label}</span>
                    {rev.is_low_quality && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                        {rev.quality_flag_reason || "possibly low-quality"}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
