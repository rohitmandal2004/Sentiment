import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import TopNav from "./TopNav";
import BottomNav from "./BottomNav";
import MoreSheet from "./MoreSheet";
import PageContainer from "./PageContainer";
import { BackToTopButton, SampleDataBanner } from "./CommonUI";

/**
 * Responsive application layout using pure Tailwind CSS breakpoints
 * (`md:` 768px, `lg:` 1024px) with zero JS viewport flicker.
 */
export default function Layout({
  isSampleData,
  excludeLowQuality,
  onToggleLowQuality,
  lowQualityCount,
  children,
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip">
      <TopNav
        excludeLowQuality={excludeLowQuality}
        onToggleLowQuality={onToggleLowQuality}
        lowQualityCount={lowQualityCount}
        moreOpen={moreOpen}
        onToggleMore={() => setMoreOpen((prev) => !prev)}
      />

      <SampleDataBanner isSample={isSampleData} />

      <PageContainer routeKey={location.pathname}>{children}</PageContainer>

      <footer className="border-t border-[#E00000]/15 bg-[#FFECCB]/80 px-4 pt-5 pb-28 md:pb-6 text-center text-xs text-stone-700">
        SpiceMeter · NLP College Project · VADER + Hugging Face RoBERTa + DistilRoBERTa Emotions + Aspect Analysis
      </footer>

      <BackToTopButton withBottomNav />

      <MoreSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        excludeLowQuality={excludeLowQuality}
        onToggleLowQuality={onToggleLowQuality}
        lowQualityCount={lowQualityCount}
      />

      <BottomNav
        moreOpen={moreOpen}
        onToggleMore={() => setMoreOpen((prev) => !prev)}
      />
    </div>
  );
}
