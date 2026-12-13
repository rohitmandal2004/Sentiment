import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Download, FileText, MoreHorizontal } from "lucide-react";
import { MORE_NAV_PAGES, NAV_PAGES, PRIMARY_NAV_PAGES } from "../config/navigation";
import { api } from "../api/client";
import { prefetchRoute } from "../utils/prefetch";

/**
 * Gliding glassmorphism pill row for a set of navigation items.
 * Smoothly translates the active background pill across routes using GPU transform.
 */
function GlidingNavGroup({
  items,
  extraButton = null,
  onPrefetch = null,
  className = "",
}) {
  const location = useLocation();
  const containerRef = useRef(null);
  const [pill, setPill] = useState({ x: 0, w: 0, ready: false });

  const updatePill = () => {
    const container = containerRef.current;
    if (!container) return;
    const activeEl = container.querySelector('[data-active="true"]');
    if (!activeEl || activeEl.offsetWidth === 0) {
      setPill((prev) => ({ ...prev, ready: false }));
      return;
    }
    setPill({
      x: activeEl.offsetLeft,
      w: activeEl.offsetWidth,
      ready: true,
    });
  };

  useLayoutEffect(() => {
    updatePill();
  }, [location.pathname, extraButton?.active]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(() => updatePill());
    obs.observe(container);
    return () => obs.disconnect();
  }, []);

  const checkActive = (pagePath) => {
    if (pagePath === "/app/apps") {
      return location.pathname.startsWith("/app/apps");
    }
    if (pagePath === "/app") {
      return location.pathname === "/app";
    }
    return location.pathname === pagePath;
  };

  return (
    <div ref={containerRef} className={`relative flex items-center gap-0.5 ${className}`}>
      {/* Gliding active pill backdrop */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-0 left-0 rounded-full bg-gradient-to-r from-[#E00000] to-[#C20000] shadow-[0_4px_14px_-2px_rgba(224,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.25)]"
        style={{
          width: `${pill.w}px`,
          transform: `translate3d(${pill.x}px, 0, 0)`,
          opacity: pill.ready ? 1 : 0,
          willChange: "transform, width",
          transition:
            "transform 300ms cubic-bezier(0.22, 1, 0.36, 1), width 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease",
        }}
      />

      {items.map((item) => {
        const Icon = item.icon;
        const active = checkActive(item.path);
        return (
          <NavLink
            key={item.id}
            to={{ pathname: item.path, search: location.search }}
            end={item.path === "/app"}
            data-active={active ? "true" : "false"}
            onMouseEnter={() => onPrefetch?.(item.path)}
            onFocus={() => onPrefetch?.(item.path)}
            className={`relative z-10 inline-flex min-h-[38px] xl:min-h-[40px] items-center gap-1.5 rounded-full px-2.5 2xl:px-3.5 py-2 text-xs 2xl:text-[13px] font-semibold transition-colors duration-200 ${
              active
                ? "text-[#FFECCB]"
                : "text-stone-700 hover:bg-[#FFECCB]/55 hover:text-[#8A0000]"
            }`}
          >
            <Icon className="h-3.5 w-3.5 2xl:h-4 2xl:w-4 shrink-0" />
            <span className="whitespace-nowrap">{item.name}</span>
          </NavLink>
        );
      })}

      {extraButton && (
        <button
          type="button"
          onClick={extraButton.onClick}
          aria-expanded={extraButton.expanded}
          data-active={extraButton.active ? "true" : "false"}
          className={`relative z-10 inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors duration-200 ${
            extraButton.active
              ? "text-[#FFECCB]"
              : "text-stone-700 hover:bg-[#FFECCB]/55 hover:text-[#8A0000]"
          }`}
        >
          <MoreHorizontal className="h-3.5 w-3.5 shrink-0" />
          <span>More</span>
        </button>
      )}
    </div>
  );
}

/**
 * Top Hero Header with Logo, Inline Glassmorphism Pill Navigation, and Utilities:
 *  - Mobile (<768px): Sticky top header with SpiceMeter logo (nav in BottomNav, utilities in MoreSheet).
 *  - Tablet (768px-1023px): Sticky hero header with logo + glassmorphism pill nav (4 primary links + More) + utilities.
 *  - Laptop (1024px-1279px): Logo + full 8-page glassmorphism pill nav beside it + utilities.
 *  - Desktop (>=1280px): Sticky single-row hero bar with larger logo, full 8-page pill nav, and utilities.
 */
export default function TopNav({
  excludeLowQuality,
  onToggleLowQuality,
  lowQualityCount,
  allApps = [],
  moreOpen,
  onToggleMore,
}) {
  const location = useLocation();
  const isMoreRouteActive = MORE_NAV_PAGES.some((p) =>
    p.path === "/app/apps"
      ? location.pathname.startsWith("/app/apps")
      : location.pathname === p.path
  );

  const handlePrefetch = (path) =>
    prefetchRoute(path, { excludeLowQuality, allApps });

  return (
    <header className="sticky top-0 z-30 transform-gpu lg:static xl:sticky xl:top-0 border-b border-[#FFA97B]/50 bg-gradient-to-r from-[#FFF7EA] via-[#FFECCB] to-[#FFE3BA] shadow-[0_6px_20px_-10px_rgba(224,0,0,0.14)]">
      <div className="mx-auto max-w-[1400px] px-4 py-2.5 md:px-6 md:py-3 xl:py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 xl:flex-nowrap xl:gap-4">
          {/* Left Hero Group: Brand Logo + Inline Glassmorphism Pill Navigation */}
          <div className="flex items-center gap-3 md:gap-4 min-w-0">
            <Link
              to="/"
              aria-label="SpiceMeter Home"
              className="group flex shrink-0 items-center rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E00000]"
            >
              <img
                src="/appsense-logo.png"
                alt="SpiceMeter Sentiment Analysis logo"
                className="smooth-btn h-12 md:h-14 xl:h-[60px] 2xl:h-16 w-auto shrink-0 object-contain drop-shadow-[0_2px_8px_rgba(224,0,0,0.12)] transition-transform duration-200 group-hover:scale-[1.04] group-active:scale-95"
              />
            </Link>

            <span
              aria-hidden="true"
              className="hidden md:block h-8 w-px shrink-0 bg-gradient-to-b from-transparent via-[#FFA97B]/80 to-transparent"
            />

            {/* Tablet & Desktop Glassmorphism Navigation Pill beside logo */}
            <nav aria-label="Primary Navigation" className="hidden md:flex items-center">
              <div className="rounded-full border border-[#FFA97B]/50 bg-white p-1.5 shadow-[0_6px_20px_-8px_rgba(224,0,0,0.16),0_2px_6px_rgba(28,25,23,0.05)]">
                {/* Tablet (768px-1023px): 4 primary links + More popup trigger */}
                <GlidingNavGroup
                  items={PRIMARY_NAV_PAGES}
                  className="lg:hidden"
                  onPrefetch={handlePrefetch}
                  extraButton={{
                    onClick: onToggleMore,
                    expanded: moreOpen,
                    active: moreOpen || isMoreRouteActive,
                  }}
                />

                {/* Laptop / Desktop (>=1024px): All 8 pages visible */}
                <GlidingNavGroup
                  items={NAV_PAGES}
                  className="hidden lg:flex"
                  onPrefetch={handlePrefetch}
                />
              </div>
            </nav>
          </div>

          {/* Tablet & Desktop utilities (hidden on mobile; mobile uses MoreSheet) */}
          <div className="hidden items-center gap-2 md:flex ml-auto shrink-0">
            <label className="smooth-btn inline-flex min-h-[38px] xl:min-h-[40px] cursor-pointer items-center gap-2 rounded-full border border-[#FFA97B]/65 bg-white/90 px-3 py-1.5 text-[11px] xl:text-xs font-medium text-stone-800 shadow-sm select-none hover:border-[#E00000]/35 hover:bg-white">
              <input
                type="checkbox"
                checked={excludeLowQuality}
                onChange={(e) => onToggleLowQuality(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-stone-300 accent-[#E00000] text-[#E00000] focus:ring-[#E00000]"
              />
              <span className="whitespace-nowrap">
                Hide low-quality{" "}
                <span className="ml-0.5 inline-flex items-center rounded-full bg-[#FFECCB] px-1.5 py-0.5 tabular-nums text-[10px] xl:text-[11px] font-bold text-[#8A0000]">
                  {lowQualityCount}
                </span>
              </span>
            </label>

            <div className="flex items-center gap-1.5">
              <a
                href={api.getExportCsvUrl(excludeLowQuality)}
                download="spicemeter_analysis.csv"
                className="smooth-btn inline-flex min-h-[38px] xl:min-h-[40px] items-center gap-1.5 rounded-full border border-[#79d147]/80 bg-[#F2FDE9] px-3 py-1.5 text-[11px] xl:text-xs font-semibold text-[#153B24] shadow-sm hover:-translate-y-0.5 hover:bg-[#9FED72]/50"
              >
                <Download className="h-3.5 w-3.5 text-[#226B06]" />
                CSV
              </a>
              <a
                href={api.getExportPdfUrl(excludeLowQuality)}
                download="spicemeter_report.pdf"
                className="smooth-btn inline-flex min-h-[38px] xl:min-h-[40px] items-center gap-1.5 rounded-full bg-gradient-to-r from-[#E00000] to-[#C20000] px-3.5 py-1.5 text-[11px] xl:text-xs font-semibold text-[#FFECCB] shadow-[0_4px_12px_-2px_rgba(224,0,0,0.4)] hover:-translate-y-0.5 hover:from-[#B80000] hover:to-[#9A0000]"
              >
                <FileText className="h-3.5 w-3.5" />
                PDF
              </a>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
