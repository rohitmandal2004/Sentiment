import React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { MoreHorizontal } from "lucide-react";
import { MORE_NAV_PAGES, PRIMARY_NAV_PAGES } from "../config/navigation";

/**
 * Mobile-only (<768px) Floating Glassmorphism Bottom Navigation Bar.
 * Uses explicit GPU-composited transitions (`transform`, `background-color`, `color`, `opacity`).
 */
export default function BottomNav({ moreOpen, onToggleMore }) {
  const location = useLocation();
  const isMoreRouteActive = MORE_NAV_PAGES.some((p) =>
    p.path === "/app/apps"
      ? location.pathname.startsWith("/app/apps")
      : location.pathname === p.path
  );

  const checkActive = (pagePath, navIsActive) => {
    if (pagePath === "/app/apps") {
      return location.pathname.startsWith("/app/apps");
    }
    return navIsActive;
  };

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="fixed bottom-3 left-3 right-3 z-40 mx-auto max-w-[calc(100vw-24px)] md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="rounded-2xl border border-white/80 bg-white/80 px-1.5 py-1.5 backdrop-blur-xl shadow-[0_12px_36px_-8px_rgba(224,0,0,0.22),0_4px_16px_rgba(28,25,23,0.10),inset_0_1px_0_rgba(255,255,255,0.9)]">
        <div className="grid grid-cols-5 items-center gap-0.5">
          {PRIMARY_NAV_PAGES.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === "/app"}
                className={({ isActive }) => {
                  const active = checkActive(item.path, isActive);
                  return `smooth-btn relative flex min-h-[46px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-semibold ${
                    active
                      ? "bg-[#FFECCB] text-[#E00000]"
                      : "text-stone-600 hover:bg-[#FFECCB]/50 hover:text-[#8A0000]"
                  }`;
                }}
              >
                {({ isActive }) => {
                  const active = checkActive(item.path, isActive);
                  return (
                    <>
                      <Icon
                        className={`h-4 w-4 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                          active ? "scale-110 text-[#E00000]" : "scale-100"
                        }`}
                      />
                      <span className="truncate max-w-full leading-tight">{item.name}</span>
                      <span
                        className={`h-1 w-1 rounded-full bg-[#E00000] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                          active ? "scale-100 opacity-100" : "scale-0 opacity-0"
                        }`}
                      />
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
            className={`smooth-btn relative flex min-h-[46px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-semibold ${
              moreOpen || isMoreRouteActive
                ? "bg-[#FFECCB] text-[#E00000]"
                : "text-stone-600 hover:bg-[#FFECCB]/50 hover:text-[#8A0000]"
            }`}
          >
            <MoreHorizontal
              className={`h-4 w-4 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                moreOpen || isMoreRouteActive ? "scale-110 text-[#E00000]" : "scale-100"
              }`}
            />
            <span className="leading-tight">More</span>
            <span
              className={`h-1 w-1 rounded-full bg-[#E00000] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                moreOpen || isMoreRouteActive ? "scale-100 opacity-100" : "scale-0 opacity-0"
              }`}
            />
          </button>
        </div>
      </div>
    </nav>
  );
}
