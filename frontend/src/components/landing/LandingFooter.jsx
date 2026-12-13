import React from "react";
import { Link } from "react-router-dom";
import { FOOTER_CONTENT } from "../../data/landingContent";

export default function LandingFooter() {
  return (
    <footer className="border-t border-[#FFA97B]/45 bg-white px-4 py-8 text-sm text-stone-700">
      <div className="mx-auto flex max-w-[1240px] flex-col items-start justify-between gap-6 md:flex-row md:items-center md:px-2">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <img
              src="/appsense-favicon.png"
              alt="SpiceMeter icon"
              loading="lazy"
              className="h-7 w-7 rounded-lg"
            />
            <span className="font-serif text-base font-extrabold text-stone-900">
              {FOOTER_CONTENT.projectName}
            </span>
          </div>
          <p className="text-xs text-stone-600">
            {FOOTER_CONTENT.tagline} · {FOOTER_CONTENT.authorLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
          <Link to="/app" className="text-[#B80000] hover:underline py-1">
            Open Dashboard
          </Link>
          <Link to="/app/limitations" className="text-stone-700 hover:text-[#E00000] hover:underline py-1">
            Limitations & Privacy
          </Link>
          <a
            href={FOOTER_CONTENT.githubUrl}
            target="_blank"
            rel="noreferrer"
            className="text-stone-700 hover:text-[#E00000] hover:underline py-1"
          >
            {FOOTER_CONTENT.githubLabel}
          </a>
        </div>
      </div>
    </footer>
  );
}
