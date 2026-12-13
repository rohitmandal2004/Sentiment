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
      <div className="mx-auto max-w-[1240px] px-4 md:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <span className="inline-flex items-center rounded-full border border-[#FFA97B]/65 bg-white/80 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#E00000]">
            4-Step Pipeline
          </span>
          <h2 className="text-2xl font-extrabold tracking-tight text-stone-900 md:text-3xl lg:text-4xl">
            How SpiceMeter Works
          </h2>
          <p className="text-sm md:text-base text-stone-600">
            From raw reviews to feature-by-feature app scores.
          </p>
        </div>

        {/* Vertical timeline on mobile (<1024px), horizontal 4-step flow on laptop (lg:) */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-4 lg:gap-5">
          {HOW_IT_WORKS_STEPS.map((item, idx) => {
            const Icon = STEP_ICONS[item.iconName] || Sparkles;
            const isLast = idx === HOW_IT_WORKS_STEPS.length - 1;
            return (
              <div key={item.step} className="relative flex flex-col">
                <article className="group smooth-card flex-1 rounded-2xl border border-[#FFA97B]/45 bg-white p-5 shadow-card hover:-translate-y-1 hover:border-[#E00000]/40 hover:shadow-card-hover">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#FFECCB] to-[#FFD8B0] text-[#E00000] border border-[#FFA97B]/60 transition-colors duration-200 group-hover:from-[#E00000] group-hover:to-[#C20000] group-hover:text-[#FFECCB] group-hover:border-[#E00000]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="rounded-full bg-[#FFECCB]/70 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#8A0000]">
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
