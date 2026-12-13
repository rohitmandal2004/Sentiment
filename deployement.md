# SpiceMeter Deployment Guide

This guide covers step-by-step deployment for **SpiceMeter** (FastAPI + React/Vite).

The repository is configured for **single-container full-stack deployment** (FastAPI serves both `/api/*` endpoints and the built React SPA from `frontend/dist`), as well as **split deployment** (Vercel frontend + Render/Railway backend).

---

## 1. Pre-Deployment Verification (Local)

Run these checks from the project root before deploying:

### Step 1: Build the Frontend
```bash
cd frontend
npm ci
npm run build
cd ..
```
Verify `frontend/dist/index.html` is generated without errors.

### Step 2: Run the Backend Test Suite
```bash
pytest -q
```
All tests should pass (`57 passed`).

### Step 3: Test Full-Stack Production Mode Locally
With `frontend/dist` built, start the FastAPI server directly (without Vite dev server):
```bash
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```
Open `http://localhost:8000` in your browser:
- Landing page loads at `/`
- Dashboard loads at `/app`
- Health endpoint returns `200 OK` at `http://localhost:8000/api/v1/health`

---

## 2. Option A — Docker / Docker Compose (Recommended Full-Stack)

The multi-stage `Dockerfile` builds `frontend/dist` with Node 20, installs Python 3.11 + NLP dependencies (NLTK & spaCy `en_core_web_sm`), and serves everything on one port (`PORT`, default `8000`).

### Step 1: Create Environment File (Optional)
```bash
cp .env.example .env
```
Edit `.env` if you want to customize `PORT`, `LOG_LEVEL`, or optional LLM keys.

### Step 2: Build and Start Container
```bash
docker compose up --build -d
```

### Step 3: Verify Container & Healthcheck
```bash
docker compose ps
curl http://localhost:8000/api/v1/health
```
Open `http://localhost:8000` in your browser. Data (`data/appsense.db` and uploaded CSVs) persists in the mounted `./data` volume.

### Step 4: Stop Container
```bash
docker compose down
```

---

## 3. Option B — Deploy on Render (Single Full-Stack Web Service)

