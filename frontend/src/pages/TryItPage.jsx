import React, { useState } from "react";
import { HelpCircle, Loader2, Send, Sparkles } from "lucide-react";
import { api } from "../api/client";
import { EmptyState, ErrorBanner, SentimentPill } from "../components/CommonUI";

const EXAMPLE_REVIEWS = [
  {
    label: "1. English Mixed",
    text: "Food from Zomato tasted hot and delicious, but the delivery arrived 40 minutes late and customer support never replied.",
  },
  {
    label: "2. Hinglish Negative",
    text: "Delivery bahut late thi yaar, khana bilkul thanda tha aur refund bhi nahi mila.",
  },
  {
    label: "3. Sarcasm (Late Delivery)",
    text: "Oh brilliant delivery speed, ordered lunch at 1 PM and got it just in time for dinner!",
  },
  {
    label: "4. Negation (Fees)",
    text: "Delivery fees were not expensive at all today and the coupon code was not broken.",
  },
  {
    label: "5. Restaurant Fault",
    text: "The restaurant forgot the garlic bread, sent the wrong curry, and the packaging leaked everywhere.",
  },
  {
    label: "6. Rider Fault",
    text: "The delivery rider was very rude, refused to call at the gate, and cancelled after waiting 30 minutes.",
  },
];

function getMeterSummary(signedScore, confidence, sentiment) {
  if (confidence < 0.6) {
    return "Not sure: mixed or unclear";
  }
  if (signedScore <= -0.6) return "Very Negative";
  if (signedScore < -0.15) return "Negative";
  if (signedScore >= 0.6) return "Very Positive";
  if (signedScore > 0.15) return "Positive";
  return sentiment ? sentiment.charAt(0).toUpperCase() + sentiment.slice(1) : "Neutral";
}

function SentimentMeter({ signedScore = 0, confidence = 0, sentiment = "neutral" }) {
  const pct = Math.max(0, Math.min(100, ((signedScore + 1) / 2) * 100));
  const confPct = (confidence * 100).toFixed(1);
  const isUncertain = confidence < 0.6;
  const meterText = getMeterSummary(signedScore, confidence, sentiment);

  return (
    <div className="rounded-2xl border border-[#FFA97B]/65 bg-white p-5 shadow-card space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
            Sentiment Meter
          </span>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            {isUncertain ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900">
                <HelpCircle className="h-3.5 w-3.5 text-amber-600" />
                Not sure: mixed or unclear
              </span>
            ) : (
              <>
                <span className="text-lg font-extrabold text-stone-900">{meterText}</span>
                <SentimentPill label={sentiment} />
              </>
            )}
          </div>
        </div>

        <div className="text-right tabular-nums">
          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
            Confidence
          </div>
          <div
            className={`font-mono text-2xl font-extrabold ${
              isUncertain ? "text-amber-700" : "text-stone-900"
            }`}
          >
            {confPct}%
          </div>
        </div>
      </div>

      {/* Gradient track: Very Negative -> Neutral -> Very Positive */}
      <div className="space-y-1.5">
        <div
          className="relative h-3.5 w-full rounded-full bg-gradient-to-r from-[#E00000] via-[#FFA97B] to-[#68d332] ring-1 ring-stone-200"
          role="meter"
          aria-valuemin={-1}
          aria-valuemax={1}
          aria-valuenow={Number(signedScore.toFixed(2))}
          aria-label={`Sentiment meter: ${meterText}, ${confPct}% confidence`}
        >
          <span
            className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-stone-900 shadow-md transition-[left] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
            style={{ left: `${pct}%` }}
          />
        </div>
        <div className="flex justify-between text-[11px] font-semibold text-stone-500">
          <span>Very Negative</span>
          <span>Neutral</span>
          <span>Very Positive</span>
        </div>
      </div>

      {isUncertain && (
        <p className="text-xs text-amber-800">
          Confidence is below 60%, so this review likely contains mixed signals, sarcasm, or subtle wording.
        </p>
      )}
    </div>
  );
}

const FEATURE_CHIP_STYLES = {
  positive: "border-emerald-300 bg-[#9FED72]/35 text-emerald-950",
  neutral: "border-stone-300 bg-stone-100 text-stone-800",
  negative: "border-[#E00000]/35 bg-[#E00000]/10 text-[#8A0000]",
};

