# RepoMind Integration Implementation Plan (Python-only MVP)

> Historical implementation plan. Current verification status and actual acceptance results are in [FINAL_RELEASE_REPORT.md](FINAL_RELEASE_REPORT.md). Planned items below are not completion claims.

## Source of truth and scope
- Source of truth: uploaded `repomind.zip`.
- Language scope: Python only.
- Frontend remains React/Vite; backend remains FastAPI.
- Gemini generates answers; Sentence Transformers creates embeddings; FAISS performs vector search.

## Phase 1 — Unify repository ingestion (highest priority)
1. Upload a ZIP to FastAPI.
2. Validate ZIP size, entry count, extraction size and member paths.
3. Extract only `.py` files into `storage/repositories/{repo_id}`.
4. Run the backend scanner and Python AST parser.
5. Create symbol-aware function/class chunks with accurate line metadata.
6. Index chunks in FAISS.
7. Return repository ID and indexing summary.
**Acceptance:** one ZIP upload produces a searchable FAISS index without browser-side parsing.

## Phase 2 — Expose code intelligence
1. Add graph endpoint backed by Python import extraction.
2. Add impact endpoint backed by the directed dependency graph.
3. Add file/symbol listing endpoint.
4. Verify edge direction and impact traversal with fixture repositories.
**Acceptance:** graph and impact endpoints return valid JSON for the uploaded repository.

## Phase 3 — Connect React to backend
1. Replace client-side `repoAnalyzer.js` as the source of truth with upload API.
2. Save returned `repo_id` in RepoContext.
3. Load file/symbol lists from backend.
4. Render backend graph and impact responses.
5. Keep chat calling the existing `/api/questions/ask`.
**Acceptance:** user can upload once, then browse, ask, graph and impact against the same backend repository ID.

## Phase 4 — Reliability and persistence
1. Add SQLite repository records and indexing state.
2. Add background tasks for larger repositories.
3. Make FAISS index/metadata writes atomic.
4. Add delete/re-index lifecycle endpoints.
5. Add upload quotas, authentication and per-repository authorization.
**Acceptance:** repository metadata survives backend restarts and users cannot cross-access repository data.

## Phase 5 — Quality and release
1. Unit tests for scanner, AST parser, chunker, imports, graph and impact.
2. API integration tests using temporary ZIP fixtures and mocked embeddings/LLM.
3. Real Gemini smoke test using a developer-provided API key.
4. Frontend production build.
5. End-to-end demo script and setup documentation.

## Team ownership
- Manthan: scanner, AST parser, chunking and ingestion correctness.
- Sudhanshu: embeddings, FAISS, Gemini, retrieval and RAG.
- Darsh: imports, call mapping, dependency graph and impact.
- Vedang: React integration, upload flow, visualizations and end-to-end coordination.

## Current Phase 1 implementation in this package
- Python-only scanner.
- AST-symbol-aware ingestion chunks.
- ZIP upload endpoint with path traversal and size checks.
- Automatic FAISS indexing after ingestion.
- Repository listing and file/symbol endpoints.
- Graph and impact endpoints.
- FastAPI router registration.
- A focused Python ingestion test.

## Current remaining work
- Authentication and per-repository ownership authorization.
- Durable background jobs, distributed lifecycle locking and crash recovery across source/vector/database stores.
- Live Gemini generation, account-specific model availability and semantic citation quality.
- Live public/private GitHub acquisition validation; private GitHub support is absent.
- Complete runtime function-call relationship resolution.
- Backend dependency locking, deployment and large-scale load/recovery testing.

Python ingestion, SQLite metadata, the frontend production build and the measured local browser workflows have passed the checks identified in the final report. These statements do not certify untested variants or production deployment.
