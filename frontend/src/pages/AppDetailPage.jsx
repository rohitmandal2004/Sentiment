import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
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
  ChartTooltip,
  EmptyState,
  ErrorBanner,
  LoadingState,
  LowSampleBadge,
  ReviewCountPill,
  SentimentBar,
  StarRatingNote,
} from "../components/CommonUI";

const SHORT_FEATURE_LABELS = {
  delivery: "Delivery",
  "food quality": "Food",
  "app experience": "App UX",
  "customer support": "Support",
  price: "Price",
};

const MOBILE_SECTIONS = [
  { id: "features", label: "Features" },
  { id: "trend", label: "Trend" },
  { id: "emotions", label: "Emotions" },
  { id: "topics", label: "Complaints" },
  { id: "reviews", label: "Reviews" },
];

const EMOTION_COLORS = {
  joy: "#68d332",
  anger: "#E00000",
  sadness: "#FFA97B",
  disgust: "#b80000",
  fear: "#e58958",
  surprise: "#9FED72",
  neutral: "#a8a29e",
};

export default function AppDetailPage({
  selectedApp,
  allApps,
  onSelectApp,
  excludeLowQuality = false,
}) {
  const { name: routeAppName } = useParams();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedTopic, setSelectedTopic] = useState(null);
  const [mobileTab, setMobileTab] = useState("features");

  const activeApp = routeAppName || selectedApp || (allApps && allApps[0]) || "Swiggy";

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
    feature: SHORT_FEATURE_LABELS[f.aspect] || f.aspect,
    fullFeature: f.aspect.replace(/\b\w/g, (c) => c.toUpperCase()),
    score: f.score_100,
    mentions: f.mentions,
    dominant_emotion: f.dominant_emotion || "neutral",
  }));

  const shortTrend = monthly_trend.map((m) => ({
    ...m,
    shortMonth: m.month.slice(2),
  }));

  return (
    <div className="space-y-5 md:space-y-6">
      {/* App selector bar */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-stone-200/90 bg-white p-5 md:p-6 shadow-card md:flex-row md:items-center">
        <div className="flex items-start gap-3.5">
          <AppMonogram name={summary.app_name} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-stone-900">
                {summary.app_name} Deep Dive
              </h1>
              <ReviewCountPill count={summary.total_reviews} />
              <LowSampleBadge totalReviews={summary.total_reviews} />
            </div>
            <p className="mt-1 text-base md:text-sm text-stone-600">
              Feature-level sentiment, emotions, monthly trend, complaint themes, and top reviews.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(allApps || []).map((appName) => (
            <button
              key={appName}
              onClick={() => onSelectApp(appName)}
              className={`smooth-btn inline-flex items-center gap-1.5 min-h-[44px] md:min-h-[36px] rounded-xl px-3 py-2 text-xs font-semibold ${
                appName === summary.app_name
                  ? "bg-[#E00000] text-[#FFECCB] shadow-sm"
                  : "border border-stone-200 bg-[#FFECCB]/40 text-stone-800 hover:bg-[#FFECCB]"
              }`}
            >
              <AppMonogram name={appName} size="xs" />
              <span>{appName}</span>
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
              Avg: {summary.avg_sentiment_score >= 0 ? "+" : ""}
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

      {/* MOBILE ONLY (<768px): Section Tabs so mobile stays compact */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 md:hidden" role="tablist" aria-label="App Detail Sections">
        {MOBILE_SECTIONS.map((sec) => {
          const active = mobileTab === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMobileTab(sec.id)}
              className={`min-h-[44px] shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition duration-150 ${
                active
                  ? "bg-[#E00000] text-[#FFECCB] shadow-sm"
                  : "border border-stone-200 bg-white text-stone-700"
              }`}
            >
              {sec.label}
            </button>
          );
        })}
      </div>

      {/* DESKTOP & TABLET GRID:
          - Tablet (md): 2 cols for charts, full-width below for reviews/complaints
          - Laptop (lg): 8 cols left (charts + topics), 4 cols right (keywords + reviews) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Analytics Column (8 cols on lg) */}
        <div className="space-y-6 lg:col-span-8">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Feature-wise Bar Chart */}
            <section
              className={`rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card ${
                mobileTab === "features" ? "block" : "hidden md:block"
              }`}
            >
              <h2 className="text-base font-bold text-stone-900">
                Feature-wise Score (-100 to +100)
              </h2>
              <p className="mb-3 text-xs text-stone-500">
                Scored on feature-mentioning clauses only.
              </p>
              <div className="h-[250px] md:h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData} margin={{ top: 10, right: 10, left: -12, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                    <XAxis dataKey="feature" tick={{ fontSize: 11, fill: "#44403c" }} interval={0} />
                    <YAxis domain={[-100, 100]} tick={{ fontSize: 11, fill: "#78716c" }} />
                    <ReferenceLine y={0} stroke="#78716c" />
                    <Tooltip
                      content={
                        <ChartTooltip
                          valueFormatter={(value, _name, props) => [
                            `${value > 0 ? "+" : ""}${value} (${props.payload.mentions} mentions · mostly ${props.payload.dominant_emotion})`,
                            props.payload.fullFeature,
                          ]}
                        />
                      }
                    />
                    <Bar dataKey="score" radius={[6, 6, 0, 0]}>
                      {barData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.score >= 0 ? "#68d332" : "#E00000"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-stone-100 pt-3">
                {features.map((f) => (
                  <span
                    key={f.aspect}
                    className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] text-stone-700"
                  >
                    <strong className="capitalize">{SHORT_FEATURE_LABELS[f.aspect] || f.aspect}:</strong>{" "}
                    mostly{" "}
                    <span className="font-semibold capitalize text-[#B80000]">
                      {f.dominant_emotion || "neutral"}
                    </span>
                  </span>
                ))}
              </div>
            </section>

            {/* Monthly Sentiment Trend */}
            <section
              className={`rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card ${
                mobileTab === "trend" ? "block" : "hidden md:block"
              }`}
            >
              <h2 className="text-base font-bold text-stone-900">
                Monthly Sentiment Trend
              </h2>
              <p className="mb-3 text-xs text-stone-500">
                Positive vs negative review share over time.
              </p>
              {monthly_trend.length === 0 ? (
                <EmptyState title="No monthly trend data" />
              ) : (
                <div className="h-[250px] md:h-[320px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={shortTrend} margin={{ top: 10, right: 10, left: -12, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                      <XAxis dataKey="shortMonth" tick={{ fontSize: 11, fill: "#44403c" }} interval="preserveStartEnd" />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#78716c" }} unit="%" />
                      <Tooltip
                        content={
                          <ChartTooltip
                            valueFormatter={(val, name) => [`${val}%`, name]}
                          />
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Line
                        type="monotone"
                        dataKey="positive_pct"
                        name="% Positive"
                        stroke="#4ab81b"
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="negative_pct"
                        name="% Negative"
                        stroke="#E00000"
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                      />
                      {spike_alerts.threshold_pct > 0 && (
                        <ReferenceLine
                          y={spike_alerts.threshold_pct}
                          stroke="#E00000"
                          strokeDasharray="4 4"
                        />
                      )}
                      {(spike_alerts.alerts || []).map((alert) => (
                        <ReferenceDot
                          key={alert.month}
                          x={alert.month.slice(2)}
                          y={alert.negative_pct}
                          r={6}
                          fill="#E00000"
                          stroke="#FFECCB"
                          strokeWidth={2}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="mt-3 border-t border-stone-100 pt-3">
                {spike_alerts.alerts && spike_alerts.alerts.length > 0 ? (
                  <div className="space-y-2">
                    {spike_alerts.alerts.map((alert) => (
                      <div
                        key={alert.month}
                        className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"
                      >
                        <div className="flex items-center gap-1.5 font-bold">
                          <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                          Spike in {alert.month}: {alert.negative_pct}% negative (+
                          {alert.delta_above_avg}% above avg)
                        </div>
                        {alert.top_complaint_words?.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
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
                  <p className="text-xs text-stone-500">
                    No negative spikes detected (threshold: &gt; {spike_alerts.threshold_pct}%).
                  </p>
                )}
              </div>
            </section>
          </div>

          {/* Emotion Breakdown Chart */}
          {emotion_breakdown.length > 0 && (
            <section
              className={`rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card ${
                mobileTab === "emotions" ? "block" : "hidden md:block"
              }`}
            >
              <h2 className="text-base font-bold text-stone-900">
                Emotion Detection Breakdown (7 Emotions)
              </h2>
              <p className="mb-3 text-xs text-stone-500">
                Detected via <code className="font-mono">j-hartmann/emotion-english-distilroberta-base</code>.
              </p>
              <div className="h-[240px] md:h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={emotion_breakdown} margin={{ top: 5, right: 10, left: -12, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                    <XAxis dataKey="emotion" tick={{ fontSize: 11, fill: "#44403c" }} interval={0} />
                    <YAxis unit="%" tick={{ fontSize: 11, fill: "#78716c" }} />
                    <Tooltip
                      content={
                        <ChartTooltip
                          valueFormatter={(val, _name, props) => [
                            `${val}% (${props.payload.count} reviews)`,
                            "Share",
                          ]}
                        />
                      }
                    />
                    <Bar dataKey="pct" radius={[6, 6, 0, 0]}>
                      {emotion_breakdown.map((entry) => (
                        <Cell key={entry.emotion} fill={EMOTION_COLORS[entry.emotion] || "#E00000"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {/* Complaint Topics (TF-IDF + KMeans) */}
          {complaint_topics.length > 0 && (
            <section
              className={`rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card space-y-4 ${
                mobileTab === "topics" ? "block" : "hidden md:block"
              }`}
            >
              <div>
                <h2 className="text-base font-bold text-stone-900">
                  Complaint Themes (TF-IDF + KMeans)
                </h2>
                <p className="text-xs text-stone-500">
                  Tap any theme to inspect all negative reviews in that cluster.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {complaint_topics.map((topic) => {
                  const active = selectedTopic?.topic_id === topic.topic_id;
                  return (
                    <button
                      type="button"
                      key={topic.topic_id}
                      onClick={() => setSelectedTopic(active ? null : topic)}
                      className={`smooth-btn text-left rounded-xl border p-4 ${
                        active
                          ? "border-[#E00000] bg-[#FFECCB]/60 ring-2 ring-[#E00000]/20"
                          : "border-stone-200 bg-stone-50/80 hover:border-[#E00000]/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-stone-900">{topic.label}</h3>
                        <span className="shrink-0 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-rose-800">
                          {topic.review_count} reviews
                        </span>
                      </div>
                      <div className="mt-2 space-y-1">
                        {topic.example_reviews.map((ex) => (
                          <p key={ex.id} className="text-xs text-stone-600 line-clamp-2">
                            • {ex.text}
                          </p>
                        ))}
                      </div>
                      <div className="mt-2 text-[11px] font-semibold text-[#B80000]">
                        {active ? "Tap to collapse" : "Tap to view all reviews →"}
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedTopic && (
                <div className="animate-fade-in rounded-xl border border-[#E00000]/25 bg-[#FFECCB]/45 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-stone-900">
                      All {selectedTopic.review_count} reviews in “{selectedTopic.label}”
                    </h3>
                    <button
                      onClick={() => setSelectedTopic(null)}
                      className="min-h-[36px] px-2 text-xs font-semibold text-[#B80000] hover:underline"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {selectedTopic.all_reviews.map((rev) => (
                      <div key={rev.id} className="rounded-lg border border-[#E00000]/15 bg-white p-3 text-xs text-stone-800">
                        <p>{rev.text}</p>
                        <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-stone-500">
                          <span>Date: {rev.date}</span>
                          <span>Rating: {rev.rating}★</span>
                          <span className="capitalize">Emotion: {rev.emotion_label}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        {/* Side Column on Laptop (4 cols on lg): Keywords + Top Positive/Negative Reviews */}
        <aside className="space-y-6 lg:col-span-4">
          {/* Complaint Keywords */}
          <section
            className={`rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card ${
              mobileTab === "topics" ? "block" : "hidden md:block"
            }`}
          >
            <h2 className="text-base font-bold text-stone-900">Top Complaint Words</h2>
            <p className="mb-3 text-xs text-stone-500">
              Frequent lemmatized words in negative {summary.app_name} reviews.
            </p>
            {complaint_keywords.length === 0 ? (
              <p className="text-xs text-stone-500">No negative reviews to extract keywords from.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {complaint_keywords.map((kw) => (
                  <span
                    key={kw.word}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-800"
                  >
                    <span>{kw.word}</span>
                    <span className="rounded-full bg-rose-200/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums">
                      {kw.count}
                    </span>
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Top Positive & Negative Reviews */}
          <div
            className={`space-y-6 ${
              mobileTab === "reviews" ? "block" : "hidden md:grid md:grid-cols-2 md:gap-6 md:space-y-0 lg:block lg:space-y-6"
            }`}
          >
            <section className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card">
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
                      <p className="text-sm leading-relaxed text-stone-800">{rev.text}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2.5 text-[11px] text-stone-500">
                        <span>{rev.date}</span>
                        <span>{rev.rating}★ (approx.)</span>
                        <span>HF: {(rev.hf_confidence * 100).toFixed(0)}%</span>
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
            </section>

            <section className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card">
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
                      <p className="text-sm leading-relaxed text-stone-800">{rev.text}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2.5 text-[11px] text-stone-500">
                        <span>{rev.date}</span>
                        <span>{rev.rating}★ (approx.)</span>
                        <span>HF: {(rev.hf_confidence * 100).toFixed(0)}%</span>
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
            </section>
          </div>
        </aside>
      </div>
    </div>
  );
}
