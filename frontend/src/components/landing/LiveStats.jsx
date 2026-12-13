import React, { useEffect, useRef, useState } from "react";
import { api } from "../../api/client";
import RevealSection from "./RevealSection";

function CountUpNumber({ target, suffix = "", decimals = 0, active }) {
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (!active) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (prefersReduced) {
      setVal(target);
      return;
    }

    let rafId = null;
    const duration = 1100; // < 1.5s count-up
    const start = performance.now();

    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(target * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setVal(target);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [target, active]);

  return (
    <span className="font-mono text-3xl font-extrabold tabular-nums text-stone-900 md:text-4xl">
      {decimals > 0 ? val.toFixed(decimals) : Math.round(val)}
      {suffix}
    </span>
  );
}

/**
 * Live Numbers section pulling real metrics from the FastAPI backend.
 * If the backend is unreachable, hides the entire section instead of showing fake numbers.
 */
export default function LiveStats() {
  const [stats, setStats] = useState(null);
  const [inView, setInView] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    Promise.all([api.getApps(false), api.getModelEvaluation(false)])
      .then(([appsRes, evalRes]) => {
        if (!mounted || !appsRes?.apps?.length) return;
        const hfAccPct = Number(((evalRes?.huggingface?.accuracy || 0) * 100).toFixed(1));
        setStats({
          totalReviews: appsRes.total_reviews || 0,
          appCount: appsRes.apps.length || 0,
          featuresCount: 5,
          modelAccuracy: hfAccPct,
          isSampleData: Boolean(appsRes.is_sample_data),
          evalSource: evalRes?.evaluation_source || "star_rating_proxy",
        });
      })
      .catch(() => {
        if (mounted) setStats(null);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !stats) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          obs.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [stats]);

  // Hide cleanly if backend is unreachable
  if (!stats) return null;

  const cards = [
    {
      label: "Reviews Analyzed",
      value: stats.totalReviews,
      suffix: "",
      decimals: 0,
      note: stats.isSampleData ? "Built-in sample dataset" : "Uploaded CSV dataset",
      tint: "border-[#FFA97B]/55 bg-white",
    },
    {
      label: "Apps Compared",
      value: stats.appCount,
      suffix: "",
      decimals: 0,
      note: "Food & grocery delivery",
      tint: "border-[#FFA97B]/55 bg-white",
    },
    {
      label: "Features Tracked",
      value: stats.featuresCount,
      suffix: "",
      decimals: 0,
      note: "Delivery, food, app, support, price",
      tint: "border-[#FFA97B]/55 bg-white",
    },
    {
      label: "RoBERTa Accuracy",
      value: stats.modelAccuracy,
      suffix: "%",
      decimals: 1,
      note:
        stats.evalSource === "human_labels"
          ? "On hand-labeled sample"
          : "On sample (star-rating proxy)",
      tint: "border-[#9FED72] bg-[#F2FDE9]",
    },
  ];

  return (
    <RevealSection id="live-stats" className="py-10 md:py-14">
      <div ref={containerRef} className="mx-auto max-w-[1240px] px-4 md:px-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="space-y-2">
            <span className="inline-flex items-center rounded-full border border-[#FFA97B]/65 bg-white/80 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#E00000]">
              Live From FastAPI Backend
            </span>
            <h2 className="text-2xl font-extrabold tracking-tight text-stone-900 md:text-3xl lg:text-4xl">
              Current Dataset Snapshot
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card) => (
            <div
              key={card.label}
              className={`smooth-card rounded-2xl border p-6 shadow-card hover:-translate-y-0.5 hover:shadow-card-hover ${card.tint}`}
            >
              <div className="text-xs font-bold uppercase tracking-wider text-stone-500">
                {card.label}
              </div>
              <div className="mt-2">
                <CountUpNumber
                  target={card.value}
                  suffix={card.suffix}
                  decimals={card.decimals}
                  active={inView}
                />
              </div>
              <p className="mt-1.5 text-xs text-stone-600">{card.note}</p>
            </div>
          ))}
        </div>
      </div>
    </RevealSection>
  );
}
