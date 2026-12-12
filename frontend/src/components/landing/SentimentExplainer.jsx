import React, { useState } from "react";
import { Split } from "lucide-react";
import { EXPLAINER_CONTENT } from "../../data/landingContent";
import { SentimentPill } from "../CommonUI";
import RevealSection from "./RevealSection";

export default function SentimentExplainer() {
  const [activeId, setActiveId] = useState(EXPLAINER_CONTENT.examples[0].id);
  const current =
    EXPLAINER_CONTENT.examples.find((ex) => ex.id === activeId) ||
    EXPLAINER_CONTENT.examples[0];

  return (
    <RevealSection id="sentiment-explainer" className="py-12 md:py-16">
      <div className="mx-auto max-w-[1200px] px-4 md:px-6">
        <div className="grid grid-cols-1 gap-8 rounded-3xl border border-[#FFA97B]/60 bg-white/95 p-6 md:p-8 shadow-card lg:grid-cols-12 lg:items-center">
          {/* Plain-English Explanation */}
          <div className="space-y-4 lg:col-span-6">
            <span className="text-xs font-bold uppercase tracking-widest text-[#E00000]">
              {EXPLAINER_CONTENT.kicker}
            </span>
            <h2 className="text-2xl font-extrabold tracking-tight text-stone-900 md:text-3xl">
              {EXPLAINER_CONTENT.title}
            </h2>
            {EXPLAINER_CONTENT.paragraphs.map((p, idx) => (
              <p key={idx} className="text-base leading-relaxed text-stone-700">
                {p}
              </p>
            ))}
          </div>

          {/* Interactive Example Box */}
          <div className="rounded-2xl border border-[#FFA97B]/50 bg-[#FFECCB]/40 p-5 space-y-4 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-700">
                <Split className="h-4 w-4 text-[#E00000]" />
                Interactive Example
              </span>
              <div className="flex flex-wrap gap-1.5">
                {EXPLAINER_CONTENT.examples.map((ex) => {
                  const active = ex.id === current.id;
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => setActiveId(ex.id)}
                      className={`smooth-btn min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        active
                          ? "bg-[#E00000] text-[#FFECCB] shadow-sm"
                          : "border border-[#FFA97B]/70 bg-white text-stone-800 hover:bg-[#FFECCB]"
                      }`}
                    >
                      {ex.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-stone-200/80 bg-white p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Sample Customer Review
              </div>
              <p className="font-hand mt-1 text-lg font-semibold text-stone-900">
                “{current.review}”
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {current.parts.map((part) => (
                <div
                  key={part.feature}
                  className="rounded-xl border border-stone-200/80 bg-white p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-stone-900">{part.feature}</span>
                    <SentimentPill label={part.sentiment} />
                  </div>
                  <p className="text-xs text-stone-600 italic">“{part.clause}”</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </RevealSection>
  );
}
