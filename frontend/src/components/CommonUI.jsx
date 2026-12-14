import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  Database,
  Info,
  MinusCircle,
  RefreshCw,
  Sparkles,
  XCircle,
} from "lucide-react";

/**
 * React ErrorBoundary so any unexpected runtime error shows a clear message
 * and reload button instead of a blank white screen.
 */
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: error?.message || String(error) };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FFECCB] p-6">
      <div className="max-w-lg w-full rounded-2xl border border-[#E00000]/25 bg-white p-6 shadow-card space-y-3">
            <h1 className="text-lg font-bold text-[#B80000]">Something went wrong rendering SpiceMeter</h1>
            <p className="text-xs font-mono text-[#8A0000] bg-[#FFECCB]/60 p-3 rounded-xl">
              {this.state.errorMessage}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="rounded-xl bg-[#E00000] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#B80000] active:scale-[0.98]"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const APP_LOGO_PATHS = {
  swiggy: "/logos/swiggy.png?v=2",
  zomato: "/logos/zomato.png?v=2",
  blinkit: "/logos/blinkit.png?v=2",
  zepto: "/logos/zepto.png?v=2",
  bigbasket: "/logos/bigbasket.png?v=2",
  "big basket": "/logos/bigbasket.png?v=2",
  eatsure: "/logos/eatsure.png?v=2",
  eatclub: "/logos/eatclub.png?v=2",
  "domino's": "/logos/dominos.png?v=2",
  dominos: "/logos/dominos.png?v=2",
  magicpin: "/logos/magicpin.png?v=2",
  jiomart: "/logos/jiomart.png?v=2",
};

const APP_BRAND_STYLES = {
  swiggy: "bg-[#FFA97B]/45 text-stone-900 border-[#FFA97B]",
  zomato: "bg-[#E00000]/12 text-[#B80000] border-[#E00000]/30",
  blinkit: "bg-[#FFECCB] text-stone-900 border-[#FFA97B]",
  zepto: "bg-[#E00000] text-[#FFECCB] border-[#B80000]",
  bigbasket: "bg-[#9FED72]/55 text-stone-900 border-[#79d147]",
  eatsure: "bg-indigo-100 text-indigo-950 border-indigo-300",
  eatclub: "bg-stone-900 text-white border-stone-700",
  "domino's": "bg-sky-100 text-sky-950 border-sky-300",
  dominos: "bg-sky-100 text-sky-950 border-sky-300",
  magicpin: "bg-fuchsia-100 text-fuchsia-950 border-fuchsia-300",
  jiomart: "bg-rose-100 text-rose-950 border-rose-300",
};

