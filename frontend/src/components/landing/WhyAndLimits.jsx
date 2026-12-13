import React from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { WHY_AND_LIMITS } from "../../data/landingContent";
import RevealSection from "./RevealSection";

export default function WhyAndLimits() {
  return (
    <RevealSection id="why-it-matters" className="py-12 md:py-16">
      <div className="mx-auto max-w-[1240px] px-4 md:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <span className="inline-flex items-center rounded-full border border-[#FFA97B]/65 bg-white/80 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#E00000]">
            {WHY_AND_LIMITS.kicker}
          </span>
          <h2 className="text-2xl font-extrabold tracking-tight text-stone-900 md:text-3xl lg:text-4xl">
            {WHY_AND_LIMITS.title}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* What it helps you do */}
          <article className="rounded-3xl border border-[#9FED72] bg-white p-6 md:p-7 shadow-card space-y-5">
            <div className="flex items-center gap-3 border-b border-stone-100 pb-4">
              <div className="rounded-xl bg-[#9FED72]/45 p-2.5 text-emerald-950 border border-[#72c943]/40">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <h3 className="text-xl font-bold text-stone-900">
                {WHY_AND_LIMITS.helpsTitle}
              </h3>
            </div>
            <ul className="space-y-3.5">
              {WHY_AND_LIMITS.helps.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-base leading-relaxed text-stone-700">
                  <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#3ca80e]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </article>

          {/* What to keep in mind */}
          <article className="rounded-3xl border border-[#FFA97B] bg-white p-6 md:p-7 shadow-card space-y-5">
            <div className="flex items-center gap-3 border-b border-stone-100 pb-4">
              <div className="rounded-xl bg-[#FFA97B]/40 p-2.5 text-[#8A0000] border border-[#FFA97B]/60">
                <AlertTriangle className="h-5 w-5 text-[#E00000]" />
              </div>
              <h3 className="text-xl font-bold text-stone-900">
                {WHY_AND_LIMITS.limitsTitle}
              </h3>
            </div>
            <ul className="space-y-3.5">
              {WHY_AND_LIMITS.limits.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-base leading-relaxed text-stone-700">
                  <AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-[#E00000]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </article>
        </div>
      </div>
    </RevealSection>
  );
}
