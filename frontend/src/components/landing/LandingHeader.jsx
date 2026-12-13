import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Menu, X } from "lucide-react";
import { HERO_CONTENT, LANDING_NAV_LINKS } from "../../data/landingContent";

export default function LandingHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeHash, setActiveHash] = useState("");

  useEffect(() => {
    const ids = LANDING_NAV_LINKS.map((l) => l.href.replace(/^#/, "")).filter(Boolean);
    const elements = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (elements.length === 0 || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveHash(`#${visible[0].target.id}`);
        }
      },
      { rootMargin: "-25% 0px -55% 0px", threshold: [0.05, 0.25] }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <header className="sticky top-0 z-40 transform-gpu border-b border-[#FFA97B]/50 bg-gradient-to-r from-[#FFF7EA] via-[#FFECCB] to-[#FFE3BA] shadow-[0_6px_20px_-10px_rgba(224,0,0,0.14)]">
      <div className="mx-auto max-w-[1240px] px-4 py-2.5 md:px-6 md:py-3">
        <div className="flex items-center justify-between gap-4">
          {/* Logo */}
          <a
            href="#top"
            onClick={() => setActiveHash("")}
            aria-label="SpiceMeter Home"
            className="group flex items-center rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E00000]"
          >
            <img
              src="/appsense-logo.png"
              alt="SpiceMeter Sentiment Analysis logo"
              className="h-12 md:h-14 lg:h-16 w-auto shrink-0 object-contain drop-shadow-[0_2px_8px_rgba(224,0,0,0.12)] transition-transform duration-200 group-hover:scale-[1.03]"
            />
          </a>

          {/* Tablet & Desktop Anchor Links Pill + Get Started */}
          <div className="hidden md:flex items-center gap-3 lg:gap-4">
            <nav
              aria-label="Landing Navigation"
              className="flex items-center gap-1 rounded-full border border-[#FFA97B]/45 bg-white p-1.5 shadow-[0_6px_20px_-8px_rgba(224,0,0,0.14)]"
            >
              {LANDING_NAV_LINKS.map((link) => {
                const active = activeHash === link.href;
                return (
                  <a
                    key={link.href}
                    href={link.href}
                    onClick={() => setActiveHash(link.href)}
                    className={`rounded-full px-3.5 py-1.5 text-xs lg:text-[13px] font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E00000] ${
                      active
                        ? "bg-gradient-to-r from-[#E00000] to-[#C20000] text-[#FFECCB] shadow-sm"
                        : "text-stone-700 hover:bg-[#FFECCB]/60 hover:text-[#8A0000]"
                    }`}
                  >
                    {link.label}
                  </a>
                );
              })}
            </nav>

            <Link
              to="/app"
              className="smooth-btn inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-gradient-to-r from-[#E00000] to-[#C20000] px-5 py-2 text-sm font-semibold text-[#FFECCB] shadow-[0_6px_18px_-4px_rgba(224,0,0,0.45)] hover:-translate-y-0.5 hover:from-[#B80000] hover:to-[#9A0000]"
            >
              {HERO_CONTENT.primaryCta}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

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
            {LANDING_NAV_LINKS.map((link) => {
              const active = activeHash === link.href;
              return (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => {
                    setActiveHash(link.href);
                    setMenuOpen(false);
                  }}
                  className={`flex min-h-[44px] items-center rounded-xl px-3.5 py-2 text-base font-semibold transition-colors ${
                    active
                      ? "bg-[#FFECCB] text-[#E00000]"
                      : "text-stone-800 hover:bg-[#FFECCB]/70 hover:text-[#E00000]"
                  }`}
                >
                  {link.label}
                </a>
              );
            })}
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
