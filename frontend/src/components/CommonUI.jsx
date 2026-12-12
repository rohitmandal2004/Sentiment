import React from "react";
import { AlertTriangle, Database, Info, Loader2, RefreshCw } from "lucide-react";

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
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="max-w-lg w-full rounded-2xl border border-rose-200 bg-white p-6 shadow-sm space-y-3">
            <h1 className="text-lg font-bold text-rose-800">Something went wrong rendering AppSense</h1>
            <p className="text-xs font-mono text-rose-700 bg-rose-50 p-3 rounded-lg">
              {this.state.errorMessage}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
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

/**
 * Stacked horizontal sentiment bar showing % positive / neutral / negative.
 */
export function SentimentBar({ positive, neutral, negative }) {
  return (
    <div className="space-y-1.5">
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className="bg-emerald-500 transition-all"
          style={{ width: `${positive}%` }}
          title={`Positive: ${positive}%`}
        />
        <div
          className="bg-amber-400 transition-all"
          style={{ width: `${neutral}%` }}
          title={`Neutral: ${neutral}%`}
        />
        <div
          className="bg-rose-500 transition-all"
          style={{ width: `${negative}%` }}
          title={`Negative: ${negative}%`}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Pos {positive}%
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-amber-400" />
          Neu {neutral}%
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-rose-500" />
          Neg {negative}%
        </span>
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
      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800"
      title="Apps with fewer than 50 reviews receive a confidence penalty in the ranking formula."
    >
      <AlertTriangle className="h-3.5 w-3.5" />
      &lt;50 reviews (low sample)
    </span>
  );
}

/**
 * Always displays the review count next to any score, as required.
 */
export function ReviewCountPill({ count }) {
  return (
    <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
      {count} reviews
    </span>
  );
}

/**
 * Banner shown across the app when using auto-generated SAMPLE DATA.
 */
export function SampleDataBanner({ isSample }) {
  if (!isSample) return null;
  return (
    <div className="border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-xs text-amber-900">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          <Database className="h-4 w-4 text-amber-600 shrink-0" />
          <span>
            <strong className="rounded bg-amber-200/80 px-1.5 py-0.5 text-[11px] uppercase tracking-wide">
              SAMPLE DATA
            </strong>{" "}
            Showing the built-in 750-review sample dataset (5 apps &times; 150 reviews). Drop your own CSV at{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5">data/reviews.csv</code> to analyze real public reviews.
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Visible disclaimer reminding users that star ratings are approximate.
 */
export function StarRatingNote() {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
      <p>
        <strong>Approximate Labels Note:</strong> Star ratings (1–5) are only approximate labels of
        customer sentiment. Reviewers often give 3 stars with positive comments or 4 stars while
        complaining about delivery fees.
      </p>
    </div>
  );
}

export function LoadingState({ message = "Loading sentiment analytics..." }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-16 text-slate-600">
      <Loader2 className="mb-3 h-7 w-7 animate-spin text-indigo-600" />
      <p className="text-sm font-medium">{message}</p>
    </div>
  );
}

export function ErrorBanner({ error, onRetry }) {
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-rose-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <h3 className="text-sm font-semibold">Could not load data from the backend API</h3>
            <p className="mt-1 text-xs text-rose-700">{error}</p>
            <p className="mt-1 text-xs text-rose-600">
              Make sure FastAPI is running on port 8000 (<code>uvicorn backend.main:app --reload</code>).
            </p>
          </div>
        </div>
        {onRetry && (
          <button
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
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
    <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
    </div>
  );
}

export function SentimentPill({ label }) {
  const styles = {
    positive: "bg-emerald-100 text-emerald-800 border-emerald-200",
    neutral: "bg-amber-100 text-amber-800 border-amber-200",
    negative: "bg-rose-100 text-rose-800 border-rose-200",
  };
  const cls = styles[label] || "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${cls}`}>
      {label}
    </span>
  );
}
