---
title: SpiceMeter
emoji: 🌶️
colorFrom: red
colorTo: yellow
sdk: docker
app_port: 8000
pinned: false
---

# AppSense — Food Delivery Sentiment & Feature Comparison Dashboard

AppSense is a beginner-friendly, full-stack NLP project that analyzes customer reviews for food and grocery delivery apps (**Swiggy, Blinkit, Zomato, Zepto, BigBasket**) to answer two questions:

1. **Which app are customers most positive about?**
2. **Why?** — broken down across **delivery**, **food quality**, **app experience**, **customer support**, and **price**.

> **SAMPLE DATA NOTICE:** When no custom CSV is placed at `data/reviews.csv`, AppSense automatically generates a realistic **SAMPLE DATA** dataset (5 apps × 150 reviews = 750 reviews) containing positive, negative, neutral, mixed-opinion, sarcastic, and negation examples. A clear `SAMPLE DATA` banner is shown across the UI.
>
> **STAR RATING DISCLAIMER:** Star ratings (1–5) are only **approximate labels** of review sentiment. Reviewers frequently leave 3 stars with positive text or 4 stars alongside complaints about delivery fees.

---

## Tech Stack

- **Frontend:** React (Vite) + Tailwind CSS + Recharts + Lucide Icons
- **Backend:** Python FastAPI + Pydantic + Uvicorn
- **NLP:**
  - Classical preprocessing: **NLTK** (tokenization, lowercasing, stop-word removal, WordNet lemmatization)
  - Baseline model: **VADER** (`vaderSentiment`)
  - Main sentiment model: **Hugging Face Transformers** (`cardiffnlp/twitter-roberta-base-sentiment-latest`, with automatic fallback to `distilbert-base-uncased-finetuned-sst-2-english`)
  - Emotion detection model: **Hugging Face** (`j-hartmann/emotion-english-distilroberta-base` across 7 emotions: `anger`, `disgust`, `fear`, `joy`, `neutral`, `sadness`, `surprise`)
- **Data & Storage:** `pandas`, CSV files (no web scraping), **SQLite** (`data/appsense.db`)

---

## Folder Structure

