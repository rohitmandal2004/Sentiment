import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Download, FileText, MoreHorizontal } from "lucide-react";
import { MORE_NAV_PAGES, NAV_PAGES, PRIMARY_NAV_PAGES } from "../config/navigation";
import { api } from "../api/client";

/**
 * Gliding glassmorphism pill row for a set of navigation items.
 * Smoothly translates the active background pill across routes using GPU transform.
 */
function GlidingNavGroup({
  items,
  extraButton = null,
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
    <div ref={containerRef} className={`relative flex items-center gap-1 ${className}`}>
      {/* Gliding active pill backdrop */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-0 left-0 rounded-full bg-[#E00000] shadow-sm"
        style={{
          width: `${pill.w}px`,
          transform: `translate3d(${pill.x}px, 0, 0)`,
          opacity: pill.ready ? 1 : 0,
          transition:
            "transform 260ms cubic-bezier(0.23, 1, 0.32, 1), width 260ms cubic-bezier(0.23, 1, 0.32, 1), opacity 160ms ease",
        }}
      />

      {items.map((item) => {
        const Icon = item.icon;
        const active = checkActive(item.path);
        return (
          <NavLink
            key={item.id}
            to={item.path}
            end={item.path === "/app"}
            data-active={active ? "true" : "false"}
            className={`relative z-10 inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors duration-200 active:scale-[0.97] ${
              active
                ? "text-[#FFECCB]"
                : "text-stone-700 hover:text-[#8A0000]"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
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
          className={`relative z-10 inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors duration-200 active:scale-[0.97] ${
            extraButton.active
              ? "text-[#FFECCB]"
              : "text-stone-700 hover:text-[#8A0000]"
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
 * Top Header & Tablet/Desktop Hero Floating Glassmorphism Navigation Bar:
 *  - Mobile (<768px): Clean top header with only AppSense logo + name.
 *  - Tablet (768px-1023px): Logo + utility buttons on top, plus centered floating
 *    glassmorphism pill nav (4 primary links + More) in the top hero area.
 *  - Laptop/Desktop (>=1024px): Logo + utility buttons on top, plus centered
 *    floating glassmorphism pill nav showing all 8 pages in one row.
 */
export default function TopNav({
  excludeLowQuality,
  onToggleLowQuality,
  lowQualityCount,
  moreOpen,
  onToggleMore,
}) {
  const location = useLocation();
  const isMoreRouteActive = MORE_NAV_PAGES.some((p) =>
    p.path === "/app/apps"
      ? location.pathname.startsWith("/app/apps")
      : location.pathname === p.path
  );

  return (
    <header className="sticky top-0 z-30 border-b border-[#FFA97B]/50 bg-[#FFECCB]/85 backdrop-blur-md">
      <div className="mx-auto max-w-[1280px] px-4 py-3 md:px-6 space-y-3">
        {/* Top Row: Brand Logo + Desktop/Tablet Tools */}
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/"
            className="group flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E00000]"
          >
            <img
              src="/appsense-logo.png"
              alt="AppSense Food Delivery Sentiment Analysis logo"
              className="smooth-btn h-16 md:h-20 w-auto shrink-0 object-contain transition-transform duration-200 group-hover:scale-[1.03] group-active:scale-95"
            />
            <div>
              <div className="text-lg font-extrabold tracking-tight text-stone-900 leading-tight font-serif">
                AppSense
              </div>
              <div className="hidden text-[11px] font-medium text-stone-700 sm:block">
                Food Delivery NLP &amp; Aspect Intelligence
              </div>
            </div>
          </Link>

          {/* Tablet & Laptop utilities (hidden on mobile; mobile uses MoreSheet) */}
          <div className="hidden items-center gap-3 md:flex">
            <label className="smooth-btn inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#FFA97B]/60 bg-white/85 px-3 py-1.5 text-xs text-stone-800 select-none hover:bg-white">
              <input
                type="checkbox"
                checked={excludeLowQuality}
                onChange={(e) => onToggleLowQuality(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-stone-300 text-[#E00000] focus:ring-[#E00000]"
              />
              <span>
                Hide low-quality{" "}
                <span className="tabular-nums font-semibold text-stone-500">
                  ({lowQualityCount})
                </span>
              </span>
            </label>

            <div className="flex items-center gap-1.5">
              <a
                href={api.getExportCsvUrl(excludeLowQuality)}
                download="appsense_analysis.csv"
                className="smooth-btn inline-flex items-center gap-1.5 rounded-xl border border-[#FFA97B] bg-[#FFECCB] px-3 py-1.5 text-xs font-semibold text-stone-900 hover:bg-[#FFA97B]/50"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </a>
              <a
                href={api.getExportPdfUrl(excludeLowQuality)}
                download="appsense_report.pdf"
                className="smooth-btn inline-flex items-center gap-1.5 rounded-xl bg-[#E00000] px-3 py-1.5 text-xs font-semibold text-[#FFECCB] hover:bg-[#B80000]"
              >
                <FileText className="h-3.5 w-3.5" />
                PDF
              </a>
            </div>
          </div>
        </div>

        {/* Tablet & Desktop Floating Glassmorphism Hero Navigation Pill */}
        <nav aria-label="Primary Navigation" className="hidden md:flex justify-center">
          <div className="rounded-full border border-[#FFA97B]/50 bg-white/75 px-2 py-1.5 backdrop-blur-xl shadow-[0_10px_30px_-8px_rgba(224,0,0,0.20),0_4px_12px_rgba(28,25,23,0.06),inset_0_1px_0_rgba(255,255,255,0.95)]">
            {/* Tablet (768px-1023px): 4 primary links + More popup trigger */}
            <GlidingNavGroup
              items={PRIMARY_NAV_PAGES}
              className="lg:hidden"
              extraButton={{
                onClick: onToggleMore,
                expanded: moreOpen,
                active: moreOpen || isMoreRouteActive,
              }}
            />

            {/* Laptop / Desktop (>=1024px): All 8 pages visible */}
            <GlidingNavGroup items={NAV_PAGES} className="hidden lg:flex" />
          </div>
        </nav>
      </div>
    </header>
  );
}
