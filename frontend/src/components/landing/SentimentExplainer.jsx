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
      <div className="mx-auto max-w-[1240px] px-4 md:px-6">
        <div className="grid grid-cols-1 gap-6 sm:gap-8 rounded-3xl border border-[#FFA97B]/50 bg-white p-4 sm:p-6 md:p-9 shadow-card lg:grid-cols-12 lg:items-center">
          {/* Plain-English Explanation */}
          <div className="space-y-4 lg:col-span-5">
            <span className="inline-flex items-center rounded-full border border-[#FFA97B]/65 bg-[#FFECCB]/70 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#E00000]">
              {EXPLAINER_CONTENT.kicker}
            </span>
            <h2 className="text-2xl font-extrabold tracking-tight text-stone-900 md:text-3xl lg:text-4xl">
              {EXPLAINER_CONTENT.title}
            </h2>
            {EXPLAINER_CONTENT.paragraphs.map((p, idx) => (
              <p key={idx} className="text-base leading-relaxed text-stone-700">
                {p}
              </p>
            ))}
          </div>

          {/* Interactive Example Box */}
          <div className="rounded-2xl border border-[#FFA97B]/50 bg-gradient-to-br from-[#FFF5E4] via-[#FFECCB]/55 to-white p-3.5 sm:p-5 md:p-6 space-y-3.5 sm:space-y-4 lg:col-span-7">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-700">
                <Split className="h-4 w-4 text-[#E00000]" />
                Interactive Example
              </span>
              <div className="grid w-full grid-cols-3 gap-1 rounded-full border border-[#FFA97B]/50 bg-white/90 p-1 shadow-sm sm:inline-flex sm:w-auto">
                {EXPLAINER_CONTENT.examples.map((ex) => {
                  const active = ex.id === current.id;
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => setActiveId(ex.id)}
                      className={`smooth-btn flex min-h-[36px] items-center justify-center rounded-full px-1.5 sm:px-3.5 py-1 text-[11px] sm:text-xs font-semibold whitespace-nowrap ${
                        active
                          ? "bg-gradient-to-r from-[#E00000] to-[#C20000] text-[#FFECCB] shadow-sm"
                          : "text-stone-700 hover:bg-[#FFECCB]/60 hover:text-[#8A0000]"
                      }`}
                    >
                      <span className="truncate">{ex.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="whitespace-nowrap text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  <span className="sm:hidden">Sample Review</span>
                  <span className="hidden sm:inline">Sample Customer Review</span>
                </span>
                <div className="flex items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold text-stone-500">
                  <span>Overall:</span>
                  <SentimentPill label={current.overall} />
                </div>
              </div>
              <p className="font-hand mt-2 text-lg font-semibold leading-snug text-stone-900">
                “{current.review}”
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {current.parts.map((part) => (
                <div
                  key={part.feature}
                  className="rounded-xl border border-stone-200/80 bg-white p-4 shadow-sm space-y-2"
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
