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

## 2. Option A — Full Docker Deployment Tutorial (Step-by-Step)

The multi-stage `Dockerfile` builds `frontend/dist` with Node 20, installs Python 3.11 + NLP dependencies (PyTorch, Transformers, NLTK, spaCy `en_core_web_sm`), and serves both the React UI and FastAPI backend on one port (`PORT`, default `8000`).

### Step 1: Install & Verify Docker
1. Install **Docker Desktop** (Windows/macOS) or **Docker Engine + Compose plugin** (Ubuntu/Linux).
2. Open a terminal in the project root (`Sentiment/`) and verify Docker is running:
   ```bash
   docker --version
   docker compose version
   ```
   *(On Windows, make sure Docker Desktop is open and shows "Engine running".)*

### Step 2: Create `.env` Configuration (Optional)
```bash
cp .env.example .env
```
*(PowerShell: `Copy-Item .env.example .env`)*  
Default values work out of the box (`PORT=8000`, `LOG_LEVEL=INFO`, `CORS_ORIGINS=*`). Edit `.env` only if you want to change the port or add optional LLM keys.

### Step 3: Build & Start with Docker Compose (Recommended)
```bash
docker compose up --build -d
```
- `--build` builds the multi-stage image from `Dockerfile` (first build takes ~3–5 minutes to install Python + PyTorch + Node packages; subsequent builds are cached).
- `-d` runs the container in the background.
- Volumes `./data`, `./config`, and `./eval` are mounted automatically so `data/appsense.db` and uploaded CSVs persist across restarts.

### Step 4: Monitor Startup Logs & Healthcheck
```bash
docker compose logs -f spicemeter
```
Wait until you see Uvicorn listening on `http://0.0.0.0:8000` (press `Ctrl+C` to exit log tailing). Then verify status & health:
```bash
docker compose ps
curl http://localhost:8000/api/v1/health
```
Expected response: JSON with `"status": "ok"` (or `"degraded"` during initial background model warm-up) and `"database": "ok"`.

### Step 5: Open the App
- **Landing Page:** `http://localhost:8000`
- **Dashboard:** `http://localhost:8000/app`
- **Swagger API Docs:** `http://localhost:8000/docs`

### Step 6: Standalone Docker Build & Run (Without Compose)
If you are deploying to a server or cloud VM without `docker-compose.yml`:

**Linux / macOS (Bash):**
```bash
# 1. Build image
docker build -t spicemeter:latest .

# 2. Run container with persistent data volume
docker run -d \
  --name spicemeter-app \
  -p 8000:8000 \
  -e PORT=8000 \
  -e LOG_LEVEL=INFO \
  -v "$(pwd)/data:/app/data" \
  --restart unless-stopped \
  spicemeter:latest
```

**Windows (PowerShell):**
```powershell
# 1. Build image
docker build -t spicemeter:latest .

# 2. Run container with persistent data volume
docker run -d `
  --name spicemeter-app `
  -p 8000:8000 `
  -e PORT=8000 `
  -e LOG_LEVEL=INFO `
  -v "${PWD}/data:/app/data" `
  --restart unless-stopped `
  spicemeter:latest
```

### Step 7: Update, Restart, or Stop
- **Rebuild after code changes:**
  ```bash
  docker compose up --build -d
  ```
- **Stop and remove container (keeps `./data` on disk):**
  ```bash
  docker compose down
  ```
- **Push image to Docker Hub (to deploy on any cloud VM / VPS):**
  ```bash
  docker login
  docker tag spicemeter:latest rohit0804/spicemeter:latest
  docker push rohit0804/spicemeter:latest
  ```

### Step 8: Common Docker Troubleshooting
- **Port 8000 already in use:** Stop any local `uvicorn` process or set `PORT=8080` in `.env` and run `docker compose up -d`.
- **First `/analyze` request takes ~10–20s:** Hugging Face RoBERTa and emotion models download/warm up once in the background after container start; subsequent requests are fast.
- **Permission denied writing `data/appsense.db`:** Ensure `./data` on the host is writable (the `Dockerfile` sets `chmod -R a+rwx /app/data /app/eval`).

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

## 4. Option C — Free Production Setup: Docker (Backend + ML) + Vercel (Frontend)

This gives you **\$0/month** static CDN hosting on **Vercel** for the React UI and a **free 16 GB RAM / 2 GiB RAM Docker container** for the FastAPI + PyTorch + RoBERTa backend (avoiding Render Free's 512 MB `OOM` limit).

### Part 1: Deploy Docker Backend + ML (Pick One Free Host)

#### Choice 1: Hugging Face Spaces Docker (16 GB RAM Free, No Credit Card)
1. Create a free Space on [Hugging Face](https://huggingface.co) → **New Space**:
   - **Space SDK:** `Docker` (Blank)
   - **Hardware:** `CPU basic (16 GB RAM, Free)`
   *(Note: `README.md` already sets `sdk: docker` and `app_port: 8000`.)*
2. Push your repo to the Space using your HF username and a **Write Access Token** (not your account password):
   ```powershell
   git remote add hf https://huggingface.co/spaces/<your-hf-username>/<your-space-name>
   git push hf main
   ```
3. Wait for the Docker build to finish. Your direct Space backend URL is:
   `https://<your-hf-username>-<your-space-name>.hf.space`
   Verify it works by opening:
   `https://<your-hf-username>-<your-space-name>.hf.space/api/v1/health`

