import React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { MoreHorizontal } from "lucide-react";
import { MORE_NAV_PAGES, NAV_PAGES, PRIMARY_NAV_PAGES } from "../config/navigation";

/**
 * Floating Glassmorphism Bottom Navigation Dock.
 *
 * Uses pure Tailwind responsive classes (`md:hidden`, `hidden md:flex lg:hidden`,
 * `hidden lg:flex`) so there is zero layout flicker:
 *  - Mobile (<768px): 5 items (Home, Ranking, Compare, Try it, More sheet trigger)
 *  - Tablet (768px-1023px): 4 primary links + More popup trigger
 *  - Laptop (>=1024px): all 8 visible links in one floating glassmorphism dock
 */
export default function BottomNav({ moreOpen, onToggleMore }) {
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
    <nav
      aria-label="Primary Navigation"
      className="fixed bottom-3 left-3 right-3 z-40 mx-auto w-auto max-w-[calc(100vw-24px)] md:bottom-4 md:left-1/2 md:right-auto md:-translate-x-1/2 md:w-max md:max-w-[calc(100vw-32px)]"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="rounded-2xl md:rounded-full border border-white/75 bg-white/75 px-1.5 py-1.5 backdrop-blur-xl shadow-[0_12px_36px_-8px_rgba(15,118,110,0.22),0_4px_16px_rgba(28,25,23,0.10),inset_0_1px_0_rgba(255,255,255,0.9)]">
        {/* 1. MOBILE (<768px): 5 items, icon above label, >=44x44px tap targets */}
        <div className="grid grid-cols-5 items-center gap-0.5 md:hidden">
          {PRIMARY_NAV_PAGES.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === "/"}
                className={({ isActive }) => {
                  const active = checkActive(item.path, isActive);
                  return `relative flex min-h-[46px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-semibold transition-all duration-150 active:scale-95 ${
                    active
                      ? "bg-teal-700/12 text-teal-800"
                      : "text-stone-500 hover:bg-stone-900/5 hover:text-stone-800"
                  }`;
                }}
              >
                {({ isActive }) => {
                  const active = checkActive(item.path, isActive);
                  return (
                    <>
                      <Icon className={`h-4 w-4 ${active ? "text-teal-700" : ""}`} />
                      <span className="truncate max-w-full leading-tight">{item.name}</span>
                      {active && (
                        <span className="h-1 w-1 rounded-full bg-teal-700" />
                      )}
                    </>
                  );
                }}
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={onToggleMore}
            aria-expanded={moreOpen}
            className={`relative flex min-h-[46px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-semibold transition-all duration-150 active:scale-95 ${
              moreOpen || isMoreRouteActive
                ? "bg-teal-700/12 text-teal-800"
                : "text-stone-500 hover:bg-stone-900/5 hover:text-stone-800"
            }`}
          >
            <MoreHorizontal className="h-4 w-4" />
            <span className="leading-tight">More</span>
            {(moreOpen || isMoreRouteActive) && (
              <span className="h-1 w-1 rounded-full bg-teal-700" />
            )}
          </button>
        </div>

        {/* 2. TABLET (768px - 1023px): 4 primary links + More popup trigger */}
        <div className="hidden items-center gap-1 md:flex lg:hidden">
          {PRIMARY_NAV_PAGES.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === "/"}
                className={({ isActive }) => {
                  const active = checkActive(item.path, isActive);
                  return `inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-95 ${
                    active
                      ? "bg-teal-700 text-white shadow-sm"
                      : "text-stone-700 hover:bg-stone-900/5 hover:text-stone-950"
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
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-95 ${
              moreOpen || isMoreRouteActive
                ? "bg-teal-700 text-white shadow-sm"
                : "text-stone-700 hover:bg-stone-900/5 hover:text-stone-950"
            }`}
          >
            <MoreHorizontal className="h-3.5 w-3.5 shrink-0" />
            <span>More</span>
          </button>
        </div>

        {/* 3. LAPTOP / DESKTOP (>=1024px): All 8 pages visible in one floating glass dock */}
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
                  return `inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-95 ${
                    active
                      ? "bg-teal-700 text-white shadow-sm"
                      : "text-stone-700 hover:bg-stone-900/5 hover:text-stone-950"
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
  );
}
