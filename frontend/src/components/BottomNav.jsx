import React, { useEffect, useRef } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { MoreHorizontal } from "lucide-react";
import { MORE_NAV_PAGES, PRIMARY_NAV_PAGES } from "../config/navigation";
import { prefetchRoute } from "../utils/prefetch";

/**
 * Mobile-only (<768px) Rounded Liquid-Glassmorphism Bottom Navigation Bar.
 * Features a translucent water-droplet pill that glides and stretches smoothly
 * between tabs using GPU-composited `transform` and WAAPI surface-tension bounce.
 */
export default function BottomNav({
  moreOpen,
  onToggleMore,
  excludeLowQuality = false,
  allApps = [],
}) {
  const location = useLocation();
  const dropletRef = useRef(null);
  const prevIndexRef = useRef(null);

  const isMoreRouteActive = MORE_NAV_PAGES.some((p) =>
    p.path === "/app/apps"
      ? location.pathname.startsWith("/app/apps")
      : location.pathname === p.path
  );

  const checkActive = (pagePath) => {
    if (pagePath === "/app/apps") {
      return location.pathname.startsWith("/app/apps");
    }
    if (pagePath === "/app") {
      return location.pathname === "/app";
    }
    return location.pathname === pagePath;
  };

  let activeIndex = PRIMARY_NAV_PAGES.findIndex((p) => checkActive(p.path));
  if (moreOpen || isMoreRouteActive || activeIndex === -1) {
    activeIndex = PRIMARY_NAV_PAGES.length; // "More" slot (index 4)
  }

  useEffect(() => {
    const prev = prevIndexRef.current;
    prevIndexRef.current = activeIndex;
    if (prev === null || prev === activeIndex) return;

    const el = dropletRef.current;
    if (!el || typeof el.animate !== "function") return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReduced) return;

    const dist = Math.abs(activeIndex - prev);
    const stretchX = 1 + Math.min(0.32, dist * 0.1);
    const squishY = 1 - Math.min(0.12, dist * 0.035);

    el.getAnimations?.().forEach((anim) => anim.cancel());
    el.animate(
      [
        { transform: "scale3d(1, 1, 1)" },
        { transform: `scale3d(${stretchX}, ${squishY}, 1)`, offset: 0.36 },
        { transform: "scale3d(0.95, 1.06, 1)", offset: 0.72 },
        { transform: "scale3d(1, 1, 1)" },
      ],
      {
        duration: 420,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      }
    );
  }, [activeIndex]);

  const totalSlots = PRIMARY_NAV_PAGES.length + 1;

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="fixed bottom-3.5 left-3.5 right-3.5 z-40 mx-auto max-w-[460px] md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="rounded-[32px] border border-[#FFA97B]/55 bg-[#FFFDF9] p-1.5 shadow-[0_12px_32px_-8px_rgba(224,0,0,0.20),0_4px_14px_rgba(28,25,23,0.08)]">
        <div className="relative grid grid-cols-5 items-center">
          {/* Gliding Water-Droplet Glass Indicator */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 p-0.5"
            style={{
              width: `${100 / totalSlots}%`,
              transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
              willChange: "transform",
              transition: "transform 360ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            <div
              ref={dropletRef}
              className="relative h-full w-full rounded-[26px] border border-white/95 bg-gradient-to-b from-[#FFF4E0]/95 via-[#FFE4BE]/85 to-[#FFCFA3]/80 shadow-[0_6px_16px_-4px_rgba(224,0,0,0.28),inset_0_2px_3px_rgba(255,255,255,0.95),inset_0_-2px_5px_rgba(224,0,0,0.12)]"
            >
              {/* Specular meniscus highlight */}
              <span className="pointer-events-none absolute top-1 left-3 right-3 h-1.5 rounded-full bg-white/80 blur-[0.4px]" />
            </div>
          </div>

          {PRIMARY_NAV_PAGES.map((item) => {
            const Icon = item.icon;
            const active = !moreOpen && checkActive(item.path);
            return (
              <NavLink
                key={item.id}
                to={{ pathname: item.path, search: location.search }}
                end={item.path === "/app"}
                onPointerDown={() =>
                  prefetchRoute(item.path, { excludeLowQuality, allApps })
                }
                className={`relative z-10 flex min-h-[50px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-[26px] px-1 py-1.5 text-[11px] font-semibold transition-colors duration-200 ${
                  active ? "text-[#D40000]" : "text-stone-700"
                }`}
              >
                <Icon
                  className={`h-4 w-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    active ? "scale-110 text-[#E00000]" : "scale-100"
                  }`}
                />
                <span className="truncate max-w-full leading-tight">{item.name}</span>
                <span
                  className={`h-1 w-1 rounded-full bg-[#E00000] transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    active ? "scale-100 opacity-100" : "scale-0 opacity-0"
                  }`}
                />
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={onToggleMore}
            aria-expanded={moreOpen}
            className={`relative z-10 flex min-h-[50px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-[26px] px-1 py-1.5 text-[11px] font-semibold transition-colors duration-200 ${
              moreOpen || isMoreRouteActive ? "text-[#D40000]" : "text-stone-700"
            }`}
          >
            <MoreHorizontal
              className={`h-4 w-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                moreOpen || isMoreRouteActive ? "scale-110 text-[#E00000]" : "scale-100"
              }`}
            />
            <span className="leading-tight">More</span>
            <span
              className={`h-1 w-1 rounded-full bg-[#E00000] transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                moreOpen || isMoreRouteActive ? "scale-100 opacity-100" : "scale-0 opacity-0"
              }`}
            />
          </button>
        </div>
      </div>
    </nav>
  );
}
