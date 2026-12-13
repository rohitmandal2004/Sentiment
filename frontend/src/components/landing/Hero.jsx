import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowRight, RefreshCw, Trophy } from "lucide-react";
import { api } from "../../api/client";
import { HERO_CONTENT } from "../../data/landingContent";
import { AppMonogram, SentimentBar } from "../CommonUI";

function useCountProgress(active, duration = 300) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!active) {
      setProgress(0);
      return undefined;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (prefersReduced) {
      setProgress(1);
      return undefined;
    }

    let rafId = null;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setProgress(eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setProgress(1);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [active, duration]);

  return progress;
}

function formatSigned(val, progress) {
  const num = Number(val || 0) * progress;
  const fixed = Math.abs(num).toFixed(2);
  if (num > 0.005) return `+${fixed}`;
  if (num < -0.005) return `-${fixed}`;
  return Number(val || 0) >= 0 ? `+${fixed}` : `-${fixed}`;
}

export default function Hero() {
  const cachedRanking = api.peekRanking(false);
  const [rankings, setRankings] = useState(cachedRanking?.rankings || []);
  const [loading, setLoading] = useState(!cachedRanking?.rankings?.length);
  const [error, setError] = useState("");
  const [isSampleDataset, setIsSampleDataset] = useState(
    cachedRanking ? Boolean(cachedRanking.is_sample_data) : true
  );

  const loadLivePreview = () => {
    setLoading(true);
    setError("");
    return api
      .getRanking(false)
      .then((res) => {
        const list = res?.rankings || [];
        setRankings(list);
        setIsSampleDataset(Boolean(res?.is_sample_data));
      })
      .catch((err) => {
        setError(err?.message || "Could not load live metrics");
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    let mounted = true;
    api
      .getRanking(false)
      .then((res) => {
        if (!mounted) return;
        const list = res?.rankings || [];
        setRankings(list);
        setIsSampleDataset(Boolean(res?.is_sample_data));
        setError("");
      })
      .catch((err) => {
        if (mounted && !cachedRanking?.rankings?.length) {
          setError(err?.message || "Could not load live metrics");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const previewApps = rankings.slice(0, 3);
  const topApp = previewApps[0] || null;
  const trackedApps =
    rankings.length > 0 ? rankings.map((r) => r.app_name) : HERO_CONTENT.trackedApps;
  const progress = useCountProgress(!loading && previewApps.length > 0);

  return (
    <section id="top" className="relative overflow-hidden py-12 md:py-20 lg:py-24">
      <div className="mx-auto max-w-[1240px] px-4 md:px-6">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14">
          {/* Left Column: Editorial Headline, Subheading, Tracked Apps Carousel, CTAs */}
          <div className="min-w-0 space-y-6 lg:col-span-6">
            <h1 className="text-4xl font-extrabold tracking-tight text-stone-900 sm:text-5xl lg:text-[54px] xl:text-[58px] lg:leading-[1.08]">
              {HERO_CONTENT.headline}
            </h1>

            <p className="max-w-xl text-base md:text-lg leading-relaxed text-stone-700">
              {HERO_CONTENT.subheading}
            </p>

            {/* Tracked Apps Carousel */}
            <div className="pt-1">
              <div className="text-[11px] font-bold uppercase tracking-widest text-stone-500 mb-2.5">
                Comparing Top Indian Delivery Platforms
              </div>
              <div
                className="logo-marquee-wrap relative overflow-hidden py-1 [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]"
                aria-label="Top Indian Delivery Platforms"
              >
                <div className="animate-logo-marquee flex w-max items-center motion-reduce:w-full motion-reduce:flex-wrap motion-reduce:gap-2.5">
                  {[0, 1].map((dupIdx) => (
                    <div
                      key={dupIdx}
                      aria-hidden={dupIdx === 1}
                      className={`flex shrink-0 items-center gap-3 pr-3 ${
                        dupIdx === 1 ? "motion-reduce:hidden" : ""
                      }`}
                    >
                      {trackedApps.map((appName) => (
                        <Link
                          key={`${dupIdx}-${appName}`}
                          to={`/app/apps/${encodeURIComponent(appName)}`}
                          tabIndex={dupIdx === 1 ? -1 : undefined}
                          className="smooth-card inline-flex shrink-0 items-center gap-2.5 rounded-2xl border border-[#FFA97B]/45 bg-white pl-1.5 pr-4 py-1.5 text-xs font-bold text-stone-900 shadow-sm hover:-translate-y-0.5 hover:border-[#E00000]/40 hover:shadow-card"
                        >
                          <AppMonogram name={appName} size="sm" />
                          <span className="whitespace-nowrap">{appName}</span>
                        </Link>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center pt-1">
              <Link
                to="/app"
                className="smooth-btn inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#E00000] to-[#C20000] px-7 py-3 text-base font-semibold text-[#FFECCB] shadow-[0_10px_28px_-6px_rgba(224,0,0,0.45)] hover:-translate-y-0.5 hover:from-[#B80000] hover:to-[#9A0000]"
              >
                {HERO_CONTENT.primaryCta}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#how-it-works"
                className="smooth-btn inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full border border-[#FFA97B]/80 bg-white/90 px-6 py-3 text-base font-semibold text-stone-900 shadow-sm hover:-translate-y-0.5 hover:bg-white"
              >
                {HERO_CONTENT.secondaryCta}
                <ArrowDown className="h-4 w-4 text-[#E00000]" />
              </a>
            </div>
          </div>

          {/* Right Column: Studio Live/Sample Mini Dashboard Preview */}
          <div className="relative lg:col-span-6">
            <div className="rounded-3xl border border-[#FFA97B]/55 bg-white p-4 sm:p-6 md:p-7 shadow-[0_18px_48px_-16px_rgba(224,0,0,0.16),0_6px_20px_rgba(28,25,23,0.05)] space-y-5">
              <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-3.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="rounded-xl bg-[#9FED72]/45 p-2 text-stone-900 border border-[#72c943]/40 shrink-0">
                    <Trophy className="h-4 w-4" />
                  </div>
                  <span className="truncate font-serif text-base sm:text-lg font-bold text-stone-900">
                    Live Sentiment Preview
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider ${
                    !loading && !error && !isSampleDataset
                      ? "bg-[#9FED72]/45 text-emerald-950"
                      : "bg-[#FFA97B]/35 text-stone-900"
                  }`}
                >
                  {loading ? "LOADING..." : !error && !isSampleDataset ? "LIVE DATA" : "SAMPLE DATA"}
                </span>
              </div>

              {loading && previewApps.length === 0 ? (
                <div className="space-y-4 animate-pulse" aria-busy="true">
                  <div className="rounded-2xl border border-[#FFA97B]/35 bg-[#FFF9F0] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-xl bg-stone-200" />
                        <div className="space-y-1.5">
                          <div className="h-4 w-24 rounded bg-stone-200" />
                          <div className="h-3 w-16 rounded bg-stone-100" />
                        </div>
                      </div>
                      <div className="h-6 w-16 rounded bg-stone-200" />
                    </div>
                    <div className="h-3 w-full rounded-full bg-stone-200" />
                  </div>
                  <div className="space-y-2.5">
                    {[1, 2, 3].map((k) => (
                      <div key={k} className="h-14 rounded-xl border border-stone-200/70 bg-stone-50" />
                    ))}
                  </div>
                </div>
              ) : error && previewApps.length === 0 ? (
                <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-4 text-center space-y-2.5">
                  <p className="text-xs font-medium text-rose-900">
                    Unable to fetch live sentiment numbers right now.
                  </p>
                  <button
                    type="button"
                    onClick={loadLivePreview}
                    className="smooth-btn inline-flex items-center gap-1.5 rounded-full bg-[#E00000] px-3.5 py-1.5 text-xs font-semibold text-[#FFECCB] hover:bg-[#B80000]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </button>
                </div>
              ) : (
                <>
                  {topApp && (
                    <div className="rounded-2xl border border-[#FFA97B]/45 bg-gradient-to-br from-[#FFF6E5] via-[#FFECCB]/45 to-white p-4 space-y-3.5 shadow-sm">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <AppMonogram name={topApp.app_name} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate text-sm sm:text-base font-bold text-stone-900">
                              #1 {topApp.app_name}
                            </div>
                            <div className="whitespace-nowrap text-xs text-stone-600 tabular-nums">
                              {Math.round(Number(topApp.total_reviews || 0) * progress)} reviews
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                            Score
                          </div>
                          <div
                            className={`font-mono text-lg sm:text-xl font-extrabold tabular-nums ${
                              Number(topApp.final_score) >= 0 ? "text-[#2c8206]" : "text-[#E00000]"
                            }`}
                          >
                            {formatSigned(topApp.final_score, progress)}
                          </div>
                        </div>
                      </div>
                      <SentimentBar
                        positive={Number((Number(topApp.positive_pct || 0) * progress).toFixed(1))}
                        neutral={Number((Number(topApp.neutral_pct || 0) * progress).toFixed(1))}
                        negative={Number((Number(topApp.negative_pct || 0) * progress).toFixed(1))}
                      />
                    </div>
                  )}

                  {/* Top 3 mini leaderboard */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                      <span>Top Ranked Apps</span>
                      <Link
                        to="/app/ranking"
                        className="inline-flex items-center gap-1 whitespace-nowrap text-[#B80000] hover:underline normal-case tracking-normal font-semibold"
                      >
                        View full leaderboard
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                    {previewApps.map((app, idx) => (
                      <Link
                        key={app.app_name}
                        to={`/app/apps/${encodeURIComponent(app.app_name)}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-stone-200/70 bg-stone-50/80 px-3.5 py-2.5 text-sm tabular-nums transition-colors hover:border-[#FFA97B]/60 hover:bg-[#FFF8EE]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-extrabold ${
                              idx === 0
                                ? "bg-[#9FED72] text-stone-900"
                                : idx === 1
                                ? "bg-[#FFA97B] text-stone-900"
                                : "bg-[#FFECCB] text-stone-900"
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <AppMonogram name={app.app_name} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate font-bold text-stone-900 leading-tight">
                              {app.app_name}
                            </div>
                            <div className="text-[11px] font-medium text-stone-500">
                              {(Number(app.positive_pct || 0) * progress).toFixed(1)}% positive
                            </div>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-lg border px-2.5 py-1 font-mono text-xs font-extrabold ${
                            idx === 0
                              ? "border-[#79d147]/60 bg-[#F2FDE9] text-[#153B24]"
                              : "border-stone-200/80 bg-white text-stone-900"
                          }`}
                        >
                          {formatSigned(app.final_score, progress)}
                        </span>
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
