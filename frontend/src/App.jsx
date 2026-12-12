import React, { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api } from "./api/client";
import Layout from "./components/Layout";
import OverviewPage from "./pages/OverviewPage";
import RankingPage from "./pages/RankingPage";
import AppDetailPage from "./pages/AppDetailPage";
import ComparePage from "./pages/ComparePage";
import TryItPage from "./pages/TryItPage";
import ModelAccuracyPage from "./pages/ModelAccuracyPage";
import LimitationsPage from "./pages/LimitationsPage";
import UploadPage from "./pages/UploadPage";

function AppShell() {
  const [selectedApp, setSelectedApp] = useState("Swiggy");
  const [allApps, setAllApps] = useState([]);
  const [isSampleData, setIsSampleData] = useState(false);
  const [excludeLowQuality, setExcludeLowQuality] = useState(false);
  const [lowQualityCount, setLowQualityCount] = useState(0);
  const navigate = useNavigate();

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
    navigate(`/apps/${encodeURIComponent(appName)}`);
  };

  const handleNavigateById = (target) => {
    const map = {
      overview: "/",
      home: "/",
      ranking: "/ranking",
      detail: "/apps",
      compare: "/compare",
      "try-it": "/try-it",
      accuracy: "/accuracy",
      limitations: "/limitations",
      upload: "/upload",
    };
    navigate(map[target] || target);
  };

  return (
    <Layout
      isSampleData={isSampleData}
      excludeLowQuality={excludeLowQuality}
      onToggleLowQuality={setExcludeLowQuality}
      lowQualityCount={lowQualityCount}
    >
      <Routes>
        <Route
          path="/"
          element={
            <OverviewPage
              onSelectApp={handleSelectApp}
              onNavigate={handleNavigateById}
              excludeLowQuality={excludeLowQuality}
            />
          }
        />
        <Route
          path="/ranking"
          element={
            <RankingPage
              onSelectApp={handleSelectApp}
              excludeLowQuality={excludeLowQuality}
            />
          }
        />
        <Route
          path="/apps"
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
          path="/apps/:name"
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
          path="/compare"
          element={<ComparePage allApps={allApps} excludeLowQuality={excludeLowQuality} />}
        />
        <Route path="/try-it" element={<TryItPage />} />
        <Route path="/accuracy" element={<ModelAccuracyPage />} />
        <Route path="/limitations" element={<LimitationsPage />} />
        <Route
          path="/upload"
          element={
            <UploadPage
              onDatasetUpdated={refreshAppList}
              onNavigate={handleNavigateById}
            />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
