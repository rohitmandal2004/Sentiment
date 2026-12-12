import React, { useState } from "react";
import { Loader2, Send, Sparkles } from "lucide-react";
import { api } from "../api/client";
import { EmptyState, ErrorBanner, SentimentPill } from "../components/CommonUI";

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
    <div className="space-y-5 md:space-y-6">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-widest text-[#E00000]">
          Interactive Inference
        </span>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-stone-900 lg:text-3xl">
          Try It: Live Review Analyzer
        </h1>
        <p className="mt-1 max-w-2xl text-base md:text-sm text-stone-600">
          Type any customer review to compare Hugging Face RoBERTa, DistilRoBERTa Emotions,
          VADER, and per-feature sentiment detection.
        </p>
      </div>

      {/* Mobile: stacked | Laptop (lg): text box on left, results on right */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <form
          onSubmit={handleAnalyze}
          className="rounded-2xl border border-stone-200/90 bg-white p-5 md:p-6 shadow-card space-y-4 lg:col-span-5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-stone-500">Quick examples:</span>
            {EXAMPLE_REVIEWS.map((ex) => (
              <button
                type="button"
                key={ex.label}
                onClick={() => setText(ex.text)}
                className="min-h-[38px] rounded-lg border border-stone-200 bg-[#FFECCB]/45 px-3 py-1.5 text-xs font-semibold text-stone-800 transition duration-150 hover:bg-[#FFECCB] hover:border-[#E00000]/30 hover:text-[#8A0000] active:scale-[0.98]"
              >
                {ex.label}
              </button>
            ))}
          </div>

          <textarea
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type or paste a food delivery review..."
            className="w-full rounded-xl border border-stone-300 bg-stone-50/40 p-4 text-base md:text-sm text-stone-900 transition focus:border-[#E00000] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E00000]/20"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-xs tabular-nums text-stone-500">
              {text.trim().length} characters
            </span>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#E00000] px-5 py-2.5 text-sm font-semibold text-[#FFECCB] shadow-sm transition duration-150 hover:bg-[#B80000] active:scale-[0.98] disabled:opacity-60"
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

        <div className="space-y-5 lg:col-span-7">
          {error && <ErrorBanner error={error} />}

          {!result && !error && (
            <EmptyState
              title="Ready to analyze"
              subtitle="Pick an example or type your own review, then tap Analyze Review."
            />
          )}

          {result && (
            <div className="space-y-4 animate-fade-in">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full border border-stone-200 bg-white px-3 py-1 font-semibold text-stone-700">
                  Detected Language:{" "}
                  <span className="capitalize text-[#B80000]">{result.language_detected || "english"}</span>
                </span>
                {result.multilingual_sentiment && (
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">
                    Multilingual XLM-RoBERTa: {result.multilingual_sentiment.sentiment} (
                    {(result.multilingual_sentiment.confidence * 100).toFixed(1)}%)
                  </span>
                )}
              </div>

              {/* Model comparison row */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <div className="rounded-2xl border border-[#E00000]/25 bg-white p-5 shadow-card">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#E00000]">
                      Hugging Face
                    </span>
                    <SentimentPill label={result.sentiment} />
                  </div>
                  <div className="mt-3 flex items-baseline gap-4 tabular-nums">
                    <div>
                      <div className="text-xs text-stone-500">Confidence</div>
                      <div className="font-mono text-2xl font-extrabold text-stone-900">
                        {(result.confidence * 100).toFixed(1)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-stone-500">Signed</div>
                      <div className="font-mono text-lg font-bold text-stone-700">
                        {result.signed_score >= 0 ? "+" : ""}
                        {result.signed_score}
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 truncate text-[11px] text-stone-500" title={result.model_used}>
                    {result.model_used}
                  </p>
                </div>

                {result.emotion && (
                  <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-card">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700">
                        Emotion
                      </span>
                      <span className="rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-semibold capitalize text-purple-800">
                        {result.emotion.label}
                      </span>
                    </div>
                    <div className="mt-3 tabular-nums">
                      <div className="text-xs text-stone-500">Confidence</div>
                      <div className="font-mono text-2xl font-extrabold text-stone-900">
                        {(result.emotion.confidence * 100).toFixed(1)}%
                      </div>
                    </div>
                    <p className="mt-2 truncate text-[11px] text-stone-500" title={result.emotion_model_used}>
                      {result.emotion_model_used}
                    </p>
                  </div>
                )}

                <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                      VADER Baseline
                    </span>
                    <SentimentPill label={result.vader.label} />
                  </div>
                  <div className="mt-3 flex items-baseline gap-4 tabular-nums">
                    <div>
                      <div className="text-xs text-stone-500">Compound</div>
                      <div className="font-mono text-2xl font-extrabold text-stone-900">
                        {result.vader.compound >= 0 ? "+" : ""}
                        {result.vader.compound}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-stone-500">Match</div>
                      <div
                        className={`text-xs font-bold ${
                          result.models_agree ? "text-emerald-700" : "text-amber-700"
                        }`}
                      >
                        {result.models_agree ? "Agree" : "Disagree"}
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] text-stone-500 tabular-nums">
                    Pos {result.vader.pos} / Neu {result.vader.neu} / Neg {result.vader.neg}
                  </p>
                </div>
              </div>

              {/* Detected Features */}
              <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card">
                <div className="mb-3 flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#E00000]" />
                  <h2 className="text-base font-bold text-stone-900">
                    Detected Feature Sentiments
                  </h2>
                </div>

                {result.detected_features.length === 0 ? (
                  <p className="text-sm text-stone-500">
                    No specific feature keywords detected (delivery, food quality, app experience,
                    customer support, or price).
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {result.detected_features.map((feat) => (
                      <div
                        key={feat.feature}
                        className="rounded-xl border border-stone-200 bg-stone-50/80 p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold capitalize text-stone-900">
                            {feat.feature}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {feat.dominant_emotion && (
                              <span className="rounded-md bg-purple-100 px-2 py-0.5 text-[11px] font-medium capitalize text-purple-800">
                                {feat.dominant_emotion}
                              </span>
                            )}
                            <SentimentPill label={feat.sentiment} />
                          </div>
                        </div>
                        <p className="mt-1.5 text-xs text-stone-600">
                          Clause: <em>“{feat.matched_clauses.join(" / ")}”</em>
                        </p>
                        <p className="mt-1 font-mono text-[11px] tabular-nums text-stone-500">
                          Score: {feat.score >= 0 ? "+" : ""}
                          {feat.score} · Conf: {(feat.confidence * 100).toFixed(0)}%
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Preprocessed Tokens */}
              <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  NLTK Preprocessed Lemmatized Tokens
                </h3>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {result.lemmatized_tokens.length === 0 ? (
                    <span className="text-xs text-stone-400">No tokens remaining after stopword removal.</span>
                  ) : (
                    result.lemmatized_tokens.map((tok, i) => (
                      <span
                        key={`${tok}-${i}`}
                        className="rounded-md bg-stone-100 px-2 py-0.5 font-mono text-xs text-stone-700"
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
      </div>
    </div>
  );
}
