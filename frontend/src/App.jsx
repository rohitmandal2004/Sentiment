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
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center justify-between">
            <button
              onClick={() => setPage("overview")}
              className="flex items-center gap-2.5 text-left"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white font-extrabold shadow-sm">
                A
              </div>
              <div>
                <div className="text-base font-extrabold tracking-tight text-slate-900">
                  AppSense
                </div>
                <div className="text-[11px] text-slate-500">
                  Food Delivery NLP Sentiment & Feature Comparison
                </div>
              </div>
            </button>
          </div>

          <nav className="flex flex-wrap gap-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setPage(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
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

      {/* Global Quality Filter Bar */}
      <div className="border-b border-slate-200 bg-white px-4 py-2">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={excludeLowQuality}
              onChange={(e) => setExcludeLowQuality(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>
              Filter out <strong>possibly low-quality</strong> reviews{" "}
              <span className="text-slate-500">({lowQualityCount} flagged in dataset)</span>
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {excludeLowQuality && (
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-semibold text-indigo-700 border border-indigo-200">
                Excluding {lowQualityCount} possibly low-quality reviews
              </span>
            )}
            <a
              href={api.getExportCsvUrl(excludeLowQuality)}
              download="appsense_analysis.csv"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
            <a
              href={api.getExportPdfUrl(excludeLowQuality)}
              download="appsense_report.pdf"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <FileText className="h-3.5 w-3.5" />
              Export PDF
            </a>
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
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

      <footer className="border-t border-slate-200 bg-white px-4 py-4 text-center text-xs text-slate-500">
        AppSense · NLP College Project · VADER Baseline + Hugging Face Transformer + Aspect-Based Sentiment
      </footer>
    </div>
  );
}
