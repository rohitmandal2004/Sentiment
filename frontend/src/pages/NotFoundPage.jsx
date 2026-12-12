import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Home, LayoutGrid } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#FFECCB] px-4 py-12 text-center">
      <div className="max-w-md w-full rounded-3xl border border-[#FFA97B]/60 bg-white p-8 shadow-card space-y-5 animate-fade-in">
        <img
          src="/appsense-logo.png"
          alt="SpiceMeter logo"
          className="mx-auto h-16 w-auto object-contain"
        />
        <div>
          <span className="inline-block rounded-full bg-[#FFECCB] px-3 py-1 font-mono text-xs font-bold text-[#E00000]">
            404 · Page Not Found
          </span>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-stone-900">
            We couldn’t find that page
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-stone-600">
            The link you opened does not match any SpiceMeter landing or dashboard route.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Link
            to="/"
            className="smooth-btn inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#E00000] px-5 py-2.5 text-sm font-semibold text-[#FFECCB] shadow-sm hover:bg-[#B80000]"
          >
            <Home className="h-4 w-4" />
            Back to Home
          </Link>
          <Link
            to="/app"
            className="smooth-btn inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#FFA97B] bg-[#FFECCB]/70 px-5 py-2.5 text-sm font-semibold text-stone-900 hover:bg-[#FFECCB]"
          >
            <LayoutGrid className="h-4 w-4" />
            Open Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
