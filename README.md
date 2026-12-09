# QA Coach — Milestone 2 (Full-Stack AI Evaluation Platform)

Full-stack React + TypeScript + Python/Flask application implementing the **QA Coach v2** 6-pillar J.D. Power-anchored rubric and anti-reward-hacking guardrails, packaged for **Google Cloud Run**.

## Quick Start (Local)

### 1. Backend API (Flask + SQLite)
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
GEMINI_API_KEY="your-key-optional" python3 wsgi.py
```

### 2. Frontend (React + TypeScript + Vite)
```bash
cd frontend
npm install
npm run dev
```

### 3. Run Tests
```bash
PYTHONPATH=backend pytest -v backend/tests
cd frontend && npm run typecheck && npm run build
```

## Deploy to Google Cloud Run
```bash
gcloud run deploy qa-coach \
  --source . \
  --region us-west1 \
  --allow-unauthenticated \
  --set-env-vars "GEMINI_MODEL=gemini-3.5-flash-lite,DATABASE_URL=postgresql+psycopg://USER:PASS@HOST/DB" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
```
