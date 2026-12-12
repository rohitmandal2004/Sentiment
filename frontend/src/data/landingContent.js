/**
 * Single constants file for all Landing Page copy, examples, features, and FAQ.
 * Kept short and scannable so the landing page stays clean and uncluttered.
 */

export const LANDING_SEO = {
  title: "SpiceMeter — Food Delivery Sentiment Analysis",
  description:
    "Compare Swiggy, Zomato, Blinkit, Zepto, and BigBasket customer reviews across delivery, food, app experience, support, and price.",
};

export const LANDING_NAV_LINKS = [
  { label: "How it works", href: "#how-it-works" },
  { label: "Features", href: "#features" },
  { label: "Why it matters", href: "#why-it-matters" },
  { label: "FAQ", href: "#faq" },
];

export const HERO_CONTENT = {
  badge: "College NLP Project · Aspect Sentiment",
  headline: "Find out what people really think about food delivery apps.",
  subheading:
    "Compare customer sentiment across delivery, food quality, app UX, support, and price.",
  primaryCta: "Get Started",
  secondaryCta: "See how it works",
  sampleFallbackApps: [
    { app_name: "Swiggy", positive_pct: 75.3, neutral_pct: 3.3, negative_pct: 21.3, final_score: 44.8, total_reviews: 150 },
    { app_name: "Blinkit", positive_pct: 66.7, neutral_pct: 4.7, negative_pct: 28.7, final_score: 26.7, total_reviews: 150 },
    { app_name: "Zepto", positive_pct: 58.0, neutral_pct: 4.7, negative_pct: 37.3, final_score: 12.1, total_reviews: 150 },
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
    description: "Break down 5 features per app and build a transparent leaderboard.",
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
        { clause: "Great discount offers today", feature: "Price", sentiment: "positive" },
        { clause: "the app crashed twice during payment", feature: "App experience", sentiment: "negative" },
      ],
    },
    {
      id: "support",
      label: "Support Praise",
      review: "Rider was slow in traffic, yet customer support issued a full refund immediately.",
      overall: "positive",
      parts: [
        { clause: "Rider was slow in traffic", feature: "Delivery", sentiment: "negative" },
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
    title: "5-Feature Breakdown",
    description: "Clause-level scores for delivery, food, app UX, support, and price.",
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
    "Reviews can be biased, spammy, or skewed toward extreme opinions.",
    "Sarcasm and negation can still fool automated models.",
    "Sentiment reflects user feelings, not objective service quality.",
    "Star ratings (1–5) are approximate and often mismatch text.",
  ],
};

export const FAQ_ITEMS = [
  {
    question: "What is sentiment analysis?",
    answer:
      "It uses NLP to classify text as positive, neutral, or negative. SpiceMeter runs both VADER and Hugging Face RoBERTa and caches results in SQLite.",
  },
  {
    question: "Where does the review data come from?",
    answer:
      "From local CSV files (no web scraping). It starts with a labeled 750-review SAMPLE DATA set, and you can upload your own CSV anytime.",
  },
  {
    question: "How accurate is it?",
    answer:
      "The Model Accuracy page shows Accuracy, Precision, Recall, F1, and confusion matrices on data/labeled_sample.csv.",
  },
  {
    question: "Does it understand Hindi or Hinglish reviews?",
    answer:
      "Yes. SpiceMeter detects Hinglish/Hindi reviews and tests them with multilingual XLM-RoBERTa alongside English RoBERTa.",
  },
  {
    question: "Is this a real commercial product?",
    answer:
      "No—it is an open, beginner-friendly college NLP project built to be easy to explain in a presentation or viva.",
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