export function AppMonogram({ name, size = "md" }) {
  const [imgFailed, setImgFailed] = React.useState(false);
  const key = (name || "").trim().toLowerCase();
  const matchedKey = Object.keys(APP_LOGO_PATHS).find(
    (brand) => key === brand || key.includes(brand)
  );
  const logoSrc = matchedKey ? APP_LOGO_PATHS[matchedKey] : null;

  React.useEffect(() => {
    setImgFailed(false);
  }, [logoSrc]);

  const sizeClasses = {
    xs: "h-6 w-6 rounded-lg text-[11px]",
    sm: "h-9 w-9 rounded-xl text-xs",
    md: "h-11 w-11 rounded-xl text-base",
    lg: "h-14 w-14 rounded-2xl text-lg",
  }[size] || "h-11 w-11 rounded-xl text-base";

  if (logoSrc && !imgFailed) {
    return (
      <img
        src={logoSrc}
        alt={`${name} logo`}
        onError={() => setImgFailed(true)}
        className={`shrink-0 object-cover bg-white ring-1 ring-black/10 shadow-[0_4px_12px_-2px_rgba(28,25,23,0.18),0_1px_2px_rgba(0,0,0,0.08)] ${sizeClasses}`}
      />
    );
  }

  const palette = APP_BRAND_STYLES[key] || "bg-[#FFECCB] text-[#B80000] border-[#E00000]/30";
  const initial = (name || "?").charAt(0).toUpperCase();
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border font-extrabold shadow-sm ${palette} ${sizeClasses}`}
    >
      {initial}
    </span>
  );
}

/**
 * Stacked horizontal sentiment bar showing % positive / neutral / negative
 * using consistent green = positive, gray = neutral, red = negative + icons.
 */
export function SentimentBar({ positive, neutral, negative, onSegmentClick }) {
  const segments = [
    {
      key: "positive",
      label: `Pos ${positive}%`,
      pct: positive,
      barCls: "bg-[#9FED72]",
      pillCls: "text-emerald-900 hover:bg-[#9FED72]/35",
      Icon: CheckCircle2,
      iconCls: "text-[#3ca80e]",
    },
    {
      key: "neutral",
      label: `Neu ${neutral}%`,
      pct: neutral,
      barCls: "bg-[#FFA97B]",
      pillCls: "text-amber-900 hover:bg-[#FFA97B]/35",
      Icon: MinusCircle,
      iconCls: "text-[#d97706]",
    },
    {
      key: "negative",
      label: `Neg ${negative}%`,
      pct: negative,
      barCls: "bg-[#E00000]",
      pillCls: "text-[#B80000] hover:bg-[#E00000]/10",
      Icon: XCircle,
      iconCls: "text-[#E00000]",
    },
  ];

  return (
    <div className="space-y-2">
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#FFECCB] ring-1 ring-[#FFA97B]/35">
        {segments.map((seg) =>
          onSegmentClick ? (
            <button
              key={seg.key}
              type="button"
              onClick={() => onSegmentClick(seg.key)}
              aria-label={`Inspect ${seg.key} reviews (${seg.pct}%)`}
              title={`Click to inspect ${seg.key} reviews (${seg.pct}%)`}
              className={`${seg.barCls} h-full cursor-pointer transition-[width,filter] duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] hover:brightness-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900`}
              style={{ width: `${seg.pct}%` }}
            />
          ) : (
            <div
              key={seg.key}
              className={`${seg.barCls} transition-[width,filter] duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] hover:brightness-95`}
              style={{ width: `${seg.pct}%` }}
              title={`${seg.key}: ${seg.pct}%`}
            />
          )
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] sm:text-xs tabular-nums text-stone-700">
        {segments.map((seg) => {
          const Icon = seg.Icon;
          return onSegmentClick ? (
            <button
              key={seg.key}
              type="button"
              onClick={() => onSegmentClick(seg.key)}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1 py-0.5 font-semibold transition-colors ${seg.pillCls}`}
              title={`Inspect ${seg.key} reviews`}
            >
              <Icon className={`h-3.5 w-3.5 shrink-0 ${seg.iconCls}`} />
              <span>{seg.label}</span>
            </button>
          ) : (
            <span
              key={seg.key}
              className={`inline-flex items-center gap-1 whitespace-nowrap font-semibold ${seg.pillCls.split(" ")[0]}`}
            >
              <Icon className={`h-3.5 w-3.5 shrink-0 ${seg.iconCls}`} />
              <span>{seg.label}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Warning badge shown whenever an app has fewer than 50 reviews.
 */
export function LowSampleBadge({ totalReviews }) {
  if (totalReviews >= 50) return null;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md border border-[#FFA97B] bg-[#FFA97B]/35 px-2 py-0.5 text-[11px] font-semibold text-stone-900"
      title="Apps with fewer than 50 reviews receive a confidence penalty in the ranking formula."
    >
      <AlertTriangle className="h-3 w-3 text-[#B80000]" />
      &lt;50 reviews
    </span>
  );
}

/**
 * Always displays the review count next to any score, as required.
 */
export function ReviewCountPill({ count }) {
  return (
    <span className="inline-flex items-center rounded-md border border-[#FFA97B]/60 bg-[#FFECCB]/70 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-stone-800">
      {count} reviews
    </span>
  );
}

/**
 * Banner shown across the app when using auto-generated SAMPLE DATA.
 */
export function SampleDataBanner({ isSample, totalReviews = 0, appCount = 0 }) {
  if (!isSample) return null;
  const countText =
    totalReviews > 0 && appCount > 0
      ? `Showing ${totalReviews.toLocaleString()} built-in sample reviews (${appCount} apps).`
      : "Showing built-in sample reviews.";
  return (
    <div className="border-b border-[#FFA97B]/40 bg-[#FFF5E3] px-4 py-1.5 text-xs text-stone-700">
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 text-center">
        <Database className="h-3.5 w-3.5 text-[#E00000] shrink-0" />
        <span>
          <strong className="rounded-md bg-[#E00000] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FFECCB] shadow-sm">
            SAMPLE DATA
          </strong>{" "}
          {countText} Upload a CSV anytime.
        </span>
      </div>
    </div>
  );
}

/**
 * Plain-English 1-2 sentence summary card driven strictly by live API numbers.
 */
export function PlainSummaryCard({ text, label = "Quick Takeaway" }) {
  if (!text) return null;
  return (
    <section
      aria-label={label}
      className="flex items-start gap-3.5 rounded-2xl border border-[#79d147]/65 bg-gradient-to-r from-[#F2FDE9] via-white to-[#FFF7EA] px-4 py-3.5 md:px-5 shadow-card"
    >
      <div className="mt-0.5 rounded-xl bg-[#9FED72]/60 p-2 text-[#153B24] border border-[#79d147]/50 shrink-0">
        <Sparkles className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#226B06]">
          {label}
        </span>
        <p className="mt-0.5 text-sm md:text-base font-medium leading-relaxed text-stone-900">
          {text}
        </p>
      </div>
    </section>
  );
}

/**
 * Visible disclaimer reminding users that star ratings are approximate.
 */
export function StarRatingNote() {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-stone-200/90 bg-white px-3.5 py-2 text-xs text-stone-700 shadow-sm">
      <Info className="h-3.5 w-3.5 shrink-0 text-[#E5732D]" />
      <span>
        <strong>Note:</strong> Star ratings (1–5) are approximate labels — text sentiment can differ.
      </span>
    </div>
  );
}

