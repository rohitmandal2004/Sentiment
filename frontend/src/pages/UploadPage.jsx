import React, { useEffect, useState } from "react";
import { CheckCircle2, FileSpreadsheet, Loader2, RotateCcw, UploadCloud } from "lucide-react";
import { api } from "../api/client";
import { ErrorBanner } from "../components/CommonUI";

const MAX_FILE_MB = 10;

export default function UploadPage({ onDatasetUpdated, onNavigate }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [job, setJob] = useState(null);
  const [error, setError] = useState("");
  const [resetting, setResetting] = useState(false);

  const handleFileChange = async (e) => {
    const chosen = e.target.files?.[0];
    setError("");
    setPreview(null);
    setJob(null);

    if (!chosen) {
      setFile(null);
      return;
    }
    if (!chosen.name.toLowerCase().endsWith(".csv")) {
      setError("Please select a .csv file.");
      setFile(null);
      return;
    }
    if (chosen.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`File exceeds ${MAX_FILE_MB} MB size limit.`);
      setFile(null);
      return;
    }

    setFile(chosen);
    setPreviewLoading(true);
    try {
      const res = await api.previewCsv(chosen);
      setPreview(res);
    } catch (err) {
      setError(err.message);
      setFile(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleStartProcessing = async () => {
    if (!file) return;
    setError("");
    try {
      const started = await api.uploadCsv(file);
      setJob(started);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    if (!job || job.status !== "processing") return;
    const timer = setInterval(async () => {
      try {
        const status = await api.getUploadStatus(job.job_id);
        setJob(status);
        if (status.status === "completed") {
          clearInterval(timer);
          onDatasetUpdated?.();
        } else if (status.status === "failed") {
          clearInterval(timer);
          setError(status.error || status.message || "Upload processing failed.");
        }
      } catch (err) {
        clearInterval(timer);
        setError(err.message);
      }
    }, 800);
    return () => clearInterval(timer);
  }, [job?.job_id, job?.status]);

  const handleResetSample = async () => {
    setResetting(true);
    setError("");
    try {
      await api.resetSampleData();
      setFile(null);
      setPreview(null);
      setJob(null);
      await onDatasetUpdated?.();
      onNavigate?.("overview");
    } catch (err) {
      setError(err.message);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:flex-row md:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Upload Custom Review CSV
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload any CSV with <code>app_name</code> (or <code>product_name</code>) and{" "}
            <code>review_text</code>. Optional columns: <code>rating</code> (1–5) and <code>date</code>.
          </p>
        </div>

        <button
          onClick={handleResetSample}
          disabled={resetting || job?.status === "processing"}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {resetting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
          Restore Sample Dataset
        </button>
      </div>

      {/* File Drop / Picker */}
      <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center shadow-sm">
        <UploadCloud className="mx-auto h-10 w-10 text-indigo-500" />
        <p className="mt-2 text-sm font-semibold text-slate-800">
          Choose a CSV file (max {MAX_FILE_MB} MB)
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Columns: <code>app_name</code> or <code>product_name</code>, <code>review_text</code>,{" "}
          <code>rating</code> (optional), <code>date</code> (optional)
        </p>
        <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
          <FileSpreadsheet className="h-4 w-4" />
          Select CSV File
          <input type="file" accept=".csv" onChange={handleFileChange} className="hidden" />
        </label>
        {file && (
          <p className="mt-2 text-xs font-medium text-slate-700">
            Selected: <strong>{file.name}</strong> ({(file.size / 1024).toFixed(1)} KB)
          </p>
        )}
      </div>

      {previewLoading && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          Validating CSV columns and loading preview...
        </div>
      )}

      {error && <ErrorBanner error={error} />}

      {/* 10-Row Preview */}
      {preview && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Preview (First 10 of {preview.total_rows} rows)
              </h2>
              <p className="text-xs text-slate-500">
                Detected apps/products: <strong>{preview.apps_detected.join(", ")}</strong>
              </p>
            </div>
            <button
              onClick={handleStartProcessing}
              disabled={job?.status === "processing"}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {job?.status === "processing" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Processing...
                </>
              ) : (
                "Run Full NLP Pipeline"
              )}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-2 pr-3">app_name</th>
                  <th className="py-2 pr-3">review_text</th>
                  <th className="py-2 pr-3">rating</th>
                  <th className="py-2">date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.preview_rows.map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-2 pr-3 font-semibold text-slate-800 whitespace-nowrap">
                      {row.app_name}
                    </td>
                    <td className="py-2 pr-3 text-slate-700 max-w-md truncate">
                      {row.review_text}
                    </td>
                    <td className="py-2 pr-3 text-slate-600">{row.rating}</td>
                    <td className="py-2 text-slate-600 whitespace-nowrap">{row.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Background Progress Bar */}
      {job && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 space-y-3">
          <div className="flex items-center justify-between text-sm font-semibold text-indigo-950">
            <span className="flex items-center gap-2">
              {job.status === "completed" ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              )}
              {job.message}
            </span>
            <span>{job.progress}%</span>
          </div>

          <div className="h-3 w-full overflow-hidden rounded-full bg-indigo-100">
            <div
              className={`h-full transition-all duration-300 ${
                job.status === "completed" ? "bg-emerald-500" : "bg-indigo-600"
              }`}
              style={{ width: `${job.progress}%` }}
            />
          </div>

          {job.status === "completed" && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-emerald-800 font-medium">
                Cleaned and analyzed <strong>{job.cleaned_count}</strong> reviews across{" "}
                <strong>{job.apps_count}</strong> apps.
              </p>
              <button
                onClick={() => onNavigate?.("overview")}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Open Updated Dashboard
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
