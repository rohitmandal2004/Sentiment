import React from "react";
import { AlertCircle, ShieldAlert, Smile, Sparkles, Star } from "lucide-react";

const LIMITATIONS = [
  {
    icon: ShieldAlert,
    title: "1. Reviews Can Be Biased or Fake",
    description:
      "Public app store and food delivery reviews can include promotional spam, competitor down-voting, or incentivized 5-star ratings. Automated sentiment models treat every review as genuine unless filtered beforehand.",
  },
  {
    icon: AlertCircle,
    title: "2. Extremity / Selection Bias",
    description:
      "Most everyday customers who receive an ordinary, acceptable order never write a review. People usually post reviews only when they are very happy or very angry, which skews the sample toward extreme opinions.",
  },
  {
    icon: Smile,
    title: "3. Sarcasm and Negation Can Fool Models",
    description:
      "Rule-based models like VADER count positive words such as 'great' or 'five star' even in sarcastic complaints ('Oh great, ice cold food after 90 minutes!'). Even transformer models can struggle with subtle double negations or regional slang.",
  },
  {
    icon: Sparkles,
    title: "4. Sentiment Measures Emotion, Not Objective Service Quality",
    description:
      "A high sentiment score reflects what reviewers felt and chose to write about—not an objective audit of delivery speed, kitchen hygiene, or refund turnaround times.",
  },
  {
    icon: Star,
    title: "5. Star Ratings Are Only Approximate Labels",
    description:
      "Customers frequently leave 3 stars with glowing praise or 4 stars with a sharp complaint about packaging or surge fees. That is why manual human labels in data/labeled_sample.csv are essential for true model evaluation.",
  },
];

export default function LimitationsPage() {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Limitations & Responsible Interpretation
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Understanding what NLP sentiment scores can and cannot tell us about food delivery apps.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {LIMITATIONS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <div className="rounded-xl bg-amber-50 p-2.5 text-amber-700 shrink-0">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">{item.title}</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {item.description}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 text-sm text-indigo-950">
        <strong>Small-Sample Guardrail:</strong> Any app with fewer than <strong>50 reviews</strong>{" "}
        displays a warning badge across the dashboard and receives a proportional confidence penalty (
        <code>ReviewCount / 50</code>) in the final ranking formula.
      </div>
    </div>
  );
}