/**
 * Skeleton loading layout matching the card grid.
 */
export function LoadingState({ message = "Loading sentiment analytics..." }) {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="rounded-2xl border border-stone-200/80 bg-white p-6 shadow-card">
        <div className="h-6 w-64 rounded-lg bg-[#FFECCB]" />
        <div className="mt-2 h-4 w-96 max-w-full rounded-md bg-stone-100" />
        <p className="mt-3 text-xs font-medium text-[#E00000]">{message}</p>
      </div>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-52 rounded-2xl border border-stone-200/80 bg-white p-5 shadow-card space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-stone-200" />
              <div className="space-y-2">
                <div className="h-4 w-24 rounded bg-stone-200" />
                <div className="h-3 w-16 rounded bg-stone-100" />
              </div>
            </div>
            <div className="h-16 rounded-xl bg-stone-100" />
            <div className="h-8 rounded-lg bg-stone-100" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ErrorBanner({ error, onRetry }) {
  return (
    <div className="rounded-2xl border border-rose-200 bg-rose-50/90 p-5 text-rose-950 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <h3 className="text-sm font-bold">Could not load data from the backend API</h3>
            <p className="mt-1 text-xs text-rose-800">{error}</p>
            <p className="mt-1 text-xs text-rose-700">
              Ensure FastAPI is running on port 8000 (
              <code className="font-mono">uvicorn backend.main:app --reload</code>).
            </p>
          </div>
        </div>
        {onRetry && (
          <button
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 active:scale-[0.98]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ title = "No data available", subtitle = "" }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#FFA97B]/60 bg-white px-6 py-12 text-center shadow-sm">
      <p className="text-sm font-semibold text-stone-800">{title}</p>
      {subtitle && <p className="mt-1 text-xs text-stone-500">{subtitle}</p>}
    </div>
  );
}

export function SentimentPill({ label }) {
  const config = {
    positive: {
      cls: "bg-[#9FED72]/45 text-emerald-950 border-[#7ad446]",
      Icon: CheckCircle2,
    },
    neutral: {
      cls: "bg-[#FFA97B]/35 text-stone-900 border-[#FFA97B]",
      Icon: MinusCircle,
    },
    negative: {
      cls: "bg-[#E00000]/12 text-[#B80000] border-[#E00000]/30",
      Icon: XCircle,
    },
  };
  const { cls, Icon } = config[label] || config.neutral;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${cls}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {label}
    </span>
  );
}

/**
 * Custom SpiceMeter Recharts tooltip matching the warm cream/red glass card aesthetic.
 */
export function ChartTooltip({ active, payload, label, valueFormatter }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-xl border border-[#FFA97B]/80 bg-white px-3.5 py-2.5 text-xs shadow-card-hover">
      {label !== undefined && label !== null && (
        <div className="mb-1.5 border-b border-stone-100 pb-1 font-bold text-stone-900">
          {label}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const formatted = valueFormatter
            ? valueFormatter(entry.value, entry.name, entry)
            : [entry.value, entry.name];
          const valText = Array.isArray(formatted) ? formatted[0] : formatted;
          const labelText = Array.isArray(formatted) ? formatted[1] : entry.name;
          return (
            <div key={idx} className="flex items-center justify-between gap-3 tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-stone-600">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color || "#E00000" }}
                />
                <span>{labelText}</span>
              </span>
              <span className="font-mono font-bold text-stone-900">{valText}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Floating scroll-to-top button for long analytics and landing views.
 */
export function BackToTopButton({ withBottomNav = false }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 380);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label="Scroll back to top"
      className={`smooth-btn fixed right-4 md:right-6 z-30 inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#FFA97B] bg-white text-[#E00000] shadow-card-hover hover:bg-[#E00000] hover:text-[#FFECCB] ${
        withBottomNav ? "bottom-24 md:bottom-6" : "bottom-6"
      } ${
        visible
          ? "translate-y-0 opacity-100 pointer-events-auto"
          : "translate-y-3 opacity-0 pointer-events-none"
      }`}
    >
      <ArrowUp className="h-4 w-4" />
    </button>
  );
}
