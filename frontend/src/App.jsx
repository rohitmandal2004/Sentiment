import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart2,
  Download,
  FileText,
  GitCompare,
  LayoutGrid,
  Sparkles,
  Trophy,
  UploadCloud,
} from "lucide-react";
import { api } from "./api/client";
import { SampleDataBanner } from "./components/CommonUI";
import OverviewPage from "./pages/OverviewPage";
import RankingPage from "./pages/RankingPage";
import AppDetailPage from "./pages/AppDetailPage";
import ComparePage from "./pages/ComparePage";
import TryItPage from "./pages/TryItPage";
import ModelAccuracyPage from "./pages/ModelAccuracyPage";
import LimitationsPage from "./pages/LimitationsPage";
import UploadPage from "./pages/UploadPage";

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "ranking", label: "Ranking", icon: Trophy },
  { id: "detail", label: "App Detail", icon: BarChart2 },
  { id: "compare", label: "Compare", icon: GitCompare },
  { id: "try-it", label: "Try It", icon: Sparkles },
  { id: "upload", label: "Upload CSV", icon: UploadCloud },
  { id: "accuracy", label: "Model Accuracy", icon: Activity },
  { id: "limitations", label: "Limitations", icon: AlertTriangle },
];

export default function App() {
  const [page, setPage] = useState("overview");
  const [selectedApp, setSelectedApp] = useState("Swiggy");
  const [allApps, setAllApps] = useState([]);
  const [isSampleData, setIsSampleData] = useState(false);
  const [excludeLowQuality, setExcludeLowQuality] = useState(false);
  const [lowQualityCount, setLowQualityCount] = useState(0);

  const refreshAppList = async () => {
    try {
      const res = await api.getApps(excludeLowQuality);
      setIsSampleData(Boolean(res.is_sample_data));
      setLowQualityCount(res.low_quality_count || 0);
      const names = (res.apps || []).map((a) => a.app_name);
      setAllApps(names);
      if (names.length > 0 && !names.includes(selectedApp)) {
        setSelectedApp(names[0]);
      }
    } catch {
      // Individual pages handle and display API connectivity errors cleanly
    }
  };

  useEffect(() => {
    refreshAppList();
  }, [excludeLowQuality]);

  const handleSelectApp = (appName) => {
    setSelectedApp(appName);
    setPage("detail");
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center justify-between">
            <button
              onClick={() => setPage("overview")}
              className="group flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded-xl"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white font-extrabold text-lg shadow-sm transition group-hover:bg-teal-800 group-active:scale-95">
                A
              </div>
              <div>
                <div className="text-base font-extrabold tracking-tight text-stone-900">
                  AppSense
                </div>
                <div className="text-[11px] font-medium text-stone-500">
                  Food Delivery NLP &amp; Aspect Intelligence
                </div>
              </div>
            </button>
          </div>

          <nav className="flex flex-wrap gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setPage(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                    active
                      ? "bg-teal-700 text-white shadow-sm"
                      : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <SampleDataBanner isSample={isSampleData} />

      {/* Global Quality Filter & Export Bar */}
      <div className="border-b border-stone-200/80 bg-white/70 px-4 py-2.5 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2.5 text-stone-700 select-none">
            <input
              type="checkbox"
              checked={excludeLowQuality}
              onChange={(e) => setExcludeLowQuality(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-teal-700 focus:ring-teal-600"
            />
            <span>
              Filter out <strong>possibly low-quality</strong> reviews{" "}
              <span className="tabular-nums text-stone-500">({lowQualityCount} flagged)</span>
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {excludeLowQuality && (
              <span className="rounded-md border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                Excluding {lowQualityCount} possibly low-quality reviews
              </span>
            )}
            <a
              href={api.getExportCsvUrl(excludeLowQuality)}
              download="appsense_analysis.csv"
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 active:scale-[0.98]"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
            <a
              href={api.getExportPdfUrl(excludeLowQuality)}
              download="appsense_report.pdf"
              className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-stone-800 active:scale-[0.98]"
            >
              <FileText className="h-3.5 w-3.5" />
              Export PDF
            </a>
          </div>
        </div>
      </div>

      <main key={page} className="mx-auto w-full max-w-7xl flex-1 px-4 py-7 animate-fade-in">
        {page === "overview" && (
          <OverviewPage
            onSelectApp={handleSelectApp}
            onNavigate={setPage}
            excludeLowQuality={excludeLowQuality}
          />
        )}
        {page === "ranking" && (
          <RankingPage
            onSelectApp={handleSelectApp}
            excludeLowQuality={excludeLowQuality}
          />
        )}
        {page === "detail" && (
          <AppDetailPage
            selectedApp={selectedApp}
            allApps={allApps}
            onSelectApp={setSelectedApp}
            excludeLowQuality={excludeLowQuality}
          />
        )}
        {page === "compare" && (
          <ComparePage allApps={allApps} excludeLowQuality={excludeLowQuality} />
        )}
        {page === "try-it" && <TryItPage />}
        {page === "upload" && (
          <UploadPage onDatasetUpdated={refreshAppList} onNavigate={setPage} />
        )}
        {page === "accuracy" && <ModelAccuracyPage />}
        {page === "limitations" && <LimitationsPage />}
      </main>

      <footer className="border-t border-stone-200/80 bg-white/80 px-4 py-5 text-center text-xs text-stone-500">
        AppSense · NLP College Project · VADER Baseline + Hugging Face RoBERTa + DistilRoBERTa Emotions + Aspect Analysis
      </footer>
    </div>
  );
}
