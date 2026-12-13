import React from "react";
import { AlertCircle, ShieldAlert, Smile, Sparkles, Star } from "lucide-react";

const LIMITATIONS = [
  {
    icon: ShieldAlert,
    tint: "bg-[#E00000]/10 text-[#B80000] border-[#E00000]/25",
    title: "1. Reviews Can Be Biased or Fake",
    description:
      "Public reviews may include promotional spam or fake ratings unless filtered beforehand.",
  },
  {
    icon: AlertCircle,
    tint: "bg-[#FFA97B]/30 text-[#9A3412] border-[#FFA97B]/70",
    title: "2. Extremity Selection Bias",
    description:
      "Most ordinary orders go unreviewed; very happy or very angry customers post the most.",
  },
  {
    icon: Smile,
    tint: "bg-[#9FED72]/35 text-[#153B24] border-[#79d147]/60",
    title: "3. Sarcasm & Negation Can Fool Models",
    description:
      "Phrases like \"Oh great, ice cold food!\" or double negatives can still trip up sentiment models.",
  },
  {
    icon: Sparkles,
    tint: "bg-[#FFECCB] text-[#8A0000] border-[#FFA97B]/60",
    title: "4. Feelings, Not Objective Quality",
    description:
      "Scores show what reviewers felt and wrote—not an objective audit of service speed or hygiene.",
  },
  {
    icon: Star,
    tint: "bg-[#9FED72]/25 text-[#226B06] border-[#79d147]/50",
    title: "5. Star Ratings Are Approximate",
    description:
      "Ratings (1–5) often disagree with text; manual human labels in labeled_sample.csv give a truer check.",
  },
];

export default function LimitationsPage() {
  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-card">
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-[#68d332] via-[#FFA97B] to-[#E00000]"
        />
        <div className="p-6">
          <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 sm:text-3xl">
            Limitations
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Key things to keep in mind when reading sentiment scores.
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {LIMITATIONS.map((item) => {
          const Icon = item.icon;
          return (
            <article
              key={item.title}
              className="smooth-card rounded-2xl border border-stone-200/90 bg-white p-5 shadow-card hover:-translate-y-0.5 hover:border-[#FFA97B] hover:shadow-card-hover"
            >
              <div className="flex items-start gap-3.5">
                <div className={`rounded-xl p-2.5 shrink-0 border ${item.tint}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-stone-900">{item.title}</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                    {item.description}
                  </p>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <div className="rounded-2xl border border-[#E00000]/25 bg-white p-5 text-sm text-stone-800 shadow-card">
        <strong>Small-Sample Guardrail:</strong> Any app with fewer than <strong>50 reviews</strong>{" "}
        displays a warning badge across the dashboard and receives a proportional confidence penalty (
        <code className="font-mono text-xs">ReviewCount / 50</code>) in the final ranking formula.
      </div>
    </div>
  );
}
