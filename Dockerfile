# Stage 1: Build React + Vite frontend
FROM node:20-alpine AS frontend-builder

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Python FastAPI backend + built SPA
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8000 \
    NLTK_DATA=/usr/local/share/nltk_data \
    HF_HOME=/tmp/huggingface

WORKDIR /app

# Install system build helpers required by scientific/NLP wheels if needed
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --upgrade pip && pip install -r requirements.txt

# Pre-download lightweight NLTK + spaCy language resources into shared system paths
RUN mkdir -p /usr/local/share/nltk_data && \
    python -m nltk.downloader -d /usr/local/share/nltk_data punkt punkt_tab stopwords wordnet omw-1.4 && \
    python -m spacy download en_core_web_sm

COPY backend ./backend
COPY config ./config
COPY data ./data
COPY eval ./eval
COPY tests ./tests
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

# Ensure writable data/eval directories for non-root containers (e.g. Hugging Face Spaces uid 1000)
RUN mkdir -p /app/data/uploads /app/eval/results && \
    chmod -R a+rwx /app/data /app/eval

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD sh -c 'curl -fsS "http://localhost:${PORT:-8000}/api/v1/health" || exit 1'

CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips '*'"]