1. Push your repository to **GitHub** (or GitLab).
2. Log in to [Render](https://render.com) and click **New + → Web Service**.
3. Connect your repository.
4. Configure the service:
   - **Environment**: `Docker`
   - **Branch**: `main`
   - **Instance Type**: `Standard` (recommended for PyTorch + Hugging Face RoBERTa RAM usage; ~2 GB RAM+)
   - **Health Check Path**: `/api/v1/health`
5. Add Environment Variables (under **Environment**):
   - `LOG_LEVEL` = `INFO`
   - `CORS_ORIGINS` = `*` (or your custom domain)
   - *(Render automatically injects `PORT`; the `Dockerfile` reads `${PORT:-8000}` automatically.)*
6. *(Optional)* Attach a **Persistent Disk** mounted at `/app/data` so `appsense.db` and uploaded CSVs survive redeploys.
7. Click **Create Web Service**. Once live, open `https://<your-service>.onrender.com`.

---

## 4. Option C — Split Deployment (Vercel Frontend + Render/Railway Backend)

Use this option if you want static CDN hosting for the React UI on Vercel and a dedicated Python container for the FastAPI NLP backend.

### Part 1: Deploy Backend (Render or Railway)
1. Deploy the repo using `Dockerfile` (as in Option B) on Render or Railway.
2. Note your backend URL, e.g. `https://spicemeter-api.onrender.com`.
3. Set `CORS_ORIGINS` on the backend to your Vercel domain (after Part 2), e.g.:
   ```text
   CORS_ORIGINS=https://spicemeter.vercel.app
   ```

### Part 2: Deploy Frontend on Vercel
1. Go to [Vercel](https://vercel.com) → **Add New → Project** and import your GitHub repo.
2. Set **Root Directory** to `frontend`.
3. Confirm build settings:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Add Environment Variable:
   - `VITE_API_URL` = `https://spicemeter-api.onrender.com/api`
   *(Note: `/api` is mounted by `backend/main.py`; `frontend/vercel.json` handles SPA route refreshes like `/app/ranking`.)*
5. Click **Deploy**.

---

## 5. Free Deployment Options (ML / PyTorch Friendly)

> **Important RAM Note:** SpiceMeter loads PyTorch + Hugging Face RoBERTa + DistilRoBERTa (~1.5–2 GB RAM). Standard 512 MB free tiers (like Render Free) will run out of memory (`OOM`). Use one of the free options below instead.

### Option 1: Hugging Face Spaces — Docker (Best 100% Free Full-Stack Option)
- **Specs:** 16 GB RAM, 2 vCPU, **\$0/month**, no credit card required.
- **Note:** Do **not** use a Gradio `app.py` — SpiceMeter is a full-stack React + FastAPI app, so select **Docker** as the Space SDK. `README.md` already includes `sdk: docker` and `app_port: 8000`.
- **How to deploy:**
  1. Create a free account at [Hugging Face](https://huggingface.co) → **New Space**.
  2. Choose **Space SDK: Docker** (Blank) and Hardware: **CPU basic (16 GB RAM, Free)**.
  3. Push this repository to your Hugging Face Space remote:
     ```bash
     git remote add hf https://huggingface.co/spaces/<your-username>/<your-space-name>
     git push hf main
     ```
     *(When prompted for a password, use a Hugging Face Access Token with `write` permission.)*
  4. Hugging Face Spaces reads `sdk: docker` and `app_port: 8000` from `README.md`, builds the multi-stage `Dockerfile`, and launches your full React + FastAPI app automatically.

### Option 2: Oracle Cloud Always Free VM (Full Control)
- **Specs:** Up to 24 GB RAM / 4 Arm OCPUs (Ampere A1) Always Free (\$0/month; card required for identity check).
- **How to deploy:**
  1. Provision an Ubuntu VM on Oracle Cloud Always Free tier and open ports `80`/`443` (or `8000`).
  2. Install Docker + Docker Compose and clone your repo.
  3. Run `docker compose up --build -d`.
  4. *(Optional)* Put Caddy or Nginx in front for automatic HTTPS.

### Option 3: Google Cloud Run (Free Tier) + Vercel (Frontend)
- **Backend (Cloud Run):** Free tier includes 2M requests/month and configurable 2 GB RAM (`--memory 2Gi`), scaling to zero when idle.
  ```bash
  gcloud run deploy spicemeter --source . --port 8080 --memory 2Gi --allow-unauthenticated
  ```
- **Frontend (Vercel / Cloudflare Pages):** 100% free static hosting for `frontend/dist` (set `VITE_API_URL` to your Cloud Run URL + `/api`).

---

## 6. Environment Variables Reference

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8000` | Port Uvicorn binds to (auto-set by Render/Railway/Cloud Run; set `7860` on HF Spaces) |
| `LOG_LEVEL` | `INFO` | Backend structured logging level |
| `CORS_ORIGINS` | `*` | Comma-separated allowed frontend origins |
| `VITE_API_URL` | `/api` | Frontend build-time API base URL (only needed for split hosting) |
| `OPENAI_API_KEY` | *(empty)* | Optional LLM key (disabled by default in `config/settings.yaml`) |
| `LLM_API_KEY` | *(empty)* | Optional generic LLM key |

---

## 7. Post-Deployment Smoke Checklist

1. `GET /api/v1/health` returns `200` with `"database": "ok"`.
2. Landing page `/` loads live numbers in **Live Sentiment Preview** and **Current Dataset Snapshot**.
3. Dashboard navigation works across `/app`, `/app/ranking`, `/app/compare`, `/app/try-it`, `/app/apps`, `/app/model-accuracy`, `/app/limitations`, and `/app/upload` (including hard browser refresh on each route).
4. **Try It** (`POST /api/analyze`) returns RoBERTa + VADER + Emotion predictions.
5. **CSV / PDF Export** buttons download `spicemeter_analysis.csv` and `spicemeter_report.pdf`.
