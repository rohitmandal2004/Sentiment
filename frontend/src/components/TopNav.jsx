import React from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Download, FileText, MoreHorizontal } from "lucide-react";
import { MORE_NAV_PAGES, NAV_PAGES, PRIMARY_NAV_PAGES } from "../config/navigation";
import { api } from "../api/client";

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
    p.path === "/apps"
      ? location.pathname.startsWith("/apps")
      : location.pathname === p.path
  );

  const checkActive = (pagePath, navIsActive) => {
    if (pagePath === "/apps") {
      return location.pathname.startsWith("/apps");
    }
    return navIsActive;
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#FFA97B]/50 bg-[#FFECCB]/85 backdrop-blur-md">
      <div className="mx-auto max-w-[1280px] px-4 py-3 md:px-6 space-y-3">
        {/* Top Row: Brand Logo + Desktop/Tablet Tools */}
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/"
            className="group flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E00000]"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E00000] text-base font-extrabold text-[#FFECCB] shadow-sm transition duration-150 group-hover:bg-[#B80000] group-active:scale-95">
              A
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight text-stone-900 leading-tight font-serif">
                AppSense
              </div>
              <div className="hidden text-[11px] font-medium text-stone-700 sm:block">
                Food Delivery NLP &amp; Aspect Intelligence
              </div>
            </div>
          </Link>

          {/* Tablet & Laptop utilities (hidden on mobile; mobile uses MoreSheet) */}
          <div className="hidden items-center gap-3 md:flex">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#FFA97B]/60 bg-white/85 px-3 py-1.5 text-xs text-stone-800 select-none transition hover:bg-white">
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFA97B] bg-[#FFECCB] px-3 py-1.5 text-xs font-semibold text-stone-900 transition duration-150 hover:bg-[#FFA97B]/50 active:scale-[0.98]"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </a>
              <a
                href={api.getExportPdfUrl(excludeLowQuality)}
                download="appsense_report.pdf"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E00000] px-3 py-1.5 text-xs font-semibold text-[#FFECCB] transition duration-150 hover:bg-[#B80000] active:scale-[0.98]"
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
            <div className="flex items-center gap-1 lg:hidden">
              {PRIMARY_NAV_PAGES.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.id}
                    to={item.path}
                    end={item.path === "/"}
                    className={({ isActive }) => {
                      const active = checkActive(item.path, isActive);
                      return `inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-95 ${
                        active
                          ? "bg-[#E00000] text-[#FFECCB] shadow-sm"
                          : "text-stone-700 hover:bg-[#FFECCB]/70 hover:text-[#8A0000]"
                      }`;
                    }}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="whitespace-nowrap">{item.name}</span>
                  </NavLink>
                );
              })}

              <button
                type="button"
                onClick={onToggleMore}
                aria-expanded={moreOpen}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-95 ${
                  moreOpen || isMoreRouteActive
                    ? "bg-[#E00000] text-[#FFECCB] shadow-sm"
                    : "text-stone-700 hover:bg-[#FFECCB]/70 hover:text-[#8A0000]"
                }`}
              >
                <MoreHorizontal className="h-3.5 w-3.5 shrink-0" />
                <span>More</span>
              </button>
            </div>

            {/* Laptop / Desktop (>=1024px): All 8 pages visible */}
            <div className="hidden items-center gap-1 lg:flex">
              {NAV_PAGES.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.id}
                    to={item.path}
                    end={item.path === "/"}
                    className={({ isActive }) => {
                      const active = checkActive(item.path, isActive);
                      return `inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-95 ${
                        active
                          ? "bg-[#E00000] text-[#FFECCB] shadow-sm"
                          : "text-stone-700 hover:bg-[#FFECCB]/70 hover:text-[#8A0000]"
                      }`;
                    }}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="whitespace-nowrap">{item.name}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        </nav>
      </div>
    </header>
  );
}
