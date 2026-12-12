import React from "react";
import { ArrowDown, ArrowRight, BrainCircuit, Database, Sparkles, Trophy } from "lucide-react";
import { HOW_IT_WORKS_STEPS } from "../../data/landingContent";
import RevealSection from "./RevealSection";

const STEP_ICONS = {
  Database,
  Sparkles,
  BrainCircuit,
  Trophy,
};

export default function HowItWorks() {
  return (
    <RevealSection id="how-it-works" className="py-12 md:py-16">
      <div className="mx-auto max-w-[1200px] px-4 md:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <span className="text-xs font-bold uppercase tracking-widest text-[#E00000]">
            Simple 4-Step Pipeline
          </span>
          <h2 className="text-2xl font-extrabold tracking-tight text-stone-900 md:text-3xl">
            How SpiceMeter Works
          </h2>
          <p className="text-base text-stone-700">
            From messy customer text to clear, feature-by-feature app comparisons.
          </p>
        </div>

        {/* Vertical timeline on mobile (<1024px), horizontal 4-step flow on laptop (lg:) */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-4 lg:gap-5">
          {HOW_IT_WORKS_STEPS.map((item, idx) => {
            const Icon = STEP_ICONS[item.iconName] || Sparkles;
            const isLast = idx === HOW_IT_WORKS_STEPS.length - 1;
            return (
              <div key={item.step} className="relative flex flex-col">
                <article className="smooth-card flex-1 rounded-2xl border border-[#FFA97B]/50 bg-white/95 p-5 shadow-card hover:-translate-y-0.5 hover:shadow-card-hover">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFECCB] text-[#E00000] border border-[#FFA97B]/60">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-xs font-extrabold text-stone-400">
                      STEP {item.step}
                    </span>
                  </div>
                  <h3 className="mt-4 text-lg font-bold text-stone-900">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                    {item.description}
                  </p>
                </article>

                {!isLast && (
                  <>
                    <div className="flex justify-center py-1 text-[#E00000] lg:hidden" aria-hidden="true">
                      <ArrowDown className="h-4 w-4" />
                    </div>
                    <div
                      className="hidden lg:flex absolute -right-4 top-1/2 -translate-y-1/2 z-10 h-7 w-7 items-center justify-center rounded-full bg-[#FFECCB] border border-[#FFA97B] text-[#E00000] shadow-sm"
                      aria-hidden="true"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </RevealSection>
  );
}
