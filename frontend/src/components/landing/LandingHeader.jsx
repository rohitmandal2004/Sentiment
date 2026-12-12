import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Menu, X } from "lucide-react";
import { HERO_CONTENT, LANDING_NAV_LINKS } from "../../data/landingContent";

export default function LandingHeader() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#FFA97B]/50 bg-[#FFECCB]/85 backdrop-blur-md">
      <div className="mx-auto max-w-[1200px] px-4 py-3 md:px-6">
        <div className="flex items-center justify-between gap-4">
          {/* Logo & Brand Name */}
          <a
            href="#top"
            className="group flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E00000]"
          >
            <img
              src="/appsense-logo.png"
              alt="AppSense Food Delivery Sentiment Analysis logo"
              className="h-12 md:h-14 w-auto shrink-0 object-contain transition-transform duration-200 group-hover:scale-[1.03]"
            />
            <div>
              <div className="font-serif text-lg font-extrabold tracking-tight text-stone-900 leading-tight">
                AppSense
              </div>
              <div className="hidden text-[11px] font-medium text-stone-700 sm:block">
                Food Delivery Sentiment &amp; NLP
              </div>
            </div>
          </a>

          {/* Tablet & Desktop Anchor Links + Get Started */}
          <nav aria-label="Landing Navigation" className="hidden md:flex items-center gap-6">
            {LANDING_NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-sm font-semibold text-stone-700 transition-colors duration-150 hover:text-[#E00000] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E00000] rounded-lg px-1 py-1"
              >
                {link.label}
              </a>
            ))}
            <Link
              to="/app"
              className="smooth-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#E00000] px-5 py-2.5 text-sm font-semibold text-[#FFECCB] shadow-sm hover:bg-[#B80000]"
            >
              {HERO_CONTENT.primaryCta}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </nav>

          {/* Mobile Hamburger Button (min 44x44px, NO bottom bar on landing page) */}
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="smooth-btn inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#FFA97B]/70 bg-white/80 text-stone-800 md:hidden"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile Slide-Down Drawer */}
        <div
          className={`overflow-hidden transition-[max-height,opacity] duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] md:hidden ${
            menuOpen ? "max-h-96 opacity-100 pt-3 pb-1" : "max-h-0 opacity-0"
          }`}
        >
          <div className="space-y-1.5 rounded-2xl border border-[#FFA97B]/60 bg-white/95 p-3 shadow-card">
            {LANDING_NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center rounded-xl px-3.5 py-2 text-base font-semibold text-stone-800 hover:bg-[#FFECCB]/70 hover:text-[#E00000]"
              >
                {link.label}
              </a>
            ))}
            <Link
              to="/app"
              onClick={() => setMenuOpen(false)}
              className="smooth-btn mt-2 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#E00000] px-4 py-2.5 text-base font-semibold text-[#FFECCB] hover:bg-[#B80000]"
            >
              {HERO_CONTENT.primaryCta}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}
