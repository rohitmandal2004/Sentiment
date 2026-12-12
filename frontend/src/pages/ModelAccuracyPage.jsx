import React, { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Info, RefreshCw } from "lucide-react";
import { api } from "../api/client";
import { ErrorBanner, LoadingState, SentimentPill } from "../components/CommonUI";

function ConfusionMatrixTable({ title, matrix, labels }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm overflow-x-auto">
      <h3 className="mb-3 text-sm font-bold text-slate-900">{title}</h3>
      <table className="w-full text-center text-xs">
        <thead>
          <tr className="border-b border-slate-200 text-slate-500">
            <th className="py-2 text-left">Actual \ Predicted</th>
            {labels.map((lbl) => (
              <th key={lbl} className="py-2 capitalize">
                {lbl}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {matrix.map((row, rIdx) => (
            <tr key={labels[rIdx]}>
              <td className="py-2.5 text-left font-semibold capitalize text-slate-700">
                {labels[rIdx]}
              </td>
              {row.map((val, cIdx) => {
                const isDiag = rIdx === cIdx;
                return (
                  <td
                    key={cIdx}
                    className={`py-2.5 font-bold ${
                      isDiag ? "bg-emerald-50 text-emerald-800" : "text-slate-600"
                    }`}
                  >
                    {val}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ModelAccuracyPage() {
  const [data, setData] = useState(null);
  const [mismatchData, setMismatchData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modelFilter, setModelFilter] = useState("all");
  const [errorFilter, setErrorFilter] = useState("all");

  const fetchEval = async (refresh = false) => {
    setLoading(true);
    setError("");
    try {
      const [res, mm] = await Promise.all([
        api.getModelEvaluation(refresh),
        api.getMismatches(),
      ]);
      setData(res);
      setMismatchData(mm);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEval(false);
  }, []);

  if (loading) return <LoadingState message="Running VADER vs Hugging Face evaluation..." />;
  if (error) return <ErrorBanner error={error} onRetry={() => fetchEval(false)} />;
  if (!data) return null;

  const chartData = [
    {
      metric: "Accuracy",
      VADER: Number((data.vader.accuracy * 100).toFixed(1)),
      "Hugging Face": Number((data.huggingface.accuracy * 100).toFixed(1)),
    },
    {
      metric: "Precision",
      VADER: Number((data.vader.precision * 100).toFixed(1)),
      "Hugging Face": Number((data.huggingface.precision * 100).toFixed(1)),
    },
    {
      metric: "Recall",
      VADER: Number((data.vader.recall * 100).toFixed(1)),
      "Hugging Face": Number((data.huggingface.recall * 100).toFixed(1)),
    },
    {
      metric: "F1 Score",
      VADER: Number((data.vader.f1 * 100).toFixed(1)),
      "Hugging Face": Number((data.huggingface.f1 * 100).toFixed(1)),
    },
  ];

  const allFailures = [
    ...(modelFilter === "hf" ? [] : data.vader_failures),
    ...(modelFilter === "vader" ? [] : data.huggingface_failures),
  ].filter((item) => errorFilter === "all" || item.error_type === errorFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-stone-200/90 bg-white p-6 shadow-card md:flex-row md:items-center">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-teal-700">
            Benchmark &amp; Error Analysis
          </span>
          <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-stone-900 sm:text-3xl">
            Model Accuracy: VADER vs Hugging Face
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Evaluated on <strong className="tabular-nums">{data.evaluated_count}</strong> reviews from{" "}
            <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs">data/labeled_sample.csv</code>.
          </p>
        </div>
        <button
          onClick={() => fetchEval(true)}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 active:scale-[0.98]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Re-check labeled_sample.csv
        </button>
      </div>

      {/* Source Banner */}
      <div
        className={`flex items-start gap-2.5 rounded-xl border p-4 text-xs ${
          data.evaluation_source === "human_labels"
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : "border-amber-200 bg-amber-50 text-amber-900"
        }`}
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <strong>
            {data.evaluation_source === "human_labels"
              ? "Using Manual Human Labels"
              : "Using Approximate Star-Rating Proxy (human_label is empty)"}
          </strong>
          <p className="mt-0.5">{data.source_note}</p>
        </div>
      </div>

      {/* Metrics Summary + Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="grid grid-cols-2 gap-4">
          {[
            { name: "VADER (Baseline)", m: data.vader, color: "slate" },
            { name: "Hugging Face", m: data.huggingface, color: "indigo" },
          ].map((card) => (
            <div
              key={card.name}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <h2 className="text-sm font-bold text-slate-900">{card.name}</h2>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Accuracy</span>
                  <strong className="text-slate-900">{(card.m.accuracy * 100).toFixed(1)}%</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Macro Precision</span>
                  <strong className="text-slate-900">{(card.m.precision * 100).toFixed(1)}%</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Macro Recall</span>
                  <strong className="text-slate-900">{(card.m.recall * 100).toFixed(1)}%</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Macro F1</span>
                  <strong className="text-indigo-700">{(card.m.f1 * 100).toFixed(1)}%</strong>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold text-slate-900">
            Metric Comparison (%)
          </h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="VADER" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Hugging Face" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Confusion Matrices */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <ConfusionMatrixTable
          title="VADER Confusion Matrix"
          matrix={data.vader.confusion_matrix}
          labels={data.vader.labels_order}
        />
        <ConfusionMatrixTable
          title="Hugging Face Confusion Matrix"
          matrix={data.huggingface.confusion_matrix}
          labels={data.huggingface.labels_order}
        />
      </div>

      {/* English vs Hinglish Comparison */}
      {data.language_comparison && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 overflow-x-auto">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              English vs Hinglish / Hindi Accuracy
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Comparing VADER, the English RoBERTa model, and multilingual{" "}
              <code>{data.language_comparison.multilingual_model}</code>.
            </p>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 font-medium">
            {data.language_comparison.finding}
          </div>

          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-2 pr-3">Language Group</th>
                <th className="py-2 px-2">Reviews</th>
                <th className="py-2 px-2">VADER Accuracy</th>
                <th className="py-2 px-2">English RoBERTa</th>
                <th className="py-2 px-2">Multilingual XLM-RoBERTa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.language_comparison.rows.map((row) => (
                <tr key={row.language}>
                  <td className="py-2.5 pr-3 font-semibold text-slate-800">{row.language}</td>
                  <td className="py-2.5 px-2 text-slate-600">{row.count}</td>
                  <td className="py-2.5 px-2 font-semibold text-slate-700">
                    {(row.vader_accuracy * 100).toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-2 font-semibold text-indigo-700">
                    {(row.english_hf_accuracy * 100).toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-2 font-semibold text-emerald-700">
                    {row.multilingual_hf_accuracy === null
                      ? "N/A (English baseline)"
                      : `${(row.multilingual_hf_accuracy * 100).toFixed(1)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Failure Examples */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Where Each Model Got It Wrong (Error Analysis)
            </h2>
            <p className="text-xs text-slate-500">
              Failure examples tagged by NLP challenge: sarcasm, negation, and mixed opinion.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium"
            >
              <option value="all">Both Models</option>
              <option value="vader">VADER Only</option>
              <option value="hf">Hugging Face Only</option>
            </select>
            <select
              value={errorFilter}
              onChange={(e) => setErrorFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium"
            >
              <option value="all">All Error Types</option>
              <option value="sarcasm">Sarcasm</option>
              <option value="negation">Negation</option>
              <option value="mixed opinion">Mixed Opinion</option>
            </select>
          </div>
        </div>

        {allFailures.length === 0 ? (
          <p className="text-sm text-slate-500">
            No failure examples match the selected filter.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {allFailures.map((ex, idx) => (
              <div
                key={`${ex.model}-${idx}`}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    {ex.model} · {ex.app_name}
                  </span>
                  <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-purple-800">
                    {ex.error_type}
                  </span>
                </div>
                <p className="text-xs text-slate-700">{ex.review_text}</p>
                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  <span className="text-slate-500">
                    Expected: <SentimentPill label={ex.true_label} />
                  </span>
                  <span className="text-slate-500">
                    Predicted: <SentimentPill label={ex.predicted_label} />
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rating vs Text Mismatch Table */}
      {mismatchData && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Suspicious or Mislabeled Reviews (Rating vs Text Mismatch)
              </h2>
              <p className="text-xs text-slate-600">{mismatchData.reliability_summary}</p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0 text-xs">
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700">
                Exact Agreement: {mismatchData.exact_agreement_pct}%
              </span>
              <span className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-800">
                Strong Disagreements: {mismatchData.strong_mismatch_count} ({mismatchData.strong_mismatch_pct}%)
              </span>
            </div>
          </div>

          {mismatchData.mismatches.length === 0 ? (
            <p className="text-xs text-slate-500">
              No strong rating-vs-text mismatches found in this dataset.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase">
                    <th className="py-2 pr-3">App</th>
                    <th className="py-2 px-2">Star Rating</th>
                    <th className="py-2 px-2">Predicted Sentiment</th>
                    <th className="py-2 px-2">Mismatch Type</th>
                    <th className="py-2 pl-2">Review Text</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mismatchData.mismatches.slice(0, 20).map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-800 whitespace-nowrap">
                        {m.app_name}
                      </td>
                      <td className="py-2.5 px-2 font-bold text-amber-700 whitespace-nowrap">
                        {m.rating} ★
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <SentimentPill label={m.predicted_sentiment} />
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap text-rose-700 font-medium">
                        {m.mismatch_type}
                      </td>
                      <td className="py-2.5 pl-2 text-slate-700">{m.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
