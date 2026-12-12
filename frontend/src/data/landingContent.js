/**
 * Single constants file for all Landing Page copy, examples, features, and FAQ.
 * Edit text here without touching layout components.
 */

export const LANDING_SEO = {
  title: "SpiceMeter — Food Delivery Sentiment & Feature Analysis",
  description:
    "SpiceMeter analyzes customer reviews of food delivery apps (Swiggy, Zomato, Blinkit, Zepto, BigBasket) across delivery, food quality, app experience, support, and price.",
};

export const LANDING_NAV_LINKS = [
  { label: "How it works", href: "#how-it-works" },
  { label: "Features", href: "#features" },
  { label: "Why it matters", href: "#why-it-matters" },
  { label: "FAQ", href: "#faq" },
];

export const HERO_CONTENT = {
  badge: "College NLP Project · Aspect-Based Sentiment Dashboard",
  headline: "Find out what people really think about food delivery apps.",
  subheading:
    "SpiceMeter reads hundreds of customer reviews and shows which app performs best on delivery, food quality, app experience, customer support, and price.",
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
    description: "Load public CSV review datasets (or upload your own CSV) with app names, review text, ratings, and dates.",
    iconName: "Database",
  },
  {
    step: "02",
    title: "Clean the Text",
    description: "Remove duplicate entries, empty or ultra-short reviews (<5 words), URLs, emojis, and messy whitespace.",
    iconName: "Sparkles",
  },
  {
    step: "03",
    title: "AI Reads Each Review",
    description: "Compare a fast rule-based baseline (VADER) with a context-aware Hugging Face RoBERTa Transformer.",
    iconName: "BrainCircuit",
  },
  {
    step: "04",
    title: "Score Features & Rank",
    description: "Split mixed opinions by feature (delivery, food, app, support, price) and compute transparent rankings.",
    iconName: "Trophy",
  },
];

export const EXPLAINER_CONTENT = {
  kicker: "Beginner-Friendly Guide",
  title: "What is Sentiment Analysis?",
  paragraphs: [
    "Sentiment analysis is a Natural Language Processing (NLP) technique where a computer reads human text and decides whether the writer feels positive, neutral, or negative.",
    "Because one customer review often praises one part of an order while complaining about another, SpiceMeter goes a step further with aspect-based sentiment—splitting each sentence by topic so mixed reviews are scored fairly.",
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
    title: "App Ranking with Reasons",
    description: "Weighted leaderboard combining net sentiment, average feature scores, and a confidence penalty for apps under 50 reviews.",
    iconName: "Trophy",
  },
  {
    title: "Feature-Wise Analysis",
    description: "Separate scores for delivery, food quality, app experience, customer support, and price using sentence-level clause splitting.",
    iconName: "Layers",
  },
  {
    title: "Side-by-Side Compare",
    description: "Pick 2 or 3 apps and compare their strengths on an interactive radar chart and feature-by-feature table.",
    iconName: "GitCompare",
  },
  {
    title: "Live Try-It Analyzer",
    description: "Type any review and instantly compare Hugging Face RoBERTa, VADER, Emotion Detection, and feature tags.",
    iconName: "Sparkles",
  },
  {
    title: "Model Accuracy Benchmark",
    description: "Evaluate VADER vs Hugging Face with precision, recall, F1, confusion matrices, and tagged sarcasm/negation failures.",
    iconName: "Activity",
  },
  {
    title: "Monthly Trends & Spike Alerts",
    description: "Track positive vs negative sentiment over time and spot months where complaints spike above 1.5 standard deviations.",
    iconName: "TrendingUp",
  },
  {
    title: "7-Emotion Detection",
    description: "Goes beyond positive/negative using DistilRoBERTa to detect anger, joy, sadness, disgust, fear, surprise, and neutral.",
    iconName: "Smile",
  },
  {
    title: "Complaint Topic Finder",
    description: "Clusters negative reviews per app with TF-IDF + KMeans so you can click any theme to read matching complaints.",
    iconName: "MessageSquareWarning",
  },
  {
    title: "Hinglish & Hindi Support",
    description: "Detects Hinglish/Hindi reviews and compares English RoBERTa against a multilingual XLM-RoBERTa sentiment model.",
    iconName: "Languages",
  },
  {
    title: "Custom CSV Upload",
    description: "Upload your own review CSV, preview the first 10 rows, and process it in the background with a progress bar.",
    iconName: "UploadCloud",
  },
  {
    title: "Quality Flags & Mismatches",
    description: "Spots rating-vs-text contradictions and flags noisy entries as 'possibly low-quality' with a one-click filter toggle.",
    iconName: "ShieldAlert",
  },
  {
    title: "CSV & PDF Report Export",
    description: "Download the full analyzed dataset as CSV or generate a formatted PDF report with charts and limitations.",
    iconName: "FileDown",
  },
];

