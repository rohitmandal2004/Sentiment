/**
 * Centralized API client for the AppSense FastAPI backend.
 * By default uses `/api` which Vite proxies to `http://127.0.0.1:8000`, so the
 * dashboard works cleanly on both `localhost:5173` and LAN IPs like `192.168.x.x:5173`.
 */

const RAW_BASE_URL = (import.meta.env?.VITE_API_URL || "/api").trim();
const BASE_URL = RAW_BASE_URL.replace(/\/+$/, "") || "/api";

const _responseCache = new Map();
const _inflightRequests = new Map();

export function clearApiCache() {
  _responseCache.clear();
  _inflightRequests.clear();
}

function peekCache(key) {
  return _responseCache.has(key) ? _responseCache.get(key) : null;
}

async function request(path, options = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      payload?.error?.message ||
      payload?.detail ||
      (Array.isArray(payload?.detail) && payload.detail[0]?.msg) ||
      `Request failed with status ${response.status}`;
    const err = new Error(typeof message === "string" ? message : JSON.stringify(message));
    if (payload?.error?.code) err.code = payload.error.code;
    if (payload?.error?.details) err.details = payload.error.details;
    throw err;
  }

  return payload;
}

function cachedGet(path, { forceRefresh = false } = {}) {
  if (!forceRefresh && _responseCache.has(path)) {
    return Promise.resolve(_responseCache.get(path));
  }
  if (!forceRefresh && _inflightRequests.has(path)) {
    return _inflightRequests.get(path);
  }
  const promise = request(path)
    .then((data) => {
      _responseCache.set(path, data);
      return data;
    })
    .finally(() => {
      _inflightRequests.delete(path);
    });
  _inflightRequests.set(path, promise);
  return promise;
}

function appendCommonFilterParams(params, filters = {}) {
  if (filters.city && filters.city !== "all") params.set("city", filters.city);
  if (filters.orderType && filters.orderType !== "all") params.set("order_type", filters.orderType);
  if (filters.appType && filters.appType !== "all") params.set("app_type", filters.appType);
  if (filters.from) params.set("start_date", filters.from);
  if (filters.to) params.set("end_date", filters.to);
}

function appsPath(excludeLowQuality = false, filters = {}) {
  const params = new URLSearchParams({ exclude_low_quality: excludeLowQuality ? "true" : "false" });
  appendCommonFilterParams(params, filters);
  return `/apps?${params.toString()}`;
}

function appDetailPath(name, excludeLowQuality = false, filters = {}) {
  const params = new URLSearchParams({ exclude_low_quality: excludeLowQuality ? "true" : "false" });
  appendCommonFilterParams(params, filters);
  return `/apps/${encodeURIComponent(name)}?${params.toString()}`;
}

function rankingPath(excludeLowQuality = false, scoreMode = "platform", filters = {}) {
  const params = new URLSearchParams({
    exclude_low_quality: excludeLowQuality ? "true" : "false",
    score_mode: scoreMode || "platform",
  });
  appendCommonFilterParams(params, filters);
  return `/ranking?${params.toString()}`;
}

function comparePath(appNames, excludeLowQuality = false, filters = {}, strictAppType = false) {
  const params = new URLSearchParams();
  appNames.forEach((name) => params.append("apps", name));
  if (excludeLowQuality) params.append("exclude_low_quality", "true");
  if (strictAppType) params.append("strict_app_type", "true");
  appendCommonFilterParams(params, filters);
  return `/compare?${params.toString()}`;
}

function insightsPath(excludeLowQuality = false, appName = "", filters = {}) {
  const params = new URLSearchParams({ exclude_low_quality: excludeLowQuality ? "true" : "false" });
  if (appName) params.set("app_name", appName);
  appendCommonFilterParams(params, filters);
  return `/insights?${params.toString()}`;
}

export const api = {
  peekApps: (excludeLowQuality = false, filters = {}) => peekCache(appsPath(excludeLowQuality, filters)),
  getApps: (excludeLowQuality = false, filters = {}) => cachedGet(appsPath(excludeLowQuality, filters)),

  peekAppDetail: (name, excludeLowQuality = false, filters = {}) =>
    name ? peekCache(appDetailPath(name, excludeLowQuality, filters)) : null,
  getAppDetail: (name, excludeLowQuality = false, filters = {}) =>
    cachedGet(appDetailPath(name, excludeLowQuality, filters)),

  peekRanking: (excludeLowQuality = false, scoreMode = "platform", filters = {}) =>
    peekCache(rankingPath(excludeLowQuality, scoreMode, filters)),
  getRanking: (excludeLowQuality = false, scoreMode = "platform", filters = {}) =>
    cachedGet(rankingPath(excludeLowQuality, scoreMode, filters)),

  peekCompareApps: (appNames, excludeLowQuality = false, filters = {}, strictAppType = false) =>
    appNames?.length >= 2 ? peekCache(comparePath(appNames, excludeLowQuality, filters, strictAppType)) : null,
  compareApps: (appNames, excludeLowQuality = false, filters = {}, strictAppType = false) =>
    cachedGet(comparePath(appNames, excludeLowQuality, filters, strictAppType)),

  getInsights: (excludeLowQuality = false, appName = "", filters = {}) =>
    cachedGet(insightsPath(excludeLowQuality, appName, filters)),

  getQualityReport: (datasetId = "default") =>
    cachedGet(`/datasets/${encodeURIComponent(datasetId)}/quality-report`),

  peekModelEvaluation: () => peekCache("/model-evaluation"),
  getModelEvaluation: (refresh = false) =>
    cachedGet(`/model-evaluation${refresh ? "?refresh=true" : ""}`, {
      forceRefresh: refresh,
    }).then((data) => {
      if (refresh) _responseCache.set("/model-evaluation", data);
      return data;
    }),

  peekMismatches: () => peekCache("/mismatches"),
  getMismatches: () => cachedGet("/mismatches"),

  analyzeReview: (reviewText) =>
    request("/analyze", {
      method: "POST",
      body: JSON.stringify({ review_text: reviewText }),
    }),
  previewCsv: async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`${BASE_URL}/upload-csv/preview`, {
      method: "POST",
      body: formData,
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(payload?.detail || `Preview failed (${res.status})`);
    }
    return payload;
  },
  uploadCsv: async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`${BASE_URL}/upload-csv`, {
      method: "POST",
      body: formData,
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(payload?.detail || `Upload failed (${res.status})`);
    }
    clearApiCache();
    return payload;
  },
  getUploadStatus: (jobId) => request(`/upload-status/${encodeURIComponent(jobId)}`),
  resetSampleData: async () => {
    const res = await request("/reset-sample-data", { method: "POST" });
    clearApiCache();
    return res;
  },
  getExportCsvUrl: (excludeLowQuality = false) =>
    `${BASE_URL}/export/csv?exclude_low_quality=${excludeLowQuality ? "true" : "false"}`,
  getExportPdfUrl: (excludeLowQuality = false) =>
    `${BASE_URL}/export/pdf?exclude_low_quality=${excludeLowQuality ? "true" : "false"}`,
  suggestAspects: (datasetId = "default") =>
    request(`/datasets/${encodeURIComponent(datasetId)}/aspects/suggest`, {
      method: "POST",
    }),
};
