import React from "react";

/**
 * Centered max-width container (`1280px`) with:
 *  - `overflow-x-hidden` so wide inner tables never force horizontal page scroll
 *  - `pb-28 md:pb-10` clearance for the mobile bottom floating bar without extra gap on desktop
 *  - `animate-fade-in` (170ms) smooth transition on route changes
 */
export default function PageContainer({ routeKey, children }) {
  return (
    <main className="mx-auto w-full max-w-[1280px] flex-1 overflow-x-hidden px-4 pt-5 pb-28 md:px-6 md:pt-6 md:pb-10">
      <div key={routeKey} className="animate-fade-in">
        {children}
      </div>
    </main>
  );
}
