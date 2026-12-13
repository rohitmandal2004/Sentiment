import React from "react";
import {
  Activity,
  FileDown,
  GitCompare,
  Languages,
  Layers,
  MessageSquareWarning,
  ShieldAlert,
  Smile,
  Sparkles,
  TrendingUp,
  Trophy,
  UploadCloud,
} from "lucide-react";
import { FEATURE_CARDS } from "../../data/landingContent";
import RevealSection from "./RevealSection";

const FEATURE_ICONS = {
  Trophy,
  Layers,
  GitCompare,
  Sparkles,
  Activity,
  TrendingUp,
  Smile,
  MessageSquareWarning,
  Languages,
  UploadCloud,
  ShieldAlert,
  FileDown,
};

export default function FeatureGrid() {
  return (
    <RevealSection id="features" className="py-12 md:py-16">
      <div className="mx-auto max-w-[1240px] px-4 md:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <span className="inline-flex items-center rounded-full border border-[#FFA97B]/65 bg-white/80 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#E00000]">
            Core Features
          </span>
          <h2 className="text-2xl font-extrabold tracking-tight text-stone-900 md:text-3xl lg:text-4xl">
            Everything Inside SpiceMeter
          </h2>
          <p className="text-sm md:text-base text-stone-600">
            Every tool built into the NLP backend and dashboard.
          </p>
        </div>

        {/* 1 col mobile, 2 cols tablet, 3 cols laptop */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5 lg:grid-cols-3">
          {FEATURE_CARDS.map((feat) => {
            const Icon = FEATURE_ICONS[feat.iconName] || Sparkles;
            return (
              <article
                key={feat.title}
                className="group smooth-card rounded-2xl border border-[#FFA97B]/45 bg-white p-6 shadow-card hover:-translate-y-1 hover:border-[#E00000]/40 hover:shadow-card-hover"
              >
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#FFECCB] to-[#FFD8B0] text-[#E00000] border border-[#FFA97B]/60 transition-colors duration-200 group-hover:from-[#E00000] group-hover:to-[#C20000] group-hover:text-[#FFECCB] group-hover:border-[#E00000]">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-stone-900">{feat.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                  {feat.description}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </RevealSection>
  );
}
