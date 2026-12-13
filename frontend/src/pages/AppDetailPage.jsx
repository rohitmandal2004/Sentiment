import React, { useEffect, useMemo, useState } from "react";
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
  PlainSummaryCard,
  ReviewCountPill,
  SentimentBar,
  StarRatingNote,
} from "../components/CommonUI";
import { buildAppDetailSummary } from "../utils/summaryTemplates";
import ReviewDrilldownDrawer from "../components/ReviewDrilldownDrawer";
import { fetchAnalyzedReviews, peekAnalyzedReviews } from "../utils/reviewDrilldown";
import { buildFilteredAppDetail, useDashboardFilters } from "../utils/filters";

const SHORT_FEATURE_LABELS = {
  delivery_time: "Delivery Time",
  food_quality: "Food Quality",
  packaging: "Packaging",
  order_accuracy: "Order Accuracy",
  delivery_partner: "Rider",
  app_experience: "App UX",
  customer_support: "Support",
  pricing_fees: "Fees & Price",
  offers: "Offers",
};

const PARTY_COLORS = {
  platform: "#E00000",
  delivery_partner: "#FFA97B",
  restaurant: "#153B24",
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
  const { filters, clearFilters } = useDashboardFilters();
  const isDark = false;
  const gridColor = "#e7e5e4";
  const tickColor = "#44403c";
  const axisMuted = "#78716c";
  const posColor = "#68d332";
  const negColor = "#E00000";

  const activeApp =
    routeAppName ||
    (filters.app !== "all" ? filters.app : "") ||
    selectedApp ||
    (allApps && allApps[0]) ||
    "Swiggy";

  const cachedDetail = api.peekAppDetail(activeApp, excludeLowQuality, filters);
  const [rawDetail, setRawDetail] = useState(cachedDetail);
  const [insightsData, setInsightsData] = useState(null);
  const [rawReviews, setRawReviews] = useState(() => peekAnalyzedReviews(excludeLowQuality));
  const [loading, setLoading] = useState(!cachedDetail);
  const [error, setError] = useState("");
  const [selectedTopic, setSelectedTopic] = useState(null);
  const [drilldown, setDrilldown] = useState(null);
  const [mobileTab, setMobileTab] = useState("features");

  const hasDetailFilters = Boolean(filters.feature !== "all");

  const fetchDetail = async (appName) => {
    if (!appName) return;
    const warm = api.peekAppDetail(appName, excludeLowQuality, filters);
    if (warm) {
      setRawDetail(warm);
      setLoading(false);
      setSelectedTopic(null);
      api.getInsights(excludeLowQuality, appName, filters).then(setInsightsData).catch(() => {});
      return;
    }
    setLoading(true);
    setError("");
    setSelectedTopic(null);
    try {
      const [res, ins] = await Promise.all([
        api.getAppDetail(appName, excludeLowQuality, filters),
        api.getInsights(excludeLowQuality, appName, filters).catch(() => null),
      ]);
      setRawDetail(res);
      if (ins) setInsightsData(ins);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail(activeApp);
  }, [activeApp, excludeLowQuality, filters.city, filters.orderType, filters.appType, filters.from, filters.to]);

  useEffect(() => {
    if (!hasDetailFilters) return;
    let mounted = true;
    fetchAnalyzedReviews(excludeLowQuality)
      .then((rows) => {
        if (mounted) setRawReviews(rows);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [hasDetailFilters, excludeLowQuality]);

  const detail = useMemo(() => {
    if (!rawDetail) return null;
    if (hasDetailFilters && rawReviews) {
      return buildFilteredAppDetail(rawReviews, activeApp, filters, rawDetail);
    }
    return rawDetail;
  }, [rawDetail, rawReviews, hasDetailFilters, activeApp, filters]);

  if (loading) return <LoadingState message={`Loading ${activeApp} analytics...`} />;
  if (error) return <ErrorBanner error={error} onRetry={() => fetchDetail(activeApp)} />;
  if (!detail) return <EmptyState title="Select an app to inspect" />;
  if (hasDetailFilters && detail.summary.total_reviews === 0) {
    return (
      <div className="space-y-4">
        <EmptyState
          title={`No ${activeApp} reviews match current filters`}
          subtitle="Try widening the date range or selecting All Features."
        />
        <div className="text-center">
          <button
            type="button"
            onClick={clearFilters}
            className="smooth-btn min-h-[44px] rounded-xl bg-[#E00000] px-5 py-2 text-xs font-bold text-[#FFECCB]"
          >
            Reset Filters
          </button>
        </div>
      </div>
    );
  }

  const {
    summary,
    features,
    party_complaints = { total_negative_mentions: 0, dominant_complaint_party: null, parties: [] },
    emotion_breakdown = [],
    monthly_trend,
    spike_alerts = { mean_negative_pct: 0, std_negative_pct: 0, threshold_pct: 0, alerts: [] },
    top_positive_reviews,
    top_negative_reviews,
    complaint_keywords,
    complaint_topics = [],
  } = detail;

  const barData = features.map((f) => ({
    aspect: f.aspect,
    feature: SHORT_FEATURE_LABELS[f.aspect] || f.aspect,
    fullFeature: f.aspect.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    score: typeof f.score_100 === "number" ? f.score_100 : 0,
    insufficient: f.status === "insufficient data" || typeof f.score_100 !== "number",
    mentions: f.mentions,
    dominant_emotion: f.dominant_emotion || "neutral",
  }));

  const partyChartData = (party_complaints.parties || []).map((p) => ({
    party: p.party,
    label: p.party.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    share_pct: p.share_pct,
    negative_mentions: p.negative_mentions,
    lower_bound: p.share_ci?.lower_bound ?? 0,
    upper_bound: p.share_ci?.upper_bound ?? 100,
  }));

  const shortTrend = monthly_trend.map((m) => ({
    ...m,
    shortMonth: m.month.slice(2),
  }));

  return (
    <div className="space-y-5 md:space-y-6">
      {/* App selector bar */}
      <section className="relative overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-card">
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-[#68d332] via-[#FFA97B] to-[#E00000]"
        />
        <div className="flex flex-col justify-between gap-4 p-5 md:p-6 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <AppMonogram name={summary.app_name} size="lg" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold tracking-tight text-stone-900">
                  {summary.app_name}
                </h1>
                <ReviewCountPill count={summary.total_reviews} />
                <LowSampleBadge totalReviews={summary.total_reviews} />
              </div>
              <p className="mt-1 text-xs text-stone-500">
                Feature scores, emotions, monthly trend &amp; top reviews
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
                    ? "bg-[#153B24] text-[#FFECCB] shadow-sm"
                    : "border border-stone-200 bg-stone-50 text-stone-800 hover:bg-[#F2FDE9] hover:border-[#79d147]/70"
                }`}
              >
                <AppMonogram name={appName} size="xs" />
                <span>{appName}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <PlainSummaryCard text={buildAppDetailSummary(detail)} />

      {/* Step 5: Food Delivery Insights (Strength/Weakness, Spikes, Observational Timing) */}
      {insightsData?.per_app?.[0] && (
        <section className="rounded-2xl border border-[#FFA97B]/60 bg-gradient-to-br from-[#FFF8ED] to-white p-5 shadow-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-stone-900">
              Food Delivery Insights ({insightsData.per_app[0].app_type_label})
            </h2>
            <span className="rounded-full bg-[#FFECCB] px-2.5 py-0.5 text-[11px] font-bold text-[#8A0000]">
              Based on {insightsData.per_app[0].review_count} reviews
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-emerald-950">
              <strong className="block text-[11px] uppercase tracking-wider text-emerald-800">
                Platform Strength
              </strong>
              <p className="mt-1">{insightsData.per_app[0].platform_strength?.sentence}</p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-rose-950">
              <strong className="block text-[11px] uppercase tracking-wider text-rose-800">
                Platform Weakness
              </strong>
              <p className="mt-1">{insightsData.per_app[0].platform_weakness?.sentence}</p>
            </div>
          </div>
          {insightsData.per_app[0].calendar_effects && (
            <p className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-700">
              <span className="mr-1.5 rounded bg-amber-100 px-1.5 py-0.5 font-bold uppercase text-[10px] text-amber-900">
                {insightsData.per_app[0].calendar_effects.status}
              </span>
              {insightsData.per_app[0].calendar_effects.note}
            </p>
          )}
        </section>
      )}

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
              {summary.sentiment_score?.lower_bound !== undefined && (
                <span className="ml-1.5 text-xs font-normal text-stone-500">
                  [{summary.sentiment_score.lower_bound}, {summary.sentiment_score.upper_bound}]
                </span>
              )}
            </span>
          </div>
          <SentimentBar
            positive={summary.positive_pct}
            neutral={summary.neutral_pct}
            negative={summary.negative_pct}
            onSegmentClick={(sentiment) =>
              setDrilldown({ appName: summary.app_name, sentiment })
            }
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
                Click any bar or chip below to inspect matching reviews.
              </p>
              <div className="h-[250px] md:h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData} margin={{ top: 10, right: 10, left: -12, bottom: 25 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="feature" tick={{ fontSize: 10, fill: tickColor }} interval={0} angle={-20} textAnchor="end" />
                    <YAxis domain={[-100, 100]} tick={{ fontSize: 11, fill: axisMuted }} />
                    <ReferenceLine y={0} stroke={axisMuted} />
                    <Tooltip
                      content={
                        <ChartTooltip
                          valueFormatter={(value, _name, props) => [
                            props.payload.insufficient
                              ? `Insufficient data (${props.payload.mentions} mentions)`
                              : `${value > 0 ? "+" : ""}${value} (${props.payload.mentions} mentions · mostly ${props.payload.dominant_emotion})`,
                            props.payload.fullFeature,
                          ]}
                        />
                      }
                    />
                    <Bar
                      dataKey="score"
                      radius={[6, 6, 0, 0]}
                      className="cursor-pointer"
                      onClick={(barItem) => {
                        const aspect = barItem?.aspect || barItem?.payload?.aspect;
                        if (aspect) setDrilldown({ appName: summary.app_name, aspect });
                      }}
                    >
                      {barData.map((entry, idx) => {
                        const dimmed =
                          filters.feature !== "all" && entry.aspect !== filters.feature;
                        return (
                          <Cell
                            key={idx}
                            fill={entry.score >= 0 ? posColor : negColor}
                            fillOpacity={dimmed ? 0.3 : 1}
                            className="cursor-pointer transition-opacity hover:opacity-80"
                          />
                        );
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-stone-100 pt-3">
                {features.map((f) => (
                  <button
                    type="button"
                    key={f.aspect}
                    onClick={() => setDrilldown({ appName: summary.app_name, aspect: f.aspect })}
                    className="smooth-btn rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] text-stone-700 hover:border-[#FFA97B] hover:bg-[#FFECCB]/70"
                  >
                    <strong className="capitalize">{SHORT_FEATURE_LABELS[f.aspect] || f.aspect}:</strong>{" "}
                    mostly{" "}
                    <span className="font-semibold capitalize text-[#B80000]">
                      {f.dominant_emotion || "neutral"}
                    </span>
                  </button>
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
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                      <XAxis dataKey="shortMonth" tick={{ fontSize: 11, fill: tickColor }} interval="preserveStartEnd" />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: axisMuted }} unit="%" />
                      <Tooltip
                        content={
                          <ChartTooltip
                            valueFormatter={(val, name) => [`${val}%`, name]}
                          />
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: 12, color: tickColor }} />
                      <Line
                        type="monotone"
                        dataKey="positive_pct"
                        name="% Positive"
                        stroke={posColor}
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="negative_pct"
                        name="% Negative"
                        stroke={negColor}
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                      />
                      {spike_alerts.threshold_pct > 0 && (
                        <ReferenceLine
                          y={spike_alerts.threshold_pct}
                          stroke={negColor}
                          strokeDasharray="4 4"
                        />
                      )}
                      {(spike_alerts.alerts || []).map((alert) => (
                        <ReferenceDot
                          key={alert.month}
                          x={alert.month.slice(2)}
                          y={alert.negative_pct}
                          r={6}
                          fill={negColor}
                          stroke={isDark ? "#1c1917" : "#FFECCB"}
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

          {/* Where Complaints Come From (Responsible Party Breakdown) */}
          {partyChartData.length > 0 && (
            <section
              className={`rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card ${
                mobileTab === "topics" ? "block" : "hidden md:block"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-base font-bold text-stone-900">
                    Where Complaints Come From
                  </h2>
                  <p className="text-xs text-stone-500">
                    Share of negative mentions attributed to Platform vs Delivery Partner vs Restaurant ({party_complaints.total_negative_mentions} negative mentions).
                  </p>
                </div>
                {party_complaints.dominant_complaint_party && (
                  <span className="rounded-full bg-[#FFECCB] border border-[#FFA97B] px-3 py-1 text-[11px] font-bold text-[#8A0000] capitalize">
                    Top source: {party_complaints.dominant_complaint_party.replace(/_/g, " ")}
                  </span>
                )}
              </div>
              <div className="h-[210px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={partyChartData} layout="vertical" margin={{ top: 5, right: 20, left: 20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: axisMuted }} />
                    <YAxis type="category" dataKey="label" width={115} tick={{ fontSize: 11, fill: tickColor }} />
                    <Tooltip
                      content={
                        <ChartTooltip
                          valueFormatter={(val, _name, props) => [
                            `${val}% [${props.payload.lower_bound}%–${props.payload.upper_bound}%] (${props.payload.negative_mentions} negative mentions)`,
                            props.payload.label,
                          ]}
                        />
                      }
                    />
                    <Bar dataKey="share_pct" radius={[0, 6, 6, 0]}>
                      {partyChartData.map((entry) => (
                        <Cell key={entry.party} fill={PARTY_COLORS[entry.party] || "#E00000"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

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
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="emotion" tick={{ fontSize: 11, fill: tickColor }} interval={0} />
                    <YAxis unit="%" tick={{ fontSize: 11, fill: axisMuted }} />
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

      <ReviewDrilldownDrawer
        target={drilldown}
        excludeLowQuality={excludeLowQuality}
        onClose={() => setDrilldown(null)}
      />
    </div>
  );
}
