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
    <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card">
      <h3 className="mb-3 text-sm font-bold text-stone-900">{title}</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[260px] text-center text-xs tabular-nums">
          <thead>
            <tr className="border-b border-stone-200 text-stone-500">
              <th className="py-2 pr-2 text-left">Actual \ Pred</th>
              {labels.map((lbl) => (
                <th key={lbl} className="py-2 px-1.5 capitalize">
                  {lbl.slice(0, 3)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {matrix.map((row, rIdx) => (
              <tr key={labels[rIdx]}>
                <td className="py-2.5 pr-2 text-left font-semibold capitalize text-stone-700">
                  {labels[rIdx]}
                </td>
                {row.map((val, cIdx) => {
                  const isDiag = rIdx === cIdx;
                  return (
                    <td
                      key={cIdx}
                      className={`py-2.5 px-1.5 font-mono font-bold ${
                        isDiag ? "bg-[#9FED72]/45 text-stone-900 rounded" : "text-stone-600"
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
    </div>
  );
}

export default function ModelAccuracyPage() {
  const cachedEval = api.peekModelEvaluation();
  const cachedMismatches = api.peekMismatches();
  const [data, setData] = useState(cachedEval);
  const [mismatchData, setMismatchData] = useState(cachedMismatches);
  const [loading, setLoading] = useState(!(cachedEval && cachedMismatches));
  const [error, setError] = useState("");
  const [modelFilter, setModelFilter] = useState("all");
  const [errorFilter, setErrorFilter] = useState("all");

  const fetchEval = async (refresh = false) => {
    if (!refresh && api.peekModelEvaluation() && api.peekMismatches()) {
      setData(api.peekModelEvaluation());
      setMismatchData(api.peekMismatches());
      setLoading(false);
      return;
    }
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

  const latestJson = data.latest_evaluation_json || null;
  const lockedModels = latestJson?.locked_test?.models || null;
  const overallModels = latestJson?.overall?.models || null;
  const activeFoodMetrics =
    latestJson?.overall?.food_delivery_metrics || data.food_delivery_metrics || null;

  // Prefer the latest evaluation JSON for displayed benchmark numbers (never hardcoded)
  const vaderCardMetrics = overallModels?.vader
    ? {
        accuracy: overallModels.vader.accuracy,
        precision: overallModels.vader.macro_precision,
        recall: overallModels.vader.macro_recall,
        f1: overallModels.vader.macro_f1,
        confusion_matrix: overallModels.vader.confusion_matrix,
        labels_order: overallModels.vader.labels_order,
      }
    : data.vader;

  const hfCardMetrics = overallModels?.huggingface
    ? {
        accuracy: overallModels.huggingface.accuracy,
        precision: overallModels.huggingface.macro_precision,
        recall: overallModels.huggingface.macro_recall,
        f1: overallModels.huggingface.macro_f1,
        confusion_matrix: overallModels.huggingface.confusion_matrix,
        labels_order: overallModels.huggingface.labels_order,
      }
    : data.huggingface;

  const ensembleCardMetrics =
    lockedModels?.ensemble && lockedModels.ensemble.status !== "pending_stage_2"
      ? lockedModels.ensemble
      : overallModels?.ensemble && overallModels.ensemble.status !== "pending_stage_2"
      ? overallModels.ensemble
      : null;

  const chartData = [
    {
      metric: "Acc",
      VADER: Number((vaderCardMetrics.accuracy * 100).toFixed(1)),
      "Hugging Face": Number((hfCardMetrics.accuracy * 100).toFixed(1)),
      ...(ensembleCardMetrics ? { Ensemble: Number((ensembleCardMetrics.accuracy * 100).toFixed(1)) } : {}),
    },
    {
      metric: "Prec",
      VADER: Number((vaderCardMetrics.precision * 100).toFixed(1)),
      "Hugging Face": Number((hfCardMetrics.precision * 100).toFixed(1)),
      ...(ensembleCardMetrics ? { Ensemble: Number((ensembleCardMetrics.macro_precision * 100).toFixed(1)) } : {}),
    },
    {
      metric: "Recall",
      VADER: Number((vaderCardMetrics.recall * 100).toFixed(1)),
      "Hugging Face": Number((hfCardMetrics.recall * 100).toFixed(1)),
      ...(ensembleCardMetrics ? { Ensemble: Number((ensembleCardMetrics.macro_recall * 100).toFixed(1)) } : {}),
    },
    {
      metric: "F1",
      VADER: Number((vaderCardMetrics.f1 * 100).toFixed(1)),
      "Hugging Face": Number((hfCardMetrics.f1 * 100).toFixed(1)),
      ...(ensembleCardMetrics ? { Ensemble: Number((ensembleCardMetrics.macro_f1 * 100).toFixed(1)) } : {}),
    },
  ];

  const allFailures = [
    ...(modelFilter === "hf" ? [] : data.vader_failures),
    ...(modelFilter === "vader" ? [] : data.huggingface_failures),
  ].filter((item) => errorFilter === "all" || item.error_type === errorFilter);

  return (
    <div className="space-y-5 md:space-y-6">
      <section className="relative overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-card">
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-[#68d332] via-[#FFA97B] to-[#E00000]"
        />
        <div className="flex flex-col justify-between gap-3 p-5 md:p-6 md:flex-row md:items-center">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 lg:text-3xl">
              Model Accuracy: VADER vs Hugging Face
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              <strong className="tabular-nums text-[#153B24]">{data.evaluated_count}</strong> reviews from{" "}
              <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs">data/labeled_sample.csv</code>
            </p>
          </div>
          <button
            onClick={() => fetchEval(true)}
            className="smooth-btn inline-flex min-h-[44px] md:min-h-[38px] items-center justify-center gap-1.5 self-start rounded-xl border border-[#79d147]/80 bg-[#F2FDE9] px-4 py-2 text-xs font-semibold text-[#153B24] hover:bg-[#9FED72]/45"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#226B06]" />
            Re-check
          </button>
        </div>
      </section>

      {/* Compact Source Note */}
      <div
        className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
          data.evaluation_source === "human_labels"
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : "border-amber-200 bg-amber-50 text-amber-900"
        }`}
      >
        <Info className="h-4 w-4 shrink-0" />
        <span>
          <strong>
            {data.evaluation_source === "human_labels"
              ? "Manual Human Labels"
              : "Star-Rating Proxy"}:
          </strong>{" "}
          {data.source_note}
        </span>
      </div>

      {/* Metrics Summary + Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[
            { name: "VADER (Baseline)", m: vaderCardMetrics },
            { name: "Hugging Face", m: hfCardMetrics },
            ...(ensembleCardMetrics
              ? [
                  {
                    name: `Calibrated Ensemble (Locked Test n=${ensembleCardMetrics.count})`,
                    m: {
                      accuracy: ensembleCardMetrics.accuracy,
                      precision: ensembleCardMetrics.macro_precision,
                      recall: ensembleCardMetrics.macro_recall,
                      f1: ensembleCardMetrics.macro_f1,
                    },
                  },
                ]
              : []),
          ].map((card) => (
            <div
              key={card.name}
              className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card space-y-3"
            >
              <h2 className="text-sm font-bold text-stone-900">{card.name}</h2>
              <div className="space-y-2 text-sm md:text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-stone-500">Accuracy</span>
                  <strong className="font-mono text-stone-900">{(card.m.accuracy * 100).toFixed(1)}%</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Macro Precision</span>
                  <strong className="font-mono text-stone-900">{(card.m.precision * 100).toFixed(1)}%</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Macro Recall</span>
                  <strong className="font-mono text-stone-900">{(card.m.recall * 100).toFixed(1)}%</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Macro F1</span>
                  <strong className="font-mono text-[#E00000]">{(card.m.f1 * 100).toFixed(1)}%</strong>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card">
          <h2 className="mb-3 text-sm font-bold text-stone-900">
            Metric Comparison (%)
          </h2>
          <div className="h-[240px] md:h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 5, right: 10, left: -12, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis dataKey="metric" tick={{ fontSize: 11, fill: "#44403c" }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#78716c" }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="VADER" fill="#FFA97B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Hugging Face" fill="#E00000" radius={[4, 4, 0, 0]} />
                {ensembleCardMetrics && <Bar dataKey="Ensemble" fill="#153B24" radius={[4, 4, 0, 0]} />}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Step 8: Aspect Detection, Aspect Sentiment & Responsible-Party Accuracy */}
      {activeFoodMetrics && (
        <section className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Food Delivery Aspect & Responsibility Accuracy
              </h2>
              <p className="text-xs text-stone-500">
                Measured from latest evaluation JSON ({latestJson?.timestamp_utc ? new Date(latestJson.timestamp_utc).toLocaleDateString() : "live run"}).
              </p>
            </div>
            {latestJson?.dataset && (
              <span className="rounded-full bg-[#FFECCB] px-3 py-1 text-xs font-bold text-[#8A0000]">
                n = {latestJson.dataset.total_rows} labeled reviews
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 text-xs tabular-nums">
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
              <div className="text-stone-500">Aspect Detection Precision</div>
              <div className="mt-1 font-mono text-lg font-extrabold text-stone-900">
                {(activeFoodMetrics.aspect_detection.precision * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-stone-500">
                n = {activeFoodMetrics.aspect_detection.evaluated_rows}
              </div>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
              <div className="text-stone-500">Aspect Detection Recall</div>
              <div className="mt-1 font-mono text-lg font-extrabold text-stone-900">
                {(activeFoodMetrics.aspect_detection.recall * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-stone-500">
                F1 = {(activeFoodMetrics.aspect_detection.f1 * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
              <div className="text-stone-500">Aspect-Sentiment Accuracy</div>
              <div className="mt-1 font-mono text-lg font-extrabold text-emerald-700">
                {activeFoodMetrics.aspect_sentiment.accuracy !== null
                  ? `${(activeFoodMetrics.aspect_sentiment.accuracy * 100).toFixed(1)}%`
                  : "N/A"}
              </div>
              <div className="text-[11px] text-stone-500">
                {activeFoodMetrics.aspect_sentiment.correct}/{activeFoodMetrics.aspect_sentiment.matched_count} matched
              </div>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
              <div className="text-stone-500">Responsible-Party Accuracy</div>
              <div className="mt-1 font-mono text-lg font-extrabold text-[#153B24]">
                {activeFoodMetrics.responsible_party.accuracy !== null
                  ? `${(activeFoodMetrics.responsible_party.accuracy * 100).toFixed(1)}%`
                  : "N/A"}
              </div>
              <div className="text-[11px] text-stone-500">
                {activeFoodMetrics.responsible_party.correct}/{activeFoodMetrics.responsible_party.matched_count} matched
              </div>
            </div>
          </div>

          {activeFoodMetrics.language_split && Object.keys(activeFoodMetrics.language_split).length > 0 && (
            <div className="overflow-x-auto pt-1">
              <table className="w-full min-w-[500px] text-left text-xs tabular-nums">
                <thead className="bg-stone-50/80">
                  <tr className="border-b border-stone-200 text-stone-500 uppercase">
                    <th className="py-2 pr-3">Language</th>
                    <th className="py-2 px-2">Samples</th>
                    <th className="py-2 px-2">VADER Acc</th>
                    <th className="py-2 px-2">HF Acc</th>
                    <th className="py-2 px-2">Ensemble Acc</th>
                    <th className="py-2 px-2">Multilingual Acc</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {Object.entries(activeFoodMetrics.language_split).map(([lang, s]) => (
                    <tr key={lang}>
                      <td className="py-2 pr-3 font-semibold capitalize text-stone-800">{lang}</td>
                      <td className="py-2 px-2 font-mono text-stone-600">n = {s.count}</td>
                      <td className="py-2 px-2 font-mono">{s.vader_accuracy !== null ? `${(s.vader_accuracy * 100).toFixed(1)}%` : "—"}</td>
                      <td className="py-2 px-2 font-mono text-[#B80000]">{s.huggingface_accuracy !== null ? `${(s.huggingface_accuracy * 100).toFixed(1)}%` : "—"}</td>
                      <td className="py-2 px-2 font-mono font-bold text-[#153B24]">{s.ensemble_accuracy !== null ? `${(s.ensemble_accuracy * 100).toFixed(1)}%` : "—"}</td>
                      <td className="py-2 px-2 font-mono text-emerald-700">{s.multilingual_accuracy !== null ? `${(s.multilingual_accuracy * 100).toFixed(1)}%` : "N/A"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Confusion Matrices */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <ConfusionMatrixTable
          title="VADER Confusion Matrix"
          matrix={vaderCardMetrics.confusion_matrix}
          labels={vaderCardMetrics.labels_order}
        />
        <ConfusionMatrixTable
          title="Hugging Face Confusion Matrix"
          matrix={hfCardMetrics.confusion_matrix}
          labels={hfCardMetrics.labels_order}
        />
      </div>

      {/* English vs Hinglish Comparison */}
      {data.language_comparison && (
        <section className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card space-y-4">
          <div>
            <h2 className="text-base font-bold text-stone-900">
              English vs Hinglish / Hindi Accuracy
            </h2>
            <p className="mt-0.5 text-xs text-stone-600">
              Comparing VADER, English RoBERTa, and multilingual{" "}
              <code className="font-mono">{data.language_comparison.multilingual_model}</code>.
            </p>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 font-medium">
            {data.language_comparison.finding}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs tabular-nums">
              <thead className="bg-stone-50/70">
                <tr className="border-b border-stone-200 text-stone-500 uppercase">
                  <th className="py-2 pr-3">Language Group</th>
                  <th className="py-2 px-2">Sample Size (n)</th>
                  <th className="py-2 px-2">VADER</th>
                  <th className="py-2 px-2">English RoBERTa</th>
                  <th className="py-2 px-2">Multilingual XLM-RoBERTa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {[...(data.language_comparison.rows || []), ...(data.language_comparison.sub_language_rows || [])].map((row) => (
                  <tr key={row.language}>
                    <td className="py-2.5 pr-3 font-semibold text-stone-800">{row.language}</td>
                    <td className="py-2.5 px-2 font-mono text-stone-600">n = {row.count}</td>
                    <td className="py-2.5 px-2 font-mono font-semibold text-stone-700">
                      {(row.vader_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2 font-mono font-semibold text-[#B80000]">
                      {(row.english_hf_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2 font-mono font-semibold text-emerald-700">
                      {row.multilingual_hf_accuracy === null
                        ? "N/A (English baseline)"
                        : `${(row.multilingual_hf_accuracy * 100).toFixed(1)}% (n = ${row.count})`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Failure Examples */}
      <section className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card space-y-4">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div>
            <h2 className="text-base font-bold text-stone-900">
              Where Each Model Got It Wrong (Error Analysis)
            </h2>
            <p className="text-xs text-stone-500">
              Failure examples tagged by NLP challenge: sarcasm, negation, and mixed opinion.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
              className="min-h-[44px] md:min-h-[36px] rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-800"
            >
              <option value="all">Both Models</option>
              <option value="vader">VADER Only</option>
              <option value="hf">Hugging Face Only</option>
            </select>
            <select
              value={errorFilter}
              onChange={(e) => setErrorFilter(e.target.value)}
              className="min-h-[44px] md:min-h-[36px] rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-800"
            >
              <option value="all">All Error Types</option>
              <option value="sarcasm">Sarcasm</option>
              <option value="negation">Negation</option>
              <option value="mixed opinion">Mixed Opinion</option>
            </select>
          </div>
        </div>

        {allFailures.length === 0 ? (
          <p className="text-sm text-stone-500">
            No failure examples match the selected filter.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {allFailures.map((ex, idx) => (
              <div
                key={`${ex.model}-${idx}`}
                className="rounded-xl border border-stone-200 bg-stone-50/80 p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-stone-800">
                    {ex.model} · {ex.app_name}
                  </span>
                  <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-purple-800">
                    {ex.error_type}
                  </span>
                </div>
                <p className="text-sm md:text-xs text-stone-700">{ex.review_text}</p>
                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  <span className="inline-flex items-center gap-1 text-stone-500">
                    Expected: <SentimentPill label={ex.true_label} />
                  </span>
                  <span className="inline-flex items-center gap-1 text-stone-500">
                    Predicted: <SentimentPill label={ex.predicted_label} />
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Rating vs Text Mismatch Table */}
      {mismatchData && (
        <section className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card space-y-4">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Suspicious or Mislabeled Reviews (Rating vs Text Mismatch)
              </h2>
              <p className="text-xs text-stone-600">{mismatchData.reliability_summary}</p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0 text-xs tabular-nums">
              <span className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 font-semibold text-stone-700">
                Exact Agreement: {mismatchData.exact_agreement_pct}%
              </span>
              <span className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-800">
                Strong Disagreements: {mismatchData.strong_mismatch_count} ({mismatchData.strong_mismatch_pct}%)
              </span>
            </div>
          </div>

          {mismatchData.mismatches.length === 0 ? (
            <p className="text-xs text-stone-500">
              No strong rating-vs-text mismatches found in this dataset.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500 uppercase">
                    <th className="py-2 pr-3">App</th>
                    <th className="py-2 px-2">Star Rating</th>
                    <th className="py-2 px-2">Predicted</th>
                    <th className="py-2 px-2">Mismatch Type</th>
                    <th className="py-2 pl-2">Review Text</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {mismatchData.mismatches.slice(0, 20).map((m) => (
                    <tr key={m.id} className="hover:bg-stone-50/70">
                      <td className="py-2.5 pr-3 font-semibold text-stone-800 whitespace-nowrap">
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
                      <td className="py-2.5 pl-2 text-stone-700">{m.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
