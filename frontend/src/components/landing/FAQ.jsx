import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { FAQ_ITEMS } from "../../data/landingContent";
import RevealSection from "./RevealSection";

export default function FAQ() {
  const [openIndex, setOpenIndex] = useState(0);

  return (
    <RevealSection id="faq" className="py-12 md:py-16">
      <div className="mx-auto max-w-[900px] px-4 md:px-6 space-y-6">
        <div className="space-y-2 text-center">
          <span className="text-xs font-bold uppercase tracking-widest text-[#E00000]">
            Common Questions
          </span>
          <h2 className="text-2xl font-extrabold tracking-tight text-stone-900 md:text-3xl">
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
                className="rounded-2xl border border-[#FFA97B]/60 bg-white/95 shadow-card overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenIndex(isOpen ? -1 : idx)}
                  className="flex min-h-[52px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-base font-bold text-stone-900 transition-colors hover:bg-[#FFECCB]/35"
                >
                  <span>{item.question}</span>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-[#E00000] transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                      isOpen ? "rotate-180" : "rotate-0"
                    }`}
                  />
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
