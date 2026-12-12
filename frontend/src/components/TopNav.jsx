import React from "react";
import { Link } from "react-router-dom";
import { Download, FileText } from "lucide-react";
import { api } from "../api/client";

/**
 * Minimal sticky top bar:
 *  - Mobile (<768px): only logo + AppSense name (no nav links or clutter).
 *  - Tablet & Laptop (>=768px): logo on the left + compact quality filter and
 *    CSV/PDF export controls on the right. Navigation lives in the floating
 *    glassmorphism bottom dock.
 */
export default function TopNav({
  excludeLowQuality,
  onToggleLowQuality,
  lowQualityCount,
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-4 py-3">
        <Link
          to="/"
          className="group flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-base font-extrabold text-white shadow-sm transition duration-150 group-hover:bg-teal-800 group-active:scale-95">
            A
          </div>
          <div>
            <div className="text-base font-extrabold tracking-tight text-stone-900 leading-tight">
              AppSense
            </div>
            <div className="hidden text-[11px] font-medium text-stone-500 sm:block">
              Food Delivery NLP &amp; Aspect Intelligence
            </div>
          </div>
        </Link>

        {/* Tablet & Laptop utilities (hidden on mobile; mobile accesses them in MoreSheet) */}
        <div className="hidden items-center gap-3 md:flex">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-stone-200/90 bg-stone-50/80 px-3 py-1.5 text-xs text-stone-700 select-none transition hover:bg-stone-100/80">
            <input
              type="checkbox"
              checked={excludeLowQuality}
              onChange={(e) => onToggleLowQuality(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-stone-300 text-teal-700 focus:ring-teal-600"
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition duration-150 hover:bg-stone-50 active:scale-[0.98]"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </a>
            <a
              href={api.getExportPdfUrl(excludeLowQuality)}
              download="appsense_report.pdf"
              className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white transition duration-150 hover:bg-stone-800 active:scale-[0.98]"
            >
              <FileText className="h-3.5 w-3.5" />
              PDF
            </a>
          </div>
        </div>
      </div>
    </header>
  );
}
