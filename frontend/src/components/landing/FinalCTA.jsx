import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { FINAL_CTA_CONTENT } from "../../data/landingContent";
import RevealSection from "./RevealSection";

export default function FinalCTA() {
  return (
    <RevealSection className="py-12 md:py-16">
      <div className="mx-auto max-w-[1200px] px-4 md:px-6">
        <div className="rounded-3xl border border-[#FFA97B] bg-gradient-to-br from-[#E00000] to-[#B80000] p-8 md:p-12 text-center shadow-card-hover space-y-5">
          <h2 className="text-2xl font-extrabold tracking-tight text-[#FFECCB] sm:text-3xl md:text-4xl">
            {FINAL_CTA_CONTENT.title}
          </h2>
          <p className="mx-auto max-w-2xl text-base text-[#FFECCB]/90">
            {FINAL_CTA_CONTENT.subtitle}
          </p>
          <div className="pt-1">
            <Link
              to="/app"
              className="smooth-btn inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#FFECCB] px-7 py-3 text-base font-bold text-[#8A0000] shadow-sm hover:bg-white"
            >
              {FINAL_CTA_CONTENT.buttonText}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </RevealSection>
  );
}
