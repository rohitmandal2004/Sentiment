import React, { useLayoutEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import TopNav from "./TopNav";
import BottomNav from "./BottomNav";
import MoreSheet from "./MoreSheet";
import PageContainer from "./PageContainer";
import FilterBar from "./FilterBar";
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
  allApps = [],
  availableFilters = {},
  onSelectAppFromFilter,
  children,
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const showFiltersBar =
    location.pathname === "/app" ||
    location.pathname === "/app/" ||
    location.pathname.startsWith("/app/ranking") ||
    location.pathname.startsWith("/app/apps") ||
    location.pathname.startsWith("/app/compare");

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

      <SampleDataBanner isSample={isSampleData} />

      {showFiltersBar && (
        <FilterBar
          allApps={allApps}
          availableFilters={availableFilters}
          onAppFilterChange={onSelectAppFromFilter}
        />
      )}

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
