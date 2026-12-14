import React, { Suspense, lazy, useEffect, useState } from "react";
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api } from "./api/client";
import Layout from "./components/Layout";
import { LoadingState } from "./components/CommonUI";
import LandingPage from "./pages/LandingPage";
import OverviewPage from "./pages/OverviewPage";
import RankingPage from "./pages/RankingPage";
import TryItPage from "./pages/TryItPage";
import LimitationsPage from "./pages/LimitationsPage";
import NotFoundPage from "./pages/NotFoundPage";

import {
  loadAppDetailPage,
  loadComparePage,
  loadModelAccuracyPage,
  loadUploadPage,
  scheduleDashboardPrefetch,
} from "./utils/prefetch";

// Lazy-load heavy chart & upload pages so initial landing & dashboard loads stay fast
const AppDetailPage = lazy(loadAppDetailPage);
const ComparePage = lazy(loadComparePage);
const ModelAccuracyPage = lazy(loadModelAccuracyPage);
const UploadPage = lazy(loadUploadPage);

function DashboardShell() {
  const [selectedApp, setSelectedApp] = useState("Swiggy");
  const [allApps, setAllApps] = useState([]);
  const [availableFilters, setAvailableFilters] = useState({});
  const [isSampleData, setIsSampleData] = useState(false);
  const [totalReviews, setTotalReviews] = useState(0);
  const [excludeLowQuality, setExcludeLowQuality] = useState(false);
  const [lowQualityCount, setLowQualityCount] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();

  const refreshAppList = async () => {
    try {
      const res = await api.getApps(excludeLowQuality);
      setIsSampleData(Boolean(res.is_sample_data));
      setTotalReviews(res.total_reviews || 0);
      setLowQualityCount(res.low_quality_count || 0);
      setAvailableFilters(res.available_filters || {});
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

  useEffect(() => {
    if (allApps.length === 0) return undefined;
    return scheduleDashboardPrefetch({
      excludeLowQuality,
      allApps,
      selectedApp,
    });
  }, [excludeLowQuality, allApps, selectedApp]);

  const handleSelectApp = (appName) => {
    setSelectedApp(appName);
    navigate({ pathname: `/app/apps/${encodeURIComponent(appName)}`, search: location.search });
  };

  const handleSelectAppFromFilter = (appName) => {
    setSelectedApp(appName);
    if (location.pathname.startsWith("/app/apps")) {
      navigate({ pathname: `/app/apps/${encodeURIComponent(appName)}`, search: location.search });
    }
  };

  const handleNavigateById = (target) => {
    const map = {
      overview: "/app",
      home: "/app",
      ranking: "/app/ranking",
      detail: "/app/apps",
      compare: "/app/compare",
      "try-it": "/app/try-it",
      accuracy: "/app/model-accuracy",
      "model-accuracy": "/app/model-accuracy",
      limitations: "/app/limitations",
      upload: "/app/upload",
    };
    navigate({ pathname: map[target] || target, search: location.search });
  };

  return (
    <Layout
      isSampleData={isSampleData}
      totalReviews={totalReviews}
      excludeLowQuality={excludeLowQuality}
      onToggleLowQuality={setExcludeLowQuality}
      lowQualityCount={lowQualityCount}
      allApps={allApps}
      availableFilters={availableFilters}
      onSelectAppFromFilter={handleSelectAppFromFilter}
    >
      <Suspense fallback={<LoadingState message="Loading dashboard view..." />}>
        <Routes>
          <Route
            index
            element={
              <OverviewPage
                onSelectApp={handleSelectApp}
                onNavigate={handleNavigateById}
                excludeLowQuality={excludeLowQuality}
              />
            }
          />
          <Route
            path="ranking"
            element={
              <RankingPage
                onSelectApp={handleSelectApp}
                excludeLowQuality={excludeLowQuality}
              />
            }
          />
          <Route
            path="apps"
            element={
              <AppDetailPage
                selectedApp={selectedApp}
                allApps={allApps}
                onSelectApp={handleSelectApp}
                excludeLowQuality={excludeLowQuality}
              />
            }
          />
          <Route
            path="apps/:name"
            element={
              <AppDetailPage
                selectedApp={selectedApp}
                allApps={allApps}
                onSelectApp={handleSelectApp}
                excludeLowQuality={excludeLowQuality}
              />
            }
          />
          <Route
            path="compare"
            element={<ComparePage allApps={allApps} excludeLowQuality={excludeLowQuality} />}
          />
          <Route path="try-it" element={<TryItPage />} />
          <Route path="model-accuracy" element={<ModelAccuracyPage />} />
          <Route path="limitations" element={<LimitationsPage />} />
          <Route
            path="upload"
            element={
              <UploadPage
                onDatasetUpdated={refreshAppList}
                onNavigate={handleNavigateById}
              />
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/app/*" element={<DashboardShell />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
