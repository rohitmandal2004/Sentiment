import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Loader2, MinusCircle, X, XCircle } from "lucide-react";
import {
  clauseMatchesAspect,
  fetchAnalyzedReviews,
  filterDrilldownReviews,
  getClauseSentiment,
  highlightAspectTokens,
  splitIntoClauses,
} from "../utils/reviewDrilldown";
import { AppMonogram, ErrorBanner, SentimentPill } from "./CommonUI";
import { useDashboardFilters } from "../utils/filters";

const PAGE_SIZE = 12;

const SENTIMENT_BOX_STYLES = {
  positive: {
    wrap: "border-emerald-300 bg-emerald-50/90 text-emerald-950",
    badge: "bg-[#9FED72]/60 text-emerald-950",
    label: "Positive",
    Icon: CheckCircle2,
    iconColor: "text-emerald-700",
  },
  neutral: {
    wrap: "border-stone-300 bg-stone-100/90 text-stone-900",
    badge: "bg-stone-200 text-stone-800",
    label: "Neutral",
    Icon: MinusCircle,
    iconColor: "text-stone-600",
  },
  negative: {
    wrap: "border-rose-300 bg-rose-50/90 text-rose-950",
    badge: "bg-[#E00000]/15 text-[#8A0000]",
    label: "Negative",
    Icon: XCircle,
    iconColor: "text-[#E00000]",
  },
};

function HighlightedText({ text, aspect }) {
  const tokens = useMemo(() => highlightAspectTokens(text, aspect), [text, aspect]);
  return (
    <>
      {tokens.map((tok, i) =>
        tok.matched ? (
          <mark
            key={i}
            className="rounded bg-[#FFECCB] px-1 py-0.5 font-bold text-[#8A0000] ring-1 ring-[#FFA97B]"
          >
            {tok.text}
          </mark>
        ) : (
          <React.Fragment key={i}>{tok.text}</React.Fragment>
        )
      )}
    </>
  );
}

/**
 * Responsive chart drill-down panel:
 *  - Mobile (<768px): Bottom sheet (85vh max)
 *  - Tablet & Desktop (>=768px): Right side drawer
 */
export default function ReviewDrilldownDrawer({
  target,
  excludeLowQuality = false,
  onClose,
}) {
  const { filters } = useDashboardFilters();
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const open = Boolean(target);

  useEffect(() => {
    if (!open) return;
    setVisibleCount(PAGE_SIZE);
    let mounted = true;
    setLoading(true);
    setError("");
    fetchAnalyzedReviews(excludeLowQuality)
      .then((all) => {
        if (!mounted) return;
        setReviews(all);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err.message);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [open, excludeLowQuality, target?.appName, target?.sentiment, target?.aspect]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const matchedReviews = useMemo(() => {
    if (!target) return [];
    return filterDrilldownReviews(reviews, {
      ...target,
      from: target.from ?? filters.from,
      to: target.to ?? filters.to,
    });
  }, [reviews, target, filters.from, filters.to]);

  if (!open) return null;

  const visibleReviews = matchedReviews.slice(0, visibleCount);
  const remaining = Math.max(0, matchedReviews.length - visibleReviews.length);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end md:items-stretch"
      role="dialog"
      aria-modal="true"
      aria-label="Review Drill-Down Panel"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-stone-900/40 transition-opacity"
        onClick={onClose}
      />

      {/* Bottom Sheet (mobile) / Side Panel (md+) */}
      <div className="relative z-10 flex w-full max-h-[85vh] flex-col rounded-t-3xl border border-[#FFA97B]/60 bg-[#FFFDF9] shadow-2xl md:h-full md:max-h-full md:max-w-xl md:rounded-t-none md:rounded-l-3xl">
        {/* Mobile grab bar */}
        <div className="mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-stone-300 md:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-200/90 px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            {target.appName && <AppMonogram name={target.appName} size="sm" />}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-extrabold text-stone-900 truncate">
                  {target.appName || "All Apps"}
                </h2>
                {target.aspect && (
                  <span className="rounded-lg bg-[#FFECCB] px-2.5 py-0.5 text-xs font-bold capitalize text-[#8A0000]">
                    {target.aspect}
                  </span>
                )}
                {target.sentiment && <SentimentPill label={target.sentiment} />}
              </div>
              <p className="mt-0.5 text-xs text-stone-600 tabular-nums">
                {loading
                  ? "Loading matching reviews..."
                  : `${matchedReviews.length} matching reviews`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close drill-down panel"
            className="smooth-btn inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-600 hover:bg-stone-100 hover:text-stone-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-12 text-sm font-medium text-stone-600">
              <Loader2 className="h-4 w-4 animate-spin text-[#E00000]" />
              Loading customer reviews...
            </div>
          )}

          {!loading && error && (
            <ErrorBanner error={error} />
          )}

          {!loading && !error && matchedReviews.length === 0 && (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
              <p className="text-sm font-semibold text-stone-800">
                No matching reviews found
              </p>
              <p className="mt-1 text-xs text-stone-500">
                Try another feature or sentiment filter.
              </p>
            </div>
          )}

          {!loading &&
            !error &&
            visibleReviews.map((rev) => {
              const clauses = splitIntoClauses(rev.original_text);
              return (
                <article
                  key={rev.id}
                  className="rounded-2xl border border-stone-200/90 bg-white p-4 shadow-sm space-y-2.5"
                >
                  <div className="space-y-1.5 text-sm leading-relaxed text-stone-800">
                    {clauses.map((clause, idx) => {
                      const isFeatureMatch = target.aspect
                        ? clauseMatchesAspect(clause, target.aspect)
                        : false;
                      const shouldTint =
                        isFeatureMatch || (!target.aspect && Boolean(target.sentiment));

                      if (!shouldTint) {
                        return (
                          <span key={idx} className="mr-1.5 text-stone-600">
                            {clause}
                          </span>
                        );
                      }

                      const clauseSent = isFeatureMatch
                        ? getClauseSentiment(clause, rev.hf_label)
                        : target.sentiment || rev.hf_label;
                      const style = SENTIMENT_BOX_STYLES[clauseSent] || SENTIMENT_BOX_STYLES.neutral;
                      const SentIcon = style.Icon;

                      return (
                        <div
                          key={idx}
                          className={`rounded-xl border px-3 py-2 text-sm ${style.wrap}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="leading-relaxed">
                              <HighlightedText text={clause} aspect={target.aspect} />
                            </span>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${style.badge}`}
                            >
                              <SentIcon className={`h-3 w-3 ${style.iconColor}`} />
                              {style.label}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2 text-[11px] text-stone-500 tabular-nums">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span>{rev.date}</span>
                      <span>{rev.rating}★ (approx.)</span>
                      <span className="capitalize">Emotion: {rev.emotion_label}</span>
                    </div>
                    <SentimentPill label={rev.hf_label} />
                  </div>
                </article>
              );
            })}

          {!loading && !error && remaining > 0 && (
            <div className="pt-2 pb-4 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="smooth-btn inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#FFA97B] bg-[#FFECCB]/80 px-5 py-2 text-xs font-bold text-[#8A0000] hover:bg-[#FFA97B]/45"
              >
                Load more ({remaining} remaining)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