export default function TryItPage() {
  const [text, setText] = useState(EXAMPLE_REVIEWS[0].text);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const runAnalysis = async (reviewText) => {
    const clean = (reviewText || "").trim();
    if (!clean || clean.length < 3) {
      setError("Please enter at least 3 characters of review text.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await api.analyzeReview(clean);
      setResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyze = (e) => {
    e?.preventDefault();
    runAnalysis(text);
  };

  const handlePickExample = (ex) => {
    setText(ex.text);
    runAnalysis(ex.text);
  };

  const isLowConfidence = result ? result.confidence < 0.6 : false;

  return (
    <div className="space-y-5 md:space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 lg:text-3xl">
          Try It: Review Analyzer
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Test any review across RoBERTa, VADER, emotions, and feature sentiment.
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
            {EXAMPLE_REVIEWS.map((ex) => {
              const selected = text.trim() === ex.text.trim();
              return (
                <button
                  type="button"
                  key={ex.label}
                  onClick={() => handlePickExample(ex)}
                  className={`smooth-btn min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    selected
                      ? "border-[#E00000] bg-[#E00000] text-[#FFECCB]"
                      : "border-stone-200 bg-[#FFECCB]/45 text-stone-800 hover:bg-[#FFECCB] hover:border-[#E00000]/30 hover:text-[#8A0000]"
                  }`}
                >
                  {ex.label}
                </button>
              );
            })}
          </div>

          <textarea
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type or paste a food delivery review..."
            aria-label="Customer review text"
            className="w-full rounded-xl border border-stone-300 bg-stone-50/40 p-4 text-base md:text-sm text-stone-900 transition focus:border-[#E00000] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E00000]/20"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-xs tabular-nums text-stone-500">
              {text.trim().length} characters
            </span>
            <button
              type="submit"
              disabled={loading}
              className="smooth-btn inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#E00000] px-5 py-2.5 text-sm font-semibold text-[#FFECCB] shadow-sm hover:bg-[#B80000] disabled:opacity-60"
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
              subtitle="Click any example above or type your own review to test immediately."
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

              {/* Sentiment Meter (Very Negative -> Very Positive) + <60% Uncertainty Guard */}
              <SentimentMeter
                signedScore={result.signed_score}
                confidence={result.confidence}
                sentiment={result.sentiment}
              />

              {/* Model Comparison Row */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <div className="rounded-2xl border border-[#E00000]/25 bg-white p-5 shadow-card">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#E00000]">
                      Hugging Face
                    </span>
                    {isLowConfidence ? (
                      <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                        Unclear (&lt;60%)
                      </span>
                    ) : (
                      <SentimentPill label={result.sentiment} />
                    )}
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
                          result.models_agree
                            ? "text-emerald-700"
                            : "text-amber-700"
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

              {/* Detected Feature Chips + Clauses */}
              <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card space-y-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#E00000]" />
                  <h2 className="text-base font-bold text-stone-900">
                    Detected Features
                  </h2>
                </div>

                {result.detected_features.length === 0 ? (
                  <p className="text-sm text-stone-500">
                    No fixed food-delivery aspect keywords detected (delivery time, food quality,
                    packaging, order accuracy, rider, app UX, support, fees, or offers).
                  </p>
                ) : (
                  <>
                    {/* Feature Chips */}
                    <div className="flex flex-wrap gap-2">
                      {result.detected_features.map((feat) => (
                        <div
                          key={feat.feature}
                          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                            FEATURE_CHIP_STYLES[feat.sentiment] || FEATURE_CHIP_STYLES.neutral
                          }`}
                        >
                          <span className="capitalize font-bold">{feat.feature}</span>
                          <SentimentPill label={feat.sentiment} />
                        </div>
                      ))}
                    </div>

                    {/* Clause Details */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-stone-100 pt-3">
                      {result.detected_features.map((feat) => (
                        <div
                          key={`${feat.feature}-detail`}
                          className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold capitalize text-stone-900">
                              {feat.feature.replace(/_/g, " ")}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {feat.responsible_party && (
                                <span className="rounded-md bg-[#FFECCB] px-2 py-0.5 text-[11px] font-semibold capitalize text-[#8A0000]">
                                  {feat.responsible_party.replace(/_/g, " ")}
                                </span>
                              )}
                              {feat.dominant_emotion && (
                                <span className="rounded-md bg-purple-100 px-2 py-0.5 text-[11px] font-medium capitalize text-purple-800">
                                  {feat.dominant_emotion}
                                </span>
                              )}
                            </div>
                          </div>
                          <p className="mt-1.5 text-xs text-stone-600">
                            <em>“{feat.matched_clauses.join(" / ")}”</em>
                          </p>
                          <p className="mt-1 font-mono text-[11px] tabular-nums text-stone-500">
                            Score: {feat.score >= 0 ? "+" : ""}
                            {feat.score} · Conf: {(feat.confidence * 100).toFixed(0)}%
                          </p>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Preprocessed Tokens */}
              <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  Lemmatized Tokens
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
