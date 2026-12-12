import React, { useEffect } from "react";
import { LANDING_SEO } from "../data/landingContent";
import LandingHeader from "../components/landing/LandingHeader";
import Hero from "../components/landing/Hero";
import HowItWorks from "../components/landing/HowItWorks";
import SentimentExplainer from "../components/landing/SentimentExplainer";
import FeatureGrid from "../components/landing/FeatureGrid";
import LiveStats from "../components/landing/LiveStats";
import WhyAndLimits from "../components/landing/WhyAndLimits";
import FAQ from "../components/landing/FAQ";
import FinalCTA from "../components/landing/FinalCTA";
import LandingFooter from "../components/landing/LandingFooter";
import { BackToTopButton } from "../components/CommonUI";

export default function LandingPage() {
  useEffect(() => {
    document.title = LANDING_SEO.title;
    let meta = document.querySelector('meta[name="description"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "description");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", LANDING_SEO.description);
  }, []);

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip">
      <LandingHeader />
      <main className="flex-1">
        <Hero />
        <HowItWorks />
        <SentimentExplainer />
        <FeatureGrid />
        <LiveStats />
        <WhyAndLimits />
        <FAQ />
        <FinalCTA />
      </main>
      <LandingFooter />
      <BackToTopButton />
    </div>
  );
}
