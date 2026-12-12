import React from "react";

/**
 * Centered max-width container (`1280px`) with:
 *  - `overflow-x-hidden` so wide inner tables never force horizontal page scroll
 *  - `pb-28` (`112px`) clearance so the floating glassmorphism dock never covers content
 *  - `animate-fade-in` (150-200ms) smooth transition on route changes
 */
export default function PageContainer({ routeKey, children }) {
  return (
    <main
      key={routeKey}
      className="mx-auto w-full max-w-[1280px] flex-1 overflow-x-hidden px-4 pt-5 pb-28 md:px-6 md:pt-7 animate-fade-in"
    >
      {children}
    </main>
  );
}
