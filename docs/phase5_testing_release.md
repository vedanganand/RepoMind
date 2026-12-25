# RepoMind Phase 5 — Testing and Release Readiness

## Scope

Phase 5 adds a repeatable backend test pass, fixes test collection issues, and records the release validation steps. RepoMind remains Python-repository-only for this release.

## Changes in this phase

- Converted the old ingestion script-style test into a normal pytest test.
- Corrected the expected chunk count: the sample repository has 8 extracted symbols and 7 retrieval chunks (the module-level import-only structures are not separate chunks).
- Made Gemini SDK and FAISS imports lazy. Ingestion, API import, and tests that do not perform vector operations can run without loading these optional runtime dependencies. Actual indexing still requires FAISS and sentence-transformers; Gemini answers still require the Google GenAI SDK and a valid API key.
- Added an API route-registration smoke test.
- Kept the Gemini model IDs configurable through `.env`; model availability and quota must be verified against the Google AI Studio account before a live demo.

## Validation performed in the build environment

- `python -m compileall -q backend` — passed.
- `python -m pytest -q backend/tests` — 21 tests passed.
- `from backend.app.main import app` — passed; FastAPI app imported and routes registered.
- Frontend `npm ci --no-audit --no-fund && npm run build` — not completed; dependency installation timed out. Frontend production build therefore remains unverified.
- Live Gemini request — not performed; no API key was supplied in this environment.
- End-to-end ZIP upload, FAISS indexing/search and browser workflow — not performed; the required runtime model packages and frontend dependencies were not fully installed here.

## Local release checklist

1. Create `.env` from `.env.example` and add a valid `GEMINI_API_KEY`.
2. Confirm the configured `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL` are available to the API key. Do not assume the sample names are universally enabled.
3. Install backend dependencies: `pip install -r backend/requirements.txt`.
4. Run `python -m compileall -q backend` and `python -m pytest -q backend/tests`.
5. Start one backend worker: `uvicorn backend.app.main:app --reload`.
6. Check `http://localhost:8000/api/health` and `http://localhost:8000/docs`.
7. Install frontend dependencies with `cd frontend && npm ci`, then run `npm run build` and `npm run dev`.
8. Upload a small Python ZIP. Confirm the repository appears, source files load, graph/impact endpoints respond, and a question returns grounded file/line citations.
9. Re-index the repository and verify the chunk count does not double.
10. Delete the test repository and confirm its metadata, source folder and vector index are removed.
11. Only merge to the shared `main` branch after all local checks above pass.

## Known limitations

- Only Python source files are ingested from ZIP uploads.
- GitHub and local-folder frontend import paths remain legacy client-side flows; the supported backend-authoritative path is ZIP upload.
- SQLite and FAISS operations are intended for a single backend worker. The in-process lock does not coordinate multiple Uvicorn workers.
- Gemini model names, API access, rate limits and fallback behaviour need a live credential test.
- Frontend build and full browser end-to-end flow remain pending because npm dependency installation timed out in this environment.
