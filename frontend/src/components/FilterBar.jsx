import React, { useState } from "react";
import { Check, Filter, RotateCcw, Share2, SlidersHorizontal, X } from "lucide-react";
import { ASPECT_DISPLAY_LABELS, FEATURE_OPTIONS, useDashboardFilters } from "../utils/filters";

export default function FilterBar({
  allApps = [],
  availableFilters = {},
  onAppFilterChange,
}) {
  const { filters, setFilters, clearFilters, activeCount, hasActiveFilters } =
    useDashboardFilters();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleAppChange = (nextApp) => {
    setFilters({ app: nextApp });
    if (nextApp !== "all" && onAppFilterChange) {
      onAppFilterChange(nextApp);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const filterControls = (isMobile = false) => (
    <div
      className={
        isMobile
          ? "space-y-4"
          : "flex flex-wrap items-center justify-between gap-2.5"
      }
    >
      <div className={isMobile ? "space-y-3" : "flex flex-wrap items-center gap-2.5"}>
        <span className="hidden lg:inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-600 pr-1">
          <Filter className="h-3.5 w-3.5 text-[#E00000]" />
          Filters
        </span>

        {/* App Selector */}
        <label className={isMobile ? "block space-y-1" : "inline-flex items-center gap-1.5"}>
          <span className="text-xs font-semibold text-stone-600">App</span>
          <select
            aria-label="Filter by app"
            value={filters.app}
            onChange={(e) => handleAppChange(e.target.value)}
            className="min-h-[44px] md:min-h-[36px] w-full md:w-auto rounded-xl border border-[#FFA97B]/70 bg-white px-3 py-1.5 text-sm md:text-xs font-semibold text-stone-800 focus:border-[#E00000] focus:outline-none focus:ring-2 focus:ring-[#E00000]/20"
          >
            <option value="all">All Apps</option>
            {allApps.map((app) => (
              <option key={app} value={app}>
                {app}
              </option>
            ))}
          </select>
        </label>

        {/* Feature Selector */}
        <label className={isMobile ? "block space-y-1" : "inline-flex items-center gap-1.5"}>
          <span className="text-xs font-semibold text-stone-600">Feature</span>
          <select
            aria-label="Filter by feature"
            value={filters.feature}
            onChange={(e) => setFilters({ feature: e.target.value })}
            className="min-h-[44px] md:min-h-[36px] w-full md:w-auto rounded-xl border border-[#FFA97B]/70 bg-white px-3 py-1.5 text-sm md:text-xs font-semibold capitalize text-stone-800 focus:border-[#E00000] focus:outline-none focus:ring-2 focus:ring-[#E00000]/20"
          >
            <option value="all">All Features</option>
            {FEATURE_OPTIONS.map((feat) => (
              <option key={feat} value={feat}>
                {ASPECT_DISPLAY_LABELS[feat] || feat}
              </option>
            ))}
          </select>
        </label>

        {/* App Type (Restaurant Delivery vs Quick Commerce) */}
        {availableFilters?.app_types?.length > 1 && (
          <label className={isMobile ? "block space-y-1" : "inline-flex items-center gap-1.5"}>
            <span className="text-xs font-semibold text-stone-600">Type</span>
            <select
              aria-label="Filter by app type"
              value={filters.appType}
              onChange={(e) => setFilters({ appType: e.target.value })}
              className="min-h-[44px] md:min-h-[36px] w-full md:w-auto rounded-xl border border-[#FFA97B]/70 bg-white px-3 py-1.5 text-sm md:text-xs font-semibold text-stone-800 focus:border-[#E00000] focus:outline-none focus:ring-2 focus:ring-[#E00000]/20"
            >
              <option value="all">All App Types</option>
              {availableFilters.app_types.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* City Selector (ONLY shown when dataset contains city data) */}
        {availableFilters?.has_city && availableFilters.cities?.length > 0 && (
          <label className={isMobile ? "block space-y-1" : "inline-flex items-center gap-1.5"}>
            <span className="text-xs font-semibold text-stone-600">City</span>
            <select
              aria-label="Filter by city"
              value={filters.city}
              onChange={(e) => setFilters({ city: e.target.value })}
              className="min-h-[44px] md:min-h-[36px] w-full md:w-auto rounded-xl border border-[#FFA97B]/70 bg-white px-3 py-1.5 text-sm md:text-xs font-semibold text-stone-800 focus:border-[#E00000] focus:outline-none focus:ring-2 focus:ring-[#E00000]/20"
            >
              <option value="all">All Cities</option>
              {availableFilters.cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Order Type Selector (ONLY shown when dataset contains order_type data) */}
        {availableFilters?.has_order_type && availableFilters.order_types?.length > 0 && (
          <label className={isMobile ? "block space-y-1" : "inline-flex items-center gap-1.5"}>
            <span className="text-xs font-semibold text-stone-600">Order</span>
            <select
              aria-label="Filter by order type"
              value={filters.orderType}
              onChange={(e) => setFilters({ orderType: e.target.value })}
              className="min-h-[44px] md:min-h-[36px] w-full md:w-auto rounded-xl border border-[#FFA97B]/70 bg-white px-3 py-1.5 text-sm md:text-xs font-semibold text-stone-800 focus:border-[#E00000] focus:outline-none focus:ring-2 focus:ring-[#E00000]/20"
            >
              <option value="all">All Orders</option>
              {availableFilters.order_types.map((ot) => (
                <option key={ot} value={ot}>
                  {ot}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Date Range */}
        <div className={isMobile ? "grid grid-cols-2 gap-2" : "flex flex-wrap items-center gap-1.5"}>
          <label className={isMobile ? "block space-y-1" : "inline-flex items-center gap-1"}>
            <span className="text-xs font-semibold text-stone-600">From</span>
            <input
              type="date"
              aria-label="Start date filter"
              value={filters.from}
              onChange={(e) => setFilters({ from: e.target.value })}
              className="min-h-[44px] md:min-h-[36px] w-full md:w-auto rounded-xl border border-[#FFA97B]/70 bg-white px-2.5 py-1 text-sm md:text-xs font-medium text-stone-800 focus:border-[#E00000] focus:outline-none focus:ring-2 focus:ring-[#E00000]/20"
            />
          </label>
          <label className={isMobile ? "block space-y-1" : "inline-flex items-center gap-1"}>
            <span className="text-xs font-semibold text-stone-600">To</span>
            <input
              type="date"
              aria-label="End date filter"
              value={filters.to}
              onChange={(e) => setFilters({ to: e.target.value })}
              className="min-h-[44px] md:min-h-[36px] w-full md:w-auto rounded-xl border border-[#FFA97B]/70 bg-white px-2.5 py-1 text-sm md:text-xs font-medium text-stone-800 focus:border-[#E00000] focus:outline-none focus:ring-2 focus:ring-[#E00000]/20"
            />
          </label>
        </div>

        {/* Quick Clear Dates button on mobile sheet when dates are set */}
        {isMobile && (filters.from || filters.to) && (
          <button
            type="button"
            onClick={() => setFilters({ from: "", to: "" })}
            className="min-h-[36px] rounded-full border border-stone-200 bg-[#FFECCB]/50 px-3 py-1 text-xs font-semibold text-stone-800"
          >
            Clear Dates
          </button>
        )}
      </div>

      {/* Actions: Share URL & Clear */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleCopyShareLink}
          className="smooth-btn inline-flex min-h-[44px] md:min-h-[36px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-[#FFECCB]/60"
          title="Copy shareable URL with current filters"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-700" />
              Copied
            </>
          ) : (
            <>
              <Share2 className="h-3.5 w-3.5" />
              Share
            </>
          )}
        </button>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="smooth-btn inline-flex min-h-[44px] md:min-h-[36px] items-center gap-1.5 rounded-xl border border-[#E00000]/30 bg-[#E00000]/10 px-3 py-1.5 text-xs font-bold text-[#8A0000] hover:bg-[#E00000]/20"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset ({activeCount})
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* DESKTOP & TABLET: Sticky Filter Bar below top nav */}
      <div className="hidden md:block md:sticky md:top-[84px] lg:top-3 xl:top-[92px] 2xl:top-[98px] md:z-20 transform-gpu mx-auto w-full max-w-[1280px] px-4 md:px-6 pt-2.5">
        <div className="rounded-2xl border border-[#FFA97B]/55 bg-white/90 px-4 py-2.5 backdrop-blur-xl shadow-[0_6px_20px_-8px_rgba(224,0,0,0.12),inset_0_1px_0_rgba(255,255,255,0.9)]">
          {filterControls(false)}
        </div>
      </div>

      {/* MOBILE (<768px): Sticky compact "Filters" bar that opens Bottom Sheet */}
      <div className="sticky top-[72px] z-20 px-4 pt-2 md:hidden">
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#FFA97B]/60 bg-white/90 px-3.5 py-2 backdrop-blur-md shadow-sm">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="smooth-btn inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#FFECCB] px-3.5 py-2 text-xs font-bold text-[#8A0000]"
          >
            <SlidersHorizontal className="h-4 w-4 text-[#E00000]" />
            <span>Filters{activeCount > 0 ? ` (${activeCount})` : ""}</span>
          </button>

          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-600 truncate">
            {hasActiveFilters ? (
              <>
                {filters.app !== "all" && (
                  <span className="rounded-md bg-[#E00000]/10 px-2 py-0.5 text-[#8A0000]">
                    {filters.app}
                  </span>
                )}
                {filters.feature !== "all" && (
                  <span className="rounded-md bg-[#FFA97B]/35 px-2 py-0.5 capitalize text-stone-900">
                    {filters.feature}
                  </span>
                )}
                {(filters.from || filters.to) && (
                  <span className="rounded-md bg-stone-100 px-2 py-0.5 tabular-nums">
                    {filters.from || "…"} → {filters.to || "…"}
                  </span>
                )}
              </>
            ) : (
              <span>All apps · All dates · All features</span>
            )}
          </div>
        </div>
      </div>

      {/* MOBILE FILTER BOTTOM SHEET */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Dashboard Filters"
        >
          <div
            className="fixed inset-0 bg-stone-900/40 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-full max-h-[85vh] overflow-y-auto rounded-t-3xl border border-[#FFA97B]/70 bg-[#FFFDF9] p-5 pb-8 shadow-2xl space-y-4">
            <div className="mx-auto h-1.5 w-12 rounded-full bg-stone-300" />
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-stone-900">Filter Dashboard</h2>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close filters"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {filterControls(true)}

            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="smooth-btn mt-2 flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#E00000] px-4 py-2.5 text-sm font-bold text-[#FFECCB]"
            >
              Apply Filters
            </button>
          </div>
        </div>
      )}
    </>
  );
}