#### Choice 2: Google Cloud Run (2 GiB RAM Free Tier)
Run from the repo root:
```powershell
gcloud run deploy spicemeter-api `
  --source . `
  --region us-central1 `
  --platform managed `
  --allow-unauthenticated `
  --port 8000 `
  --memory 2Gi `
  --cpu 2 `
  --cpu-boost `
  --min-instances 0 `
  --max-instances 1 `
  --timeout 300 `
  --set-env-vars "LOG_LEVEL=INFO,CORS_ORIGINS=*"
```
Note the printed Service URL (e.g. `https://spicemeter-api-xxxx-uc.a.run.app`).

### Part 2: Deploy Frontend on Vercel (Free)
1. Push your repo to GitHub.
2. Go to [Vercel](https://vercel.com) → **Add New → Project** and import your GitHub repo.
3. Set **Root Directory** to `frontend`.
4. Confirm build settings:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
5. Add Environment Variable:
   - `VITE_API_URL` = `https://<your-docker-backend-url>/api`
   *(Example: `https://rohit0804-sentiment-analysis.hf.space/api` or `https://spicemeter-api-xxxx-uc.a.run.app/api`. Note: `frontend/vercel.json` handles SPA route refreshes like `/app/ranking`.)*
6. Click **Deploy**.

### Part 3: Lock Down CORS on the Docker Backend (Recommended)
Once Vercel gives you your live URL (e.g. `https://spicemeter.vercel.app`), set these environment variables on your Docker host (HF Space Settings → Variables, or Cloud Run `--set-env-vars`):
```text
CORS_ORIGINS=https://spicemeter.vercel.app
CORS_ORIGIN_REGEX=https://.*\.vercel\.app
```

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

### Option 3: Google Cloud Run — Full Step-by-Step Tutorial (Free Tier)

Google Cloud Run includes an **Always Free monthly tier** (2 million requests, 360,000 GB-seconds of memory, and 180,000 vCPU-seconds per month in Tier-1 regions like `us-central1`, plus \$300 free trial credits for new accounts). It builds your multi-stage `Dockerfile` and serves both the React UI and FastAPI backend over automatic HTTPS.

#### Step 1: Create a Google Cloud Project & Enable Billing
1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a new project (e.g., `spicemeter-app`).
2. Link a billing account (required by Google Cloud even to stay within the free tier; setting `--min-instances 0` and `--max-instances 1` keeps usage within free limits when idle).

#### Step 2: Install & Authenticate Google Cloud CLI (`gcloud`)
1. Install the Google Cloud CLI from [cloud.google.com/sdk/docs/install](https://cloud.google.com/sdk/docs/install).
2. Open PowerShell in the project root (`Sentiment/`) and log in:
   ```powershell
   gcloud auth login
   gcloud config set project <YOUR_PROJECT_ID>
   ```

#### Step 3: Enable Required Google Cloud APIs
```powershell
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
```

#### Step 4: Deploy Directly from Source (Single Command)
Run this from the `Sentiment/` root folder (where `Dockerfile` lives):
```powershell
gcloud run deploy spicemeter `
  --source . `
  --region us-central1 `
  --platform managed `
  --allow-unauthenticated `
  --port 8000 `
  --memory 2Gi `
  --cpu 2 `
  --cpu-boost `
  --min-instances 0 `
  --max-instances 1 `
  --timeout 300 `
  --set-env-vars "LOG_LEVEL=INFO,CORS_ORIGINS=*"
```
*(In Bash/macOS/Linux, replace backticks `` ` `` with backslashes `\`.)*

What this does:
- **Cloud Build** uploads your repo (respecting `.dockerignore`), builds `frontend/dist` and the Python NLP image from `Dockerfile`, and pushes it to Artifact Registry.
- **Cloud Run** starts the container with `PORT` injected automatically, gives `2Gi` RAM (needed for PyTorch + Hugging Face RoBERTa), scales to `0` when idle (`--min-instances 0`), and enables startup CPU boost (`--cpu-boost`) for faster cold starts.

#### Step 5: Verify Your Live App
When the command finishes, it prints a **Service URL** such as:
`https://spicemeter-xxxxxxxxxx-uc.a.run.app`

1. Check health:
   ```powershell
   curl https://spicemeter-xxxxxxxxxx-uc.a.run.app/api/v1/health
   ```
2. Open the Service URL in your browser to use the landing page and full `/app` dashboard.

#### Step 6: Updating or Deleting Later
- **Redeploy after code changes:** Re-run the `gcloud run deploy spicemeter ...` command from Step 4.
- **View logs:**
  ```powershell
  gcloud run services logs read spicemeter --region us-central1 --limit 50
  ```
- **Delete service (stop all usage):**
  ```powershell
  gcloud run services delete spicemeter --region us-central1
  ```

> **Note on Persistence:** Cloud Run containers have an ephemeral filesystem, so the built-in 750-review sample dataset loads automatically on every cold start, while any uploaded CSV persists for the lifetime of the active container instance.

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
