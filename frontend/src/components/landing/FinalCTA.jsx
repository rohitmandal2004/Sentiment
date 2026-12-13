import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { FINAL_CTA_CONTENT } from "../../data/landingContent";
import RevealSection from "./RevealSection";

export default function FinalCTA() {
  return (
    <RevealSection className="py-12 md:py-16">
      <div className="mx-auto max-w-[1240px] px-4 md:px-6">
        <div className="relative overflow-hidden rounded-3xl border border-[#FFA97B]/80 bg-gradient-to-br from-[#E00000] via-[#C60000] to-[#980000] p-8 md:p-14 text-center shadow-[0_20px_48px_-14px_rgba(224,0,0,0.36)] space-y-5">
          <h2 className="relative text-2xl font-extrabold tracking-tight text-[#FFECCB] sm:text-3xl md:text-4xl">
            {FINAL_CTA_CONTENT.title}
          </h2>
          <p className="relative mx-auto max-w-2xl text-base md:text-lg text-[#FFECCB]/90">
            {FINAL_CTA_CONTENT.subtitle}
          </p>
          <div className="relative pt-2">
            <Link
              to="/app"
              className="smooth-btn inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full bg-[#FFECCB] px-8 py-3 text-base font-bold text-[#8A0000] shadow-[0_10px_28px_-6px_rgba(0,0,0,0.3)] hover:-translate-y-0.5 hover:bg-white"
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
