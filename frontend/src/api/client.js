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
  getApps: () => request("/apps"),
  getAppDetail: (name) => request(`/apps/${encodeURIComponent(name)}`),
  getRanking: () => request("/ranking"),
  compareApps: (appNames) => {
    const params = new URLSearchParams();
    appNames.forEach((name) => params.append("apps", name));
    return request(`/compare?${params.toString()}`);
  },
  getModelEvaluation: (refresh = false) =>
    request(`/model-evaluation${refresh ? "?refresh=true" : ""}`),
  analyzeReview: (reviewText) =>
    request("/analyze", {
      method: "POST",
      body: JSON.stringify({ review_text: reviewText }),
    }),
};