```text
Sentiment/
├── README.md
├── requirements.txt
├── data/
│   ├── load_data.py                # CSV loader, text cleaner, sample generator & labeled_sample.csv creator
│   ├── reviews.csv                 # Auto-generated sample dataset (or drop your own public CSV here)
│   ├── labeled_sample.csv          # 200 reviews with empty `human_label` column for manual evaluation
│   └── appsense.db                 # SQLite database caching reviews, HF predictions & aspect scores
├── backend/
│   ├── __init__.py
│   ├── core/                       # Central Pydantic/YAML config, JSON logging, JSON errors, security
│   ├── engine/                     # Calibrated SentimentEngine (VADER + RoBERTa + XLM-R + optional LLM)
│   ├── aspects/                    # Dynamic spaCy + MiniLM aspect discovery & partial reruns
│   ├── aggregation/                # Wilson score intervals, Bayesian shrinkage, significance & scoping
│   ├── pipeline/                   # CSV ingestion, encoding detection, validation reports & resumable jobs
│   ├── explain/                    # Review word-influence explainer & dataset quality report
│   ├── eval/                       # Dev/locked-test splits, TemperatureScaler calibration & JSON metrics
│   ├── database.py                 # SQLite schema & cache read/write helpers
│   ├── nlp_pipeline.py             # Preprocessing, VADER, batched HF inference, aspect analysis & ranking
│   ├── evaluation.py               # Model evaluation, confusion matrices & Hinglish comparison
│   ├── export_utils.py             # CSV & PDF report exports
│   └── main.py                     # FastAPI server (/ and /api/v1 routes, middleware & /health)
├── config/
│   ├── settings.yaml               # Central thresholds, ensemble weights, limits & feature flags
│   └── food_delivery.json          # Fixed 9 food-delivery aspects (EN + Hinglish keywords/phrases)
├── eval/
│   ├── run.py                      # CLI runner: python -m eval.run -> saves timestamped JSON + latest.json
│   └── results/                    # Evaluation output JSONs (source of truth for all reported accuracy numbers)
├── notebooks/
│   └── appsense_pipeline.ipynb     # Step-by-step viva & Stage 1-7 walkthrough notebook
├── tests/
│   ├── golden_set.csv              # 100 tricky labeled cases (mixed, negation, sarcasm, short, hinglish)
│   └── test_*.py                   # Unit, golden-set, API, Stage 2-7 & E2E tests
├── Dockerfile
├── docker-compose.yml
└── frontend/
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js
    └── src/
        ├── App.jsx
        ├── config/navigation.js        # Shared `/app/*` navigation config synced across breakpoints & React Router
        ├── data/landingContent.js      # Centralized copy & examples for the `/` landing page
        ├── api/client.js
        ├── components/
        │   ├── Layout.jsx              # Pure Tailwind responsive dashboard shell (`/app/*`)
        │   ├── TopNav.jsx              # Minimal sticky header + tablet/desktop hero glassmorphism pill
        │   ├── BottomNav.jsx           # Floating glassmorphism bottom dock (mobile `<768px` only)
        │   ├── MoreSheet.jsx           # Mobile & tablet glassmorphic popup sheet
        │   ├── PageContainer.jsx       # Centered 1280px container with bottom dock clearance
        │   ├── CommonUI.jsx
        │   └── landing/                # LandingHeader, Hero, HowItWorks, SentimentExplainer, FeatureGrid, LiveStats, WhyAndLimits, FAQ, FinalCTA, LandingFooter
        └── pages/
            ├── LandingPage.jsx         # `/` public landing page
            ├── OverviewPage.jsx        # `/app` dashboard overview
            ├── RankingPage.jsx         # `/app/ranking`
            ├── AppDetailPage.jsx       # `/app/apps/:name`
            ├── ComparePage.jsx         # `/app/compare`
            ├── TryItPage.jsx           # `/app/try-it`
            ├── UploadPage.jsx          # `/app/upload`
            ├── ModelAccuracyPage.jsx   # `/app/model-accuracy`
            ├── LimitationsPage.jsx     # `/app/limitations`
            └── NotFoundPage.jsx        # `*` 404 page linking back to `/` and `/app`
```

---

## Route Structure

- **`/` (Landing Page):** Visitors start here (`LandingPage.jsx`) with its own sticky `LandingHeader` (hamburger slide-down menu on mobile, no bottom bar), Hero with live/sample preview, 4-step How It Works, interactive Sentiment Explainer, Feature Grid, Live Backend Stats (auto-hidden if backend is offline), Why & Limitations, 5-item FAQ accordion, Final CTA, and `LandingFooter`. Clicking **Get Started** navigates via React Router to `/app`.
- **`/app/*` (Dashboard):** All analytics views live under `/app`:
  - `/app` (Overview), `/app/ranking`, `/app/apps/:name`, `/app/compare`, `/app/try-it`, `/app/model-accuracy`, `/app/limitations`, `/app/upload`.
- **`*` (404 Page):** Renders `NotFoundPage` with links back to `/` and `/app`.

---

## Responsive Design & Navigation Breakpoints

AppSense uses a **mobile-first** Tailwind CSS layout (`hidden`, `flex`, `md:`, `lg:`—zero JavaScript viewport listeners) driven by a single shared route array in `frontend/src/config/navigation.js` and `react-router-dom`:

| Breakpoint | Screen Width | Top Header / Hero Nav (`TopNav`) | Mobile Bottom Dock (`BottomNav`) | Page Layouts |
| :--- | :--- | :--- | :--- | :--- |
| **Mobile** | `< 768px` | AppSense logo & title only (clean top edge) | Floating glassmorphism dock with 5 items (`Home`, `Ranking`, `Compare`, `Try it`, `More`), `≥44×44px` tap targets, safe-area padding, and `MoreSheet` popup | 1-col cards, stacked ranking cards, tabbed App Detail sections, `240–260px` charts, `pb-28` dock clearance |
| **Tablet** | `768px – 1023px` (`md:`) | Logo + tools + centered top hero glassmorphism pill (4 primary links + `More` popup) | Hidden (`md:hidden`) | 2-col Overview grid, full Ranking table, 2-col App Detail charts, side-by-side Compare |
| **Laptop / Desktop** | `≥ 1024px` (`lg:`) | Logo + tools + centered top hero glassmorphism pill with all 8 pages visible | Hidden (`md:hidden`) | 3-col Overview with top summary strip, 8/4-col App Detail split, 2-col Try-It split |

---

## Setup & Running Locally

### 1. Python Backend Setup

From the project root (`Sentiment/`):

```powershell
# Create and activate virtual environment (Windows PowerShell)
  other python -m venv .venv
.\.venv\Scripts\Activate.ps1

# Install Python dependencies
pip install -r requirements.txt
```

Start the FastAPI backend (the first startup computes predictions and caches them in `data/appsense.db`; subsequent startups load from SQLite almost instantly):

```powershell
uvicorn backend.main:app --reload --port 8000
```

The interactive API docs will be available at `http://127.0.0.1:8000/docs`.

### 2. React Frontend Setup

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### 3. Run Tests & Model Evaluation

```powershell
# Run full pytest suite (unit, golden-set, API, and upload-to-ranking E2E)
.\.venv\Scripts\pytest.exe -v tests/

# Run full Stage 1+2 evaluation (dev 60% / locked test 40% / golden set) and save JSON
.\.venv\Scripts\python.exe -m eval.run
```

> **Honesty Rule:** All accuracy, macro-F1, ECE, and confusion matrix figures come directly from `eval/results/latest.json` generated by `python -m eval.run`—never hardcoded estimates.

### 4. Run Backend with Docker (One Command)

```powershell
docker compose up --build
```

Verify with `GET http://127.0.0.1:8000/api/v1/health`.

### 5. Open the Viva Walkthrough Notebook

Open `notebooks/appsense_pipeline.ipynb` in VS Code or Jupyter (`pip install jupyter` if needed) using the `.venv` Python kernel.

---

## Using Your Own Public CSV Dataset & Manual Evaluation

1. **In-App CSV Upload (`Upload CSV` page):**
   - Upload any `.csv` file of food delivery reviews (up to 10 MB) with `app_name` and `review_text` (`rating`, `date`, `city`, and `order_type` are optional—`rating` defaults to `3` and `date` to today if omitted).
   - AppSense validates the columns, previews the first 10 rows, and runs the full cleaning + NLP pipeline in a background job with a live progress bar (`POST /upload-csv` + `GET /upload-status/{job_id}`).
   - Click **Restore Sample Dataset** anytime to return to the 750-review sample data.
2. **File-Based Custom Dataset:** You can also place a CSV directly at `data/reviews.csv` and restart the backend—AppSense detects the new file hash, removes the `SAMPLE DATA` banner, cleans the data, and caches the new predictions in SQLite.
3. **Manual Evaluation (`data/labeled_sample.csv`):** Open `data/labeled_sample.csv` in Excel or Google Sheets and fill the `human_label` column with `positive`, `neutral`, or `negative`. Refresh the **Model Accuracy** page in the UI (or call `GET /model-evaluation?refresh=true`) to evaluate VADER vs Hugging Face against your hand-labeled ground truth.

---

## Plain-English Guide: How the Sentiment Analysis Works

### 1. Data Cleaning & Preprocessing
- **Cleaning (`data/load_data.py`):** Removes duplicate reviews, drops empty or very short reviews (< 5 words), strips URLs (`http://...`) and emojis, and normalizes whitespace. The untouched text is kept in `original_text` for display.
- **NLTK Preprocessing (`backend/nlp_pipeline.py`):** Splits text into words (**tokenization**), converts to lowercase (**lowercasing**), removes filler words like *the*, *is*, *and* (**stop-word removal**), and reduces words to their base dictionary form like *riders* → *rider* (**lemmatization**). These clean tokens power the **Most Common Complaint Keywords** chart.

### 2. Two Sentiment Approaches Compared
- **VADER (Baseline):** A fast, rule-based dictionary method that looks up positive/negative words and adds scores for punctuation (`!`) and capitalization. It outputs a `compound` score from `-1` to `+1` (`>= 0.05` = positive, `<= -0.05` = negative, otherwise neutral).
- **Hugging Face Transformer (Main Model):** Uses `cardiffnlp/twitter-roberta-base-sentiment-latest` (with `distilbert-base-uncased-finetuned-sst-2-english` as a fallback). Because Transformers read words in context rather than counting isolated keywords, they handle negation (*"not bad at all"*) and mixed sentences much better. Results are run in batches and cached in SQLite so the model never recomputes already-seen dataset reviews.

### 3. Emotion Detection (`j-hartmann/emotion-english-distilroberta-base`)
Beyond positive/neutral/negative polarity, AppSense predicts **7 fine-grained emotions** (`anger`, `disgust`, `fear`, `joy`, `neutral`, `sadness`, `surprise`) for every review and every feature clause—showing both an app-level emotion chart and the dominant emotion per feature (e.g., *"delivery: mostly anger"*).

### 4. Aspect-Based Sentiment Analysis
Overall review sentiment hides *why* users are happy or upset. A review like:
> *"Food was great but delivery was late"*

gets split at sentence boundaries and contrast words (`but`, `however`, `although`, `though`, `yet`) into clauses:
- *"Food was great"* → matches **food quality** → **Positive**
- *"delivery was late"* → matches **delivery** → **Negative**

Each of the 5 features (**delivery**, **food quality**, **app experience**, **customer support**, **price**) has its own keyword list, and scores are aggregated per app per feature.

### 5. Complaint Topic Finder (TF-IDF + KMeans)
For negative reviews only, AppSense converts cleaned tokens into **TF-IDF** vectors and groups complaints into themes using **KMeans** clustering. Each theme displays a short keyword label, review count, and 3 example reviews—and clicking a theme shows every complaint inside that cluster.

### 6. Sentiment Spike Alerts
AppSense calculates the monthly negative-review percentage for each app and flags any month that exceeds `mean + 1.5 × standard deviation` as a **Spike Alert**. Flagged months are highlighted on the trend chart with red markers along with the top complaint words from that month.

### 7. Hinglish / Hindi Support
AppSense detects Hinglish and Hindi reviews using a Romanized-Hindi keyword heuristic, Devanagari script detection, and the `langdetect` library. Detected Hinglish reviews are scored with the multilingual Transformer `cardiffnlp/twitter-xlm-roberta-base-sentiment`, and the **Model Accuracy** page includes a direct English vs. Hinglish accuracy comparison table showing how English-only models degrade on code-mixed Hinglish text.

### 8. Rating vs. Text Mismatch Detector
AppSense finds reviews where the numeric star rating strongly contradicts the predicted review sentiment (e.g., 4–5 stars with negative text, or 1–2 stars with positive text), lists them in a **Suspicious or Mislabeled Reviews** table on the Model Accuracy page, and computes exact agreement vs. mismatch percentages to quantify how noisy star ratings are as labels.

### 9. "Possibly Low-Quality" Review Flags
Using simple, transparent rules (very short text, duplicated templates across apps/users, excessive repeated words, or excessive exclamation marks/ALL CAPS), AppSense flags noisy entries as **`possibly low-quality`** (never calling them "fake"). A global toggle lets you filter them out across Overview, Ranking, App Detail, and Compare while showing exact rank and score changes.

### 10. CSV & PDF Report Export
Use the **Export CSV** and **Export PDF** buttons in the top bar (while respecting the current low-quality review filter) to download either the full analyzed dataset or a multi-section PDF report containing the executive summary, ranking leaderboard, sentiment & feature comparison charts, and limitations section.

### 4. Final Ranking Formula (Stage 4: Fair Aggregation)
Each app receives a score from `-100` to `+100` computed strictly within one dataset and domain:

```text
Positive Rate     = Wilson 95% Confidence Interval (k positive out of n reviews)
Bayesian Shrunk   = (n * raw_mean + m * global_mean) / (n + m)
Final Score       = 0.6 * BayesianShrunk(NetSentiment)
                  + 0.4 * BayesianShrunk(ReliableFeatures >= min_reviews_for_feature)
```

- Features below `min_reviews_for_feature` (`10` in `config/settings.yaml`) return `"insufficient data"` rather than a guessed score.
- Adjacent apps whose confidence intervals overlap heavily (`overlap_ratio >= 0.50`) are explicitly flagged **`"not significant"`**.

---

## SaaS Engine Architecture & Plain-English Stage Guide (Stages 1–7)

```text
+-------------------+      +-------------------------------------------------------+
| React Dashboard   | ---> | FastAPI (/api/v1 & /)                                 |
| & API Clients     |      |  - Request ID + Structured JSON Logs + Rate Limiter   |
+-------------------+      |  - Payload Size Guard + Consistent JSON Error Format  |
                           +---------------------------+---------------------------+
                                                       |
     +--------------------------+----------------------+----------------------+
     v                          v                                             v
+--------------------+  +------------------------------+      +-------------------------------+
| Stage 5 Ingestion  |  | Stage 2 SentimentEngine      |      | Stage 3 Dynamic Aspects       |
| - Encoding detect  |  | - VADER + RoBERTa + XLM-R    |      | - spaCy NP + MiniLM clusters  |
| - Skip report      |  | - Dev-tuned weights + Temp   |      | - Domain JSON seed presets    |
| - SHA-256 idempotent| | - Uncertain flag (< thresh)  |      | - Contrast split (EN/Hinglish)|
| - Resumable jobs   |  | - Degraded VADER-only mode   |      | - Partial rerun on edit       |
+--------------------+  +--------------+---------------+      +---------------+---------------+
                                       |                                      |
                                       v                                      v
                        +---------------------------------------------------------------------+
                        | SQLite Cache + Stage 4 Fair Stats + Stage 7 Explain & Quality       |
                        | - Wilson 95% CI, Bayesian shrinkage, overlap significance           |
                        | - GET /reviews/{id}/explain (VADER + Transformer word highlights)   |
                        | - GET /datasets/{id}/quality-report (uncertain, skipped, mismatch)  |
                        +---------------------------------------------------------------------+
```

- **Stage 1 — Evaluation First (`backend/eval/evaluator.py`, `eval/run.py`):** Splits `data/labeled_sample.csv` into a `60%` dev set and `40%` locked test set (never tuning on test), tracks per-slice accuracy (`mixed`, `negation`, `sarcasm`, `short`, `hinglish`), and saves timestamped JSON reports to `eval/results/latest.json`. `tests/test_golden_set.py` fails CI if macro-F1 on `tests/golden_set.csv` drops below `evaluation.golden_min_macro_f1`.
- **Stage 2 — Calibrated Ensemble (`backend/engine/sentiment_engine.py`):** Blends VADER (`0.45`) and Hugging Face (`0.55`, plus multilingual XLM-RoBERTa `0.85` on Hinglish), calibrates confidence with dev-fitted temperature scaling (`T = 0.90`), marks low-confidence or conflicting reviews as `"uncertain"`, optionally queries a budgeted LLM provider via env keys when enabled, and caches predictions by `sha256(text + model_version + config_version)`.
- **Stage 3 — Food-Delivery Aspect Taxonomy & Optional Discovery (`config/food_delivery.json`, `backend/aspects/discovery.py`):** Uses a fixed 9-aspect food-delivery taxonomy (`delivery_time`, `food_quality`, `packaging`, `order_accuracy`, `delivery_partner`, `app_experience`, `customer_support`, `pricing_fees`, `offers`) with English + Hinglish phrases, negation/contrast splitting (`par`/`lekin`/`magar`), responsible-party tagging (`platform`, `delivery_partner`, `restaurant`), and an optional `POST /datasets/{id}/aspects/suggest` discovery helper.
- **Stage 4 — Fair Aggregation (`backend/aggregation/stats.py`):** Computes Wilson intervals, Bayesian shrunk scores, `"insufficient data"` guards, interval-overlap significance labels, rolling-window monthly trends, and single-dataset scoping.
- **Stage 5 — Resumable Ingestion & Jobs (`backend/pipeline/ingestion.py`):** `POST /datasets` -> `GET /datasets/{id}/preview` -> `POST /datasets/{id}/mapping` -> `POST /datasets/{id}/analyze` -> `GET /jobs/{id}`, with automatic encoding detection, skipped-rows reports, file-hash idempotency, and resumable SQLite batching.
- **Stage 6 — Reliability & Operations (`backend/core/`):** Central YAML/Pydantic config, structured JSON logs with `request_id`/`job_id`, `/api/v1` routing, rate & size limits, input sanitization, VADER-only degraded fallback if transformer loading fails, `/health` DB/model checks, and Docker support.
- **Stage 7 — Explainability & Quality Report (`backend/explain/explainer.py`):** `GET /reviews/{id}/explain` exposes model votes, matched aspect sentences, and VADER + leave-one-out transformer word highlights; `GET /datasets/{id}/quality-report` checks uncertain share, skipped share, language mix, and rating mismatches.

---

## Configuration Reference (`config/settings.yaml` & Env Vars)

| Section / Key | Default | Purpose |
| :--- | :--- | :--- |
| `evaluation.dev_ratio` / `golden_min_macro_f1` | `0.60` / `0.45` | Dev/test split and CI golden-set macro-F1 floor |
| `models.primary_hf_model` / `batch_size` | RoBERTa / `32` | Primary Transformer model and inference batch size |
| `ensemble.vader_weight` / `hf_weight` / `temperature` | `0.45` / `0.55` / `0.90` | Dev-tuned ensemble weights and calibration temperature |
| `ensemble.uncertain_confidence_threshold` | `0.50` | Below this calibrated confidence (or model disagreement), label = `"uncertain"` |
| `llm.enabled` / `max_calls_per_job` | `false` / `20` | Optional LLM second opinion on uncertain rows (`OPENAI_API_KEY` / `LLM_API_KEY` env var) |
| `aggregation.min_reviews_for_feature` / `wilson_z` | `10` / `1.96` | Minimum mentions for numeric aspect score; 95% CI z-value |
| `upload.max_file_mb` / `max_rows` / `min_words` | `10` / `10000` / `5` | CSV limits and cleaning word-count threshold |
| `api.version_prefix` / `rate_limit_requests` | `/api/v1` / `120` | Versioned API prefix and per-minute IP rate limit |

Environment variables: `APPSENSE_CONFIG_PATH`, `LOG_LEVEL`, `OPENAI_API_KEY`, `LLM_API_KEY`.

### 5. Limitations, Privacy & Data Licences
- Reviews can contain spam, fake endorsements, or extremity bias (mostly very happy or very angry customers post).
- App store / Play Store reviews mainly judge the delivery platform (`app_experience`, `customer_support`, `pricing_fees`, `offers`) rather than individual restaurants.
- Accuracy drops on Hinglish and Hindi reviews compared to English (exact measured numbers and sample sizes are shown from `eval/results/latest.json` on the Model Accuracy page).
- Monthly sentiment spikes may reflect one-off events (monsoon rain, payment outages, festivals) rather than permanent decline; timing insights are labeled `"possible"`.
- Sarcasm (*"Oh great, ice cold food after 90 minutes!"*) and complex negation can still fool NLP models (flagged as `"uncertain"` when models conflict or confidence is low).
- Sentiment measures what reviewers *feel*, not objective service quality, and star ratings (1–5) are only approximate labels.
- **No Web Scraping & Stated Licences:** Built-in `data/reviews.csv` (750 synthetic reviews labeled **SAMPLE DATA**) and `data/labeled_sample.csv` (420 human-labeled reviews) are MIT-licensed; custom CSV uploads should use public food-delivery review datasets with stated open licences (e.g. CC0 / CC BY 4.0).
