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
│   ├── database.py                 # SQLite schema & cache read/write helpers
│   ├── nlp_pipeline.py             # Preprocessing, VADER, batched HF inference, aspect analysis & ranking
│   ├── evaluation.py               # Accuracy, precision, recall, F1, confusion matrices & error tagging
│   └── main.py                     # FastAPI server (CORS, validation, 6 core endpoints + /health)
├── notebooks/
│   └── appsense_pipeline.ipynb     # Step-by-step viva walkthrough notebook
├── tests/
│   ├── test_pipeline.py            # Data & NLP pipeline unit/integration tests
│   └── test_api.py                 # FastAPI endpoint tests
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
python -m venv .venv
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

### 3. Run Tests

```powershell
.\.venv\Scripts\pytest.exe -v tests/
```

### 4. Open the Viva Walkthrough Notebook

Open `notebooks/appsense_pipeline.ipynb` in VS Code or Jupyter (`pip install jupyter` if needed) using the `.venv` Python kernel.

---

## Using Your Own Public CSV Dataset & Manual Evaluation

1. **In-App CSV Upload (`Upload CSV` page):**
   - Upload any `.csv` file (up to 10 MB) with `app_name` (or `product_name`) and `review_text` (`rating` and `date` are optional—defaulting to `3` and today's date if omitted).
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

### 4. Final Ranking Formula
Each app receives a score from `-100` to `+100`:

```text
Net Sentiment     = %Positive - %Negative
Avg Feature Score = Mean of the 5 feature scores (each scaled -100 to +100)
Confidence Factor = min(1.0, ReviewCount / 50)

Final Score       = (0.6 * Net Sentiment + 0.4 * Avg Feature Score) * Confidence Factor
```

Apps with **fewer than 50 reviews** automatically get a warning badge in the UI and a proportional confidence penalty so a tiny sample cannot unfairly outrank well-reviewed apps.

### 5. Limitations
- Reviews can contain spam, fake endorsements, or promotional bias.
- Extremity bias: usually only very happy or very angry customers leave reviews.
- Sarcasm (*"Oh great, ice cold food after 90 minutes!"*) and complex negation can still fool NLP models.
- Sentiment measures what reviewers *feel* and choose to complain about, not the objective service quality.
- Star ratings are only approximate labels.
