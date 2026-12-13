import React from "react";
import { AlertCircle, Database, Languages, ShieldAlert, Smile, Sparkles, Star, TrendingUp } from "lucide-react";

const LIMITATIONS = [
  {
    icon: ShieldAlert,
    tint: "bg-[#E00000]/10 text-[#B80000] border-[#E00000]/25",
    title: "1. Reviews May Be Biased or Fake",
    description:
      "Public reviews can contain promotional spam, fake 5-star ratings, or extremity bias because mostly very happy or very angry customers post.",
  },
  {
    icon: AlertCircle,
    tint: "bg-[#FFA97B]/30 text-[#9A3412] border-[#FFA97B]/70",
    title: "2. App Store Reviews Judge the Platform, Not the Restaurant",
    description:
      "Play Store / App Store food-delivery reviews mostly complain about the app, fees, refunds, or riders rather than a specific restaurant kitchen's recipe quality.",
  },
  {
    icon: Languages,
    tint: "bg-[#9FED72]/35 text-[#153B24] border-[#79d147]/60",
    title: "3. Hinglish & Hindi Accuracy Is Lower",
    description:
      "English RoBERTa drops sharply on Roman Hinglish and Devanagari Hindi; even multilingual XLM-RoBERTa trails English accuracy (check Model Accuracy for exact n and scores).",
  },
  {
    icon: TrendingUp,
    tint: "bg-[#FFECCB] text-[#8A0000] border-[#FFA97B]/60",
    title: "4. Spikes May Reflect One-Off Events",
    description:
      "Monthly negative sentiment spikes often come from temporary payment outages, monsoon rain delays, or festival traffic rather than permanent service decline.",
  },
  {
    icon: Smile,
    tint: "bg-[#9FED72]/25 text-[#226B06] border-[#79d147]/50",
    title: "5. Sarcasm, Negation & Feelings vs Quality",
    description:
      "Sarcasm (\"Great, 90 min late!\") and negation still fool NLP models, and scores reflect customer feelings rather than audited kitchen hygiene or ETA logs.",
  },
  {
    icon: Star,
    tint: "bg-stone-100 text-stone-700 border-stone-300",
    title: "6. Star Ratings Are Only Approximate Labels",
    description:
      "Ratings (1–5) frequently disagree with review text; manual human labels in data/labeled_sample.csv give a truer benchmark.",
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
            Limitations, Privacy & Data
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Honest NLP limitations, dataset sourcing policy, and public licence disclosure.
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

      {/* Privacy & Data Source + Licence Disclosure */}
      <section className="rounded-2xl border border-[#79d147]/60 bg-[#F2FDE9]/60 p-6 shadow-card space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl bg-[#9FED72] p-2 text-stone-900">
            <Database className="h-4 w-4" />
          </div>
          <h2 className="text-base font-bold text-[#153B24]">
            Privacy, Data Source & Stated Licence
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs leading-relaxed text-stone-700">
          <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-1.5">
            <div className="font-bold text-stone-900">No Web Scraping · Public CSV & SAMPLE DATA Only</div>
            <p>
              <strong>Built-in Demo Dataset:</strong> <code className="font-mono">data/reviews.csv</code> (750 synthetic Indian food-delivery reviews across Zomato, Swiggy, Blinkit, Zepto, BigBasket) — labeled <strong>SAMPLE DATA</strong> in the UI, generated locally under the project&apos;s open <strong>MIT License</strong>.
            </p>
            <p>
              <strong>Human Evaluation Set:</strong> <code className="font-mono">data/labeled_sample.csv</code> (420 manually labeled reviews across English, Hinglish, and Hindi) under the same <strong>MIT License</strong>.
            </p>
          </div>
          <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-1.5">
            <div className="font-bold text-stone-900">User Uploads & Privacy Guarantee</div>
            <p>
              <strong>Custom Uploads:</strong> Upload only public food-delivery CSV datasets with a stated open licence (such as Kaggle Play Store food-delivery review exports under <strong>CC0 1.0</strong> or <strong>CC BY 4.0</strong>). SpiceMeter never scrapes live websites or private accounts.
            </p>
            <p>
              <strong>Local Storage:</strong> Reviews and predictions are cached locally in SQLite (<code className="font-mono">data/appsense.db</code>), text is sanitized before UI rendering, and optional LLM second opinion is disabled by default.
            </p>
          </div>
        </div>
      </section>

      <div className="rounded-2xl border border-[#E00000]/25 bg-white p-5 text-sm text-stone-800 shadow-card">
        <strong>Small-Sample Guardrail:</strong> Any app with fewer than <strong>50 reviews</strong>{" "}
        displays a warning badge across the dashboard and uses Bayesian shrinkage + Wilson score confidence intervals in the ranking formula.
      </div>
    </div>
  );
}
