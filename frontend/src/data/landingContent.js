/**
 * Single constants file for all Landing Page copy, examples, features, and FAQ.
 * Kept short and scannable so the landing page stays clean and uncluttered.
 */

export const LANDING_SEO = {
  title: "SpiceMeter — Food Delivery Sentiment Analysis",
  description:
    "Compare Swiggy, Zomato, Blinkit, Zepto, BigBasket, EatSure, EatClub, Domino's, Magicpin, and JioMart customer reviews across delivery, food, app experience, support, and price.",
};

export const LANDING_NAV_LINKS = [
  { label: "How it works", href: "#how-it-works" },
  { label: "Features", href: "#features" },
  { label: "Why it matters", href: "#why-it-matters" },
  { label: "FAQ", href: "#faq" },
];

export const HERO_CONTENT = {
  headline: "Find out what people really think about Indian food delivery apps.",
  subheading:
    "Compare customer sentiment across delivery time, food quality, packaging, accuracy, riders, app UX, support, fees, and offers.",
  primaryCta: "Get Started",
  secondaryCta: "See how it works",
  trackedApps: [
    "Swiggy",
    "Zomato",
    "Blinkit",
    "Zepto",
    "BigBasket",
    "EatSure",
    "EatClub",
    "Domino's",
    "Magicpin",
    "JioMart",
  ],
};

export const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Collect Reviews",
    description: "Load or upload CSV reviews with app names, ratings, and dates.",
    iconName: "Database",
  },
  {
    step: "02",
    title: "Clean Text",
    description: "Remove duplicates, short junk (<5 words), URLs, and emojis.",
    iconName: "Sparkles",
  },
  {
    step: "03",
    title: "Run NLP Models",
    description: "Score each review with VADER and Hugging Face RoBERTa.",
    iconName: "BrainCircuit",
  },
  {
    step: "04",
    title: "Score & Rank",
    description: "Break down 9 food-delivery aspects per app and build a transparent leaderboard.",
    iconName: "Trophy",
  },
];

export const EXPLAINER_CONTENT = {
  kicker: "Quick Guide",
  title: "What is Sentiment Analysis?",
  paragraphs: [
    "NLP reads customer text and labels it positive, neutral, or negative. SpiceMeter splits mixed reviews by sentence so praise for food doesn't hide a complaint about late delivery.",
  ],
  examples: [
    {
      id: "mixed",
      label: "Mixed Opinion",
      review: "Food was great but delivery was very late.",
      overall: "neutral",
      parts: [
        { clause: "Food was great", feature: "Food quality", sentiment: "positive" },
        { clause: "delivery was very late", feature: "Delivery", sentiment: "negative" },
      ],
    },
    {
      id: "app-price",
      label: "Price vs App",
      review: "Great discount offers today, however the app crashed twice during payment.",
      overall: "neutral",
      parts: [
        { clause: "Great discount offers today", feature: "Offers", sentiment: "positive" },
        { clause: "the app crashed twice during payment", feature: "App experience", sentiment: "negative" },
      ],
    },
    {
      id: "support",
      label: "Support Praise",
      review: "Rider was slow in traffic, yet customer support issued a full refund immediately.",
      overall: "positive",
      parts: [
        { clause: "Rider was slow in traffic", feature: "Delivery partner", sentiment: "negative" },
        { clause: "customer support issued a full refund immediately", feature: "Customer support", sentiment: "positive" },
      ],
    },
  ],
};

export const FEATURE_CARDS = [
  {
    title: "App Rankings & Reasons",
    description: "Weighted leaderboard with plain-English reasons and low-sample penalties.",
    iconName: "Trophy",
  },
  {
    title: "9-Aspect Food Delivery Breakdown",
    description: "Clause-level scores for delivery time, food quality, packaging, accuracy, riders, app UX, support, fees, and offers.",
    iconName: "Layers",
  },
  {
    title: "Side-by-Side Compare",
    description: "Compare 2–3 apps on an interactive radar chart and feature table.",
    iconName: "GitCompare",
  },
  {
    title: "Live Try-It & Emotions",
    description: "Test any review instantly across RoBERTa, VADER, and 7 emotions.",
    iconName: "Sparkles",
  },
  {
    title: "Trends & Complaint Themes",
    description: "Spot monthly negative spikes and TF-IDF complaint clusters.",
    iconName: "TrendingUp",
  },
  {
    title: "Accuracy, Hinglish & Export",
    description: "Compare VADER vs HF accuracy (English & Hinglish), upload CSVs, and export PDF/CSV.",
    iconName: "Activity",
  },
];

export const WHY_AND_LIMITS = {
  kicker: "Honest Perspective",
  title: "Why It Matters & Limitations",
  helpsTitle: "What it helps you do",
  helps: [
    "Compare apps fairly using one consistent NLP pipeline.",
    "Spot exact strengths vs weak points (e.g. food vs delivery).",
    "Summarize common complaints faster with clustered themes.",
  ],
  limitsTitle: "What to keep in mind",
  limits: [
    "Reviews may be biased, spammy, or fake — and very happy or angry users write most reviews.",
    "App store reviews judge the delivery platform more than individual restaurant kitchens.",
    "Hinglish and Hindi accuracy is lower than English, and sarcasm can still fool models.",
    "Sentiment spikes may reflect one-off outages, rain, or festivals rather than lasting decline.",
  ],
};

export const FAQ_ITEMS = [
  {
    question: "What is food-delivery sentiment analysis?",
    answer:
      "It reads customer reviews of apps like Zomato, Swiggy, Blinkit, Zepto, and BigBasket and scores 9 aspects (delivery time, food quality, packaging, accuracy, riders, app UX, support, fees, and offers) plus responsible party.",
  },
  {
    question: "Where does the review data come from (and is it scraped)?",
    answer:
      "SpiceMeter never scrapes websites. It uses a built-in MIT-licensed synthetic 750-review SAMPLE DATA file, plus local or user-uploaded public CSV datasets with stated licences.",
  },
  {
    question: "How accurate is it?",
    answer:
      "All displayed metrics come directly from our latest evaluation JSON on the 420-row hand-labeled sample (and 100-review golden set), shown transparently on the Model Accuracy page.",
  },
  {
    question: "Does it understand Hindi or Hinglish reviews?",
    answer:
      "Partially: Hinglish spellings are normalized and routed to multilingual XLM-RoBERTa, though accuracy on Hinglish and Hindi is still lower than on English (exact per-language numbers are reported on Model Accuracy).",
  },
  {
    question: "Why compare Platform Score vs Overall Experience?",
    answer:
      "Platform Score isolates aspects the app controls directly (app UX, support, pricing, offers), while Overall Experience also includes delivery partner and restaurant aspects like taste and packaging.",
  },
];

export const FINAL_CTA_CONTENT = {
  title: "Ready to explore the results?",
  subtitle: "Open the dashboard to view rankings, radar comparisons, and live predictions.",
  buttonText: "Get Started",
};

export const FOOTER_CONTENT = {
  projectName: "SpiceMeter",
  tagline: "College NLP Project · Food Delivery Sentiment",
  authorLabel: "Built by [Your Name]",
  githubUrl: "https://github.com/your-username/spicemeter",
  githubLabel: "GitHub Repository",
};
