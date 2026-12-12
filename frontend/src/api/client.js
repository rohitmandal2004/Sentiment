/**
 * Centralized API client for the AppSense FastAPI backend.
 * By default uses `/api` which Vite proxies to `http://127.0.0.1:8000`, so the
 * dashboard works cleanly on both `localhost:5173` and LAN IPs like `192.168.x.x:5173`.
 */

const BASE_URL = import.meta.env.VITE_API_URL || "/api";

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
      payload?.detail ||
      (Array.isArray(payload?.detail) && payload.detail[0]?.msg) ||
      `Request failed with status ${response.status}`;
    throw new Error(typeof message === "string" ? message : JSON.stringify(message));
  }

  return payload;
}

export const api = {
  getApps: (excludeLowQuality = false) =>
    request(`/apps?exclude_low_quality=${excludeLowQuality ? "true" : "false"}`),
  getAppDetail: (name, excludeLowQuality = false) =>
    request(`/apps/${encodeURIComponent(name)}?exclude_low_quality=${excludeLowQuality ? "true" : "false"}`),
  getRanking: (excludeLowQuality = false) =>
    request(`/ranking?exclude_low_quality=${excludeLowQuality ? "true" : "false"}`),
  compareApps: (appNames, excludeLowQuality = false) => {
    const params = new URLSearchParams();
    appNames.forEach((name) => params.append("apps", name));
    if (excludeLowQuality) params.append("exclude_low_quality", "true");
    return request(`/compare?${params.toString()}`);
  },
  getModelEvaluation: (refresh = false) =>
    request(`/model-evaluation${refresh ? "?refresh=true" : ""}`),
  getMismatches: () => request("/mismatches"),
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
    return payload;
  },
  getUploadStatus: (jobId) => request(`/upload-status/${encodeURIComponent(jobId)}`),
  resetSampleData: () => request("/reset-sample-data", { method: "POST" }),
  getExportCsvUrl: (excludeLowQuality = false) =>
    `${BASE_URL}/export/csv?exclude_low_quality=${excludeLowQuality ? "true" : "false"}`,
  getExportPdfUrl: (excludeLowQuality = false) =>
    `${BASE_URL}/export/pdf?exclude_low_quality=${excludeLowQuality ? "true" : "false"}`,
};
