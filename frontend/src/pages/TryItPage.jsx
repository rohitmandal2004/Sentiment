import React, { useState } from "react";
import { Loader2, Send, Sparkles } from "lucide-react";
import { api } from "../api/client";
import { ErrorBanner, SentimentPill } from "../components/CommonUI";

const EXAMPLE_REVIEWS = [
  {
    label: "Mixed Opinion",
    text: "Food was hot and delicious, but the delivery rider arrived 40 minutes late and support never replied.",
  },
  {
    label: "Sarcasm",
    text: "Oh great, ice cold noodles after waiting 90 minutes, truly five star service!",
  },
  {
    label: "Negation",
    text: "The delivery was not bad at all and the app did not crash during payment.",
  },
  {
    label: "Hinglish",
    text: "Khana bahut tasty aur garam tha, lekin delivery rider thoda late aaya yaar.",
  },
];

export default function TryItPage() {
  const [text, setText] = useState(EXAMPLE_REVIEWS[0].text);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleAnalyze = async (e) => {
    e?.preventDefault();
    if (!text.trim() || text.trim().length < 3) {
      setError("Please enter at least 3 characters of review text.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await api.analyzeReview(text);
      setResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-widest text-teal-700">
          Interactive Inference
        </span>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-stone-900 sm:text-3xl">
          Try It: Live Review Analyzer
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-stone-600">
          Type any customer review below to compare Hugging Face RoBERTa, DistilRoBERTa Emotions,
          VADER, and per-feature sentiment detection.
        </p>
      </div>

      {/* Input Card */}
      <form
        onSubmit={handleAnalyze}
        className="rounded-2xl border border-stone-200/90 bg-white p-6 shadow-card space-y-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-stone-500">Quick examples:</span>
          {EXAMPLE_REVIEWS.map((ex) => (
            <button
              type="button"
              key={ex.label}
              onClick={() => setText(ex.text)}
              className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-teal-50 hover:border-teal-200 hover:text-teal-800 active:scale-[0.98]"
            >
              {ex.label}
            </button>
          ))}
        </div>

        <textarea
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type or paste a food delivery review..."
          className="w-full rounded-xl border border-stone-300 bg-stone-50/40 p-4 text-sm text-stone-900 transition focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono text-xs tabular-nums text-stone-500">
            {text.trim().length} characters
          </span>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 active:scale-[0.98] disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analyzing...
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                Analyze Review
              </>
            )}
          </button>
        </div>
      </form>

      {error && <ErrorBanner error={error} />}

      {/* Output */}
      {result && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1 font-semibold text-slate-700">
              Detected Language:{" "}
              <span className="capitalize text-indigo-700">{result.language_detected || "english"}</span>
            </span>
            {result.multilingual_sentiment && (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">
                Multilingual XLM-RoBERTa: {result.multilingual_sentiment.sentiment} (
                {(result.multilingual_sentiment.confidence * 100).toFixed(1)}%)
              </span>
            )}
          </div>

          {/* Model comparison row */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                  Hugging Face (Main)
                </span>
                <SentimentPill label={result.sentiment} />
              </div>
              <div className="mt-3 flex items-baseline gap-4">
                <div>
                  <div className="text-xs text-slate-500">Confidence</div>
                  <div className="text-2xl font-extrabold text-slate-900">
                    {(result.confidence * 100).toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Signed Score</div>
                  <div className="text-lg font-bold text-slate-700">
                    {result.signed_score >= 0 ? "+" : ""}
                    {result.signed_score}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">Model: {result.model_used}</p>
            </div>

            {result.emotion && (
              <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-purple-600">
                    Emotion Detection
                  </span>
                  <span className="rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-xs font-semibold capitalize text-purple-800">
                    {result.emotion.label}
                  </span>
                </div>
                <div className="mt-3">
                  <div className="text-xs text-slate-500">Top Emotion Confidence</div>
                  <div className="text-2xl font-extrabold text-slate-900">
                    {(result.emotion.confidence * 100).toFixed(1)}%
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  Model: {result.emotion_model_used}
                </p>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  VADER (Baseline Comparison)
                </span>
                <SentimentPill label={result.vader.label} />
              </div>
              <div className="mt-3 flex items-baseline gap-4">
                <div>
                  <div className="text-xs text-slate-500">Compound Score</div>
                  <div className="text-2xl font-extrabold text-slate-900">
                    {result.vader.compound >= 0 ? "+" : ""}
                    {result.vader.compound}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Agreement</div>
                  <div
                    className={`text-sm font-bold ${
                      result.models_agree ? "text-emerald-700" : "text-amber-700"
                    }`}
                  >
                    {result.models_agree ? "Models Agree" : "Models Disagree"}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Breakdown: Pos {result.vader.pos} / Neu {result.vader.neu} / Neg {result.vader.neg}
              </p>
            </div>
          </div>

          {/* Detected Features */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">
                Detected Feature Sentiments (Aspect-Based Analysis)
              </h2>
            </div>

            {result.detected_features.length === 0 ? (
              <p className="text-sm text-slate-500">
                No specific feature keywords detected (delivery, food quality, app experience,
                customer support, or price).
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {result.detected_features.map((feat) => (
                  <div
                    key={feat.feature}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold capitalize text-slate-900">
                        {feat.feature}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {feat.dominant_emotion && (
                          <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-medium capitalize text-purple-800">
                            {feat.dominant_emotion}
                          </span>
                        )}
                        <SentimentPill label={feat.sentiment} />
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600">
                      Clause: <em>“{feat.matched_clauses.join(" / ")}”</em>
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Score: {feat.score >= 0 ? "+" : ""}
                      {feat.score} · Confidence: {(feat.confidence * 100).toFixed(0)}%
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Preprocessed Tokens */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              NLTK Preprocessed Lemmatized Tokens
            </h3>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {result.lemmatized_tokens.length === 0 ? (
                <span className="text-xs text-slate-400">No tokens remaining after stopword removal.</span>
              ) : (
                result.lemmatized_tokens.map((tok, i) => (
                  <span
                    key={`${tok}-${i}`}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-700"
                  >
                    {tok}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
