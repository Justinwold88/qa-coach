# ADR-001: QA Coach Milestone 2 Architecture

- **Status**: Accepted
- **Date**: December 2026
- **Owner**: Justin Wold, Justin Time Software Solutions LLC

## Context
Milestone 1 established the hardened 6-pillar v2 evaluation rubric and anti-reward-hacking controls. Milestone 2 delivers a full-stack application for scoring single and batched support transcripts, persisting evaluation history, and surfacing coaching trends on Google Cloud Run.

## Decision
1. **Single-Container Cloud Run Deployment**: A multi-stage Dockerfile builds the React + TypeScript (Vite) bundle and serves it from Flask/Gunicorn on port `8080`, eliminating cross-origin configuration drift and minimizing cold-start surface area.
2. **SQLAlchemy Persistence (`DATABASE_URL`)**: Uses zero-config SQLite locally and in CI, and swaps cleanly to PostgreSQL (Cloud SQL or Neon) on Cloud Run via a single `DATABASE_URL` environment variable.
3. **Defense-in-Depth Evaluation Pipeline**: Deterministic DLP/secret/unsafe-flag pre-checks execute in Python *before* calling Gemini (`gemini-3.5-flash-lite`), transcripts are wrapped in randomized `<UNTRUSTED_DATA_...>` boundaries, and non-compensatory pillar floors (`<= 2` on FCR or Operational Rigor) cap composite scores at `69` and force `AUTO_FAIL_BLOCK`.

## Consequences
- Zero external secrets needed to run `pytest` or local demos (offline heuristic fallback activates automatically when `GEMINI_API_KEY` is unset).
- Relational queries power real-time pillar averages, routing distribution, and CSV export.
