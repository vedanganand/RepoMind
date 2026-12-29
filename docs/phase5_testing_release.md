# Phase 5 — testing and release

The prior snapshot recorded 21 backend tests and an unverified frontend build. Those numbers are historical. Use [FINAL_RELEASE_REPORT.md](FINAL_RELEASE_REPORT.md) and its linked raw result artifacts for this audit's actual results and remaining release gates.

Run backend pytest, frontend Vitest, the production build, dependency checks and Playwright as described in the root README. Browser checks use a production preview and real FastAPI/SQLite/FAISS/embedding operations. The Gemini configuration error is tested without a key; successful live answers are not certified.

The opt-in `python -m backend.tests.live_release_check` separately exercises actual semantic retrieval, SQLite integrity, cleanup and a small concurrent health measurement. It is not a production load test.

Do not call this a public or multi-user release until authentication/ownership authorization, production concurrency/recovery and real Gemini quality gates are completed. A passing local test suite alone does not meet those gates.
