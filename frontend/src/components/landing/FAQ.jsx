import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { FAQ_ITEMS } from "../../data/landingContent";
import RevealSection from "./RevealSection";

export default function FAQ() {
  const [openIndex, setOpenIndex] = useState(0);

  return (
    <RevealSection id="faq" className="py-12 md:py-16">
      <div className="mx-auto max-w-[900px] px-4 md:px-6 space-y-7">
        <div className="space-y-2 text-center">
          <span className="inline-flex items-center rounded-full border border-[#FFA97B]/65 bg-white/80 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#E00000]">
            Common Questions
          </span>
          <h2 className="text-2xl font-extrabold tracking-tight text-stone-900 md:text-3xl lg:text-4xl">
            Frequently Asked Questions
          </h2>
        </div>

        <div className="space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            const panelId = `faq-panel-${idx}`;
            return (
              <div
                key={item.question}
                className={`rounded-2xl border bg-white shadow-card overflow-hidden transition-colors duration-200 ${
                  isOpen
                    ? "border-[#E00000]/40 shadow-card-hover"
                    : "border-[#FFA97B]/50"
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenIndex(isOpen ? -1 : idx)}
                  className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-base font-bold text-stone-900 transition-colors hover:bg-[#FFECCB]/35"
                >
                  <span>{item.question}</span>
                  <span
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
                      isOpen ? "bg-[#E00000] text-[#FFECCB]" : "bg-[#FFECCB]/80 text-[#E00000]"
                    }`}
                  >
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                        isOpen ? "rotate-180" : "rotate-0"
                      }`}
                    />
                  </span>
                </button>
                <div
                  id={panelId}
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                    isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                  }`}
                >
                  <div className="overflow-hidden">
                    <p className="border-t border-stone-100 px-5 py-4 text-sm md:text-base leading-relaxed text-stone-700">
                      {item.answer}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </RevealSection>
  );
}
