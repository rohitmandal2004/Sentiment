import React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Download, FileText, X } from "lucide-react";
import { MORE_NAV_PAGES } from "../config/navigation";
import { api } from "../api/client";

/**
 * Interruptible floating glassmorphism popup sheet opened by the "More" button on
 * Mobile (<768px) and Tablet (768px-1023px). Kept mounted with pointer-events &
 * GPU opacity/transform transitions so both opening and closing feel silky smooth.
 */
export default function MoreSheet({
  open,
  onClose,
  excludeLowQuality,
  onToggleLowQuality,
  lowQualityCount,
}) {
  const location = useLocation();

  return (
    <div
      className={`fixed inset-0 z-50 lg:hidden transition-[visibility] duration-200 ${
        open ? "visible pointer-events-auto" : "invisible pointer-events-none"
      }`}
      aria-hidden={!open}
    >
      {/* Backdrop */}
      <button
        type="button"
        tabIndex={open ? 0 : -1}
        aria-label="Close menu"
        onClick={onClose}
        className={`fixed inset-0 bg-stone-900/25 backdrop-blur-[2px] transition-opacity duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          open ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Glassmorphic floating sheet: bottom-anchored on Mobile, top-anchored under hero nav on Tablet */}
      <div
        role="dialog"
        aria-label="More navigation and tools"
        className={`fixed bottom-24 left-3 right-3 md:bottom-auto md:top-40 mx-auto max-w-md rounded-2xl border border-white/80 bg-white/90 p-4 backdrop-blur-xl shadow-[0_18px_48px_-12px_rgba(224,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.95)] transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          open
            ? "opacity-100 translate-y-0 scale-100"
            : "opacity-0 translate-y-3 md:-translate-y-3 scale-[0.96]"
        }`}
      >
        <div className="mb-3 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-stone-500">
            More Views &amp; Tools
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="smooth-btn inline-flex h-9 w-9 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {MORE_NAV_PAGES.map((item) => {
            const Icon = item.icon;
            const isDetailActive =
              item.path === "/app/apps" && location.pathname.startsWith("/app/apps");
            return (
              <NavLink
                key={item.id}
                to={item.path}
                onClick={onClose}
                className={({ isActive }) => {
                  const active = isActive || isDetailActive;
                  return `smooth-btn flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-semibold ${
                    active
                      ? "border-[#E00000] bg-[#E00000] text-[#FFECCB] shadow-sm"
                      : "border-stone-200/80 bg-white/80 text-stone-800 hover:bg-[#FFECCB]/60"
                  }`;
                }}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.name}</span>
              </NavLink>
            );
          })}
        </div>

        {/* Mobile quality toggle + export shortcuts */}
        <div className="mt-4 space-y-2.5 border-t border-stone-200/80 pt-3 md:hidden">
          <label className="smooth-btn flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-stone-200 bg-white/80 px-3 py-2 text-sm text-stone-800">
            <input
              type="checkbox"
              checked={excludeLowQuality}
              onChange={(e) => onToggleLowQuality(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-[#E00000] focus:ring-[#E00000]"
            />
            <span>
              Hide <strong>possibly low-quality</strong> ({lowQualityCount})
            </span>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <a
              href={api.getExportCsvUrl(excludeLowQuality)}
              download="spicemeter_analysis.csv"
              onClick={onClose}
              className="smooth-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#FFA97B] bg-[#FFECCB] px-3 py-2 text-sm font-semibold text-stone-900 hover:bg-[#FFA97B]/50"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </a>
            <a
              href={api.getExportPdfUrl(excludeLowQuality)}
              download="spicemeter_report.pdf"
              onClick={onClose}
              className="smooth-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#E00000] px-3 py-2 text-sm font-semibold text-[#FFECCB] hover:bg-[#B80000]"
            >
              <FileText className="h-4 w-4" />
              Export PDF
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
