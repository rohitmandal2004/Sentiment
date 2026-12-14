import React, { useEffect, useLayoutEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import TopNav from "./TopNav";
import BottomNav from "./BottomNav";
import MoreSheet from "./MoreSheet";
import PageContainer from "./PageContainer";
import { BackToTopButton, SampleDataBanner } from "./CommonUI";

const FILTER_PARAM_KEYS = ["app", "from", "to", "feature", "appType", "type"];

/**
 * Responsive application layout using pure Tailwind CSS breakpoints
 * (`md:` 768px, `lg:` 1024px) with zero JS viewport flicker.
 */
export default function Layout({
  isSampleData,
  totalReviews = 0,
  excludeLowQuality,
  onToggleLowQuality,
  lowQualityCount,
  allApps = [],
  children,
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (FILTER_PARAM_KEYS.some((k) => searchParams.has(k))) {
      const next = new URLSearchParams(searchParams);
      FILTER_PARAM_KEYS.forEach((k) => next.delete(k));
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useLayoutEffect(() => {
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip">
      <TopNav
        excludeLowQuality={excludeLowQuality}
        onToggleLowQuality={onToggleLowQuality}
        lowQualityCount={lowQualityCount}
        allApps={allApps}
        moreOpen={moreOpen}
        onToggleMore={() => setMoreOpen((prev) => !prev)}
      />

      <SampleDataBanner
        isSample={isSampleData}
        totalReviews={totalReviews}
        appCount={allApps.length}
      />

      <PageContainer routeKey={location.pathname}>{children}</PageContainer>

      <footer className="border-t border-[#FFA97B]/40 bg-white px-4 pt-5 pb-28 md:pb-6 text-center text-xs text-stone-600">
        <span className="font-semibold text-[#153B24]">SpiceMeter</span> · NLP College Project · VADER + Hugging Face RoBERTa + DistilRoBERTa Emotions + Aspect Analysis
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
        excludeLowQuality={excludeLowQuality}
        allApps={allApps}
      />
    </div>
  );
}
