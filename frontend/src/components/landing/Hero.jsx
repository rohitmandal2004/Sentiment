import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowRight, Trophy } from "lucide-react";
import { api } from "../../api/client";
import { HERO_CONTENT } from "../../data/landingContent";
import { AppMonogram, SentimentBar } from "../CommonUI";

export default function Hero() {
  const [previewApps, setPreviewApps] = useState(HERO_CONTENT.sampleFallbackApps);
  const [isLive, setIsLive] = useState(false);
  const [isSampleDataset, setIsSampleDataset] = useState(true);

  useEffect(() => {
    let mounted = true;
    api
      .getRanking(false)
      .then((res) => {
        if (!mounted || !res?.rankings?.length) return;
        setPreviewApps(res.rankings.slice(0, 3));
        setIsLive(true);
        setIsSampleDataset(Boolean(res.is_sample_data));
      })
      .catch(() => {
        // Keep clearly labeled fallback sample preview if backend is offline
      });
    return () => {
      mounted = false;
    };
  }, []);

  const topApp = previewApps[0];

  return (
    <section id="top" className="py-10 md:py-16 lg:py-20">
      <div className="mx-auto max-w-[1200px] px-4 md:px-6">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Column: Promise, Subheading, CTAs */}
          <div className="space-y-6 lg:col-span-6">
            <span className="font-hand inline-flex items-center gap-2 rounded-full border border-[#FFA97B] bg-white/85 px-3.5 py-1 text-sm font-bold text-[#B80000] shadow-sm">
              <span className="h-2 w-2 rounded-full bg-[#9FED72] ring-2 ring-[#3ca80e]/30" />
              {HERO_CONTENT.badge}
            </span>

            <h1 className="text-3xl font-extrabold tracking-tight text-stone-900 sm:text-4xl lg:text-5xl xl:text-[54px] lg:leading-[1.1]">
              {HERO_CONTENT.headline}
            </h1>

            <p className="max-w-xl text-base md:text-lg leading-relaxed text-stone-700">
              {HERO_CONTENT.subheading}
            </p>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                to="/app"
                className="smooth-btn inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#E00000] px-6 py-3 text-base font-semibold text-[#FFECCB] shadow-card hover:bg-[#B80000]"
              >
                {HERO_CONTENT.primaryCta}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#how-it-works"
                className="smooth-btn inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#FFA97B] bg-white/85 px-6 py-3 text-base font-semibold text-stone-900 hover:bg-white"
              >
                {HERO_CONTENT.secondaryCta}
                <ArrowDown className="h-4 w-4 text-[#E00000]" />
              </a>
            </div>
          </div>

          {/* Right Column: Live/Sample Mini Dashboard Preview */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl border border-[#FFA97B]/70 bg-white/95 p-5 md:p-6 shadow-card-hover space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3.5">
                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-[#9FED72]/45 p-1.5 text-stone-900">
                    <Trophy className="h-4 w-4" />
                  </div>
                  <span className="font-serif text-base font-bold text-stone-900">
                    Live Sentiment Preview
                  </span>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                    isLive && !isSampleDataset
                      ? "bg-[#9FED72]/45 text-emerald-950"
                      : "bg-[#FFA97B]/40 text-stone-900"
                  }`}
                >
                  {isLive && !isSampleDataset ? "LIVE DATA" : "SAMPLE DATA"}
                </span>
              </div>

              {topApp && (
                <div className="rounded-2xl border border-[#FFA97B]/40 bg-[#FFECCB]/35 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <AppMonogram name={topApp.app_name} size="sm" />
                      <div>
                        <div className="text-sm font-bold text-stone-900">
                          #1 {topApp.app_name}
                        </div>
                        <div className="text-xs text-stone-600 tabular-nums">
                          {topApp.total_reviews} reviews analyzed
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] font-bold uppercase text-stone-500">Score</div>
                      <div className="font-mono text-lg font-extrabold tabular-nums text-[#2c8206]">
                        +{topApp.final_score}
                      </div>
                    </div>
                  </div>
                  <SentimentBar
                    positive={topApp.positive_pct}
                    neutral={topApp.neutral_pct}
                    negative={topApp.negative_pct}
                  />
                </div>
              )}

              {/* Top 3 mini leaderboard */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  Top Ranked Apps
                </div>
                {previewApps.map((app, idx) => (
                  <div
                    key={app.app_name}
                    className="flex items-center justify-between rounded-xl border border-stone-100 bg-stone-50/70 px-3.5 py-2.5 text-sm tabular-nums"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs font-extrabold ${
                          idx === 0
                            ? "bg-[#9FED72] text-stone-900"
                            : idx === 1
                            ? "bg-[#FFA97B] text-stone-900"
                            : "bg-[#FFECCB] text-stone-900"
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <AppMonogram name={app.app_name} size="xs" />
                      <span className="font-bold text-stone-900">{app.app_name}</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-stone-500">{app.positive_pct}% pos</span>
                      <span className="font-mono font-bold text-stone-900">
                        +{app.final_score}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
