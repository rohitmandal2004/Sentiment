import { api } from "../api/client";

export const loadAppDetailPage = () => import("../pages/AppDetailPage");
export const loadComparePage = () => import("../pages/ComparePage");
export const loadModelAccuracyPage = () => import("../pages/ModelAccuracyPage");
export const loadUploadPage = () => import("../pages/UploadPage");

/**
 * Preload the JS bundle and warm the API cache for a dashboard route.
 * Safe to call repeatedly; `api` deduplicates in-flight requests and caches responses.
 */
export function prefetchRoute(
  path,
  { excludeLowQuality = false, allApps = [], selectedApp = "" } = {}
) {
  if (path === "/app") {
    api.getApps(excludeLowQuality).catch(() => {});
    api.getRanking(excludeLowQuality).catch(() => {});
    return;
  }

  if (path === "/app/ranking") {
    api.getRanking(excludeLowQuality).catch(() => {});
    return;
  }

  if (path === "/app/compare") {
    loadComparePage().catch(() => {});
    if (allApps.length >= 2) {
      api.compareApps(allApps.slice(0, 2), excludeLowQuality).catch(() => {});
    }
    return;
  }

  if (path.startsWith("/app/apps")) {
    loadAppDetailPage().catch(() => {});
    const targetApp = selectedApp || allApps[0];
    if (targetApp) {
      api.getAppDetail(targetApp, excludeLowQuality).catch(() => {});
    }
    return;
  }

  if (path === "/app/model-accuracy") {
    loadModelAccuracyPage().catch(() => {});
    api.getModelEvaluation(false).catch(() => {});
    api.getMismatches().catch(() => {});
    return;
  }

  if (path === "/app/upload") {
    loadUploadPage().catch(() => {});
  }
}

/**
 * Warm lazy route chunks and core data during browser idle time so switching
 * tabs feels instantaneous.
 */
export function scheduleDashboardPrefetch(opts) {
  const run = () => {
    loadComparePage().catch(() => {});
    loadAppDetailPage().catch(() => {});
    loadModelAccuracyPage().catch(() => {});
    loadUploadPage().catch(() => {});
    prefetchRoute("/app/ranking", opts);
    prefetchRoute("/app/compare", opts);
    prefetchRoute("/app/apps", opts);
  };

  if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 1200 });
    return () => window.cancelIdleCallback?.(id);
  }
  const timer = setTimeout(run, 350);
  return () => clearTimeout(timer);
}