export const WHY_AND_LIMITS = {
  kicker: "Honest Perspective",
  title: "Why It Matters & What to Keep in Mind",
  helpsTitle: "What it helps you do",
  helps: [
    "Compare competing food delivery apps fairly using the same NLP pipeline.",
    "Pinpoint exact weak spots—such as late riders vs crashing checkout screens.",
    "Understand real customer complaints faster through clustered themes and spike alerts.",
  ],
  limitsTitle: "What to keep in mind",
  limits: [
    "Public reviews can be biased, spammy, or written mostly by very happy or very angry users.",
    "Sarcasm and subtle negation can still fool automated NLP models, especially rule-based baselines.",
    "Sentiment reflects what reviewers felt and wrote—not an objective audit of service quality.",
    "Star ratings (1–5) are only approximate labels and often disagree with written text.",
  ],
};

export const FAQ_ITEMS = [
  {
    question: "What is sentiment analysis?",
    answer:
      "Sentiment analysis is a technique in Natural Language Processing (NLP) that classifies text as positive, neutral, or negative. SpiceMeter pairs a fast lexicon baseline (VADER) with a deep-learning Transformer model (Hugging Face RoBERTa) cached in SQLite.",
  },
  {
    question: "Where does the review data come from?",
    answer:
      "SpiceMeter loads CSV datasets locally (no web scraping). By default it includes a clearly labeled 750-review SAMPLE DATA file across 5 apps, and you can upload your own public CSV anytime on the Upload page.",
  },
  {
    question: "How accurate is it?",
    answer:
      "You can inspect exact Accuracy, Precision, Recall, F1, and 3×3 confusion matrices on the Model Accuracy page. It evaluates both VADER and Hugging Face against data/labeled_sample.csv (using manual human labels once filled, or star ratings as an approximate proxy before filling).",
  },
  {
    question: "Does it understand Hindi or Hinglish reviews?",
    answer:
      "Yes—SpiceMeter includes a Hinglish/Hindi detector (Romanized Hindi keywords, Devanagari script check, and langdetect) and runs detected Hinglish reviews through the multilingual cardiffnlp/twitter-xlm-roberta-base-sentiment model, showing English vs Hinglish accuracy side by side.",
  },
  {
    question: "Is this a real commercial product?",
    answer:
      "No—SpiceMeter is an educational college NLP project designed to be transparent, well-commented, and easy to explain in a project presentation or viva.",
  },
];

export const FINAL_CTA_CONTENT = {
  title: "Ready to explore the results?",
  subtitle: "Open the interactive dashboard to inspect app rankings, feature radar charts, and live review predictions.",
  buttonText: "Get Started",
};

export const FOOTER_CONTENT = {
  projectName: "SpiceMeter",
  tagline: "College project · Food Delivery Sentiment & Aspect Analysis",
  authorLabel: "Built by [Your Name]",
  githubUrl: "https://github.com/your-username/spicemeter",
  githubLabel: "GitHub Repository",
};
