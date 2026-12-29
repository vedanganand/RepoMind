# Phase 3 — frontend/backend integration

Current audit evidence is in [FINAL_RELEASE_REPORT.md](FINAL_RELEASE_REPORT.md).

ZIP upload sends the archive to FastAPI. Folder and built-in demo imports send source files to `/api/repositories/import`. GitHub URLs now use `/api/repositories/github` and persisted import-job polling, as documented in GITHUB_INTEGRATION_FIX.md. All new imports use server-side Python AST parsing, persistent SQLite metadata and FAISS indexing. React loads source/symbols, graph and index status using the returned repository ID. Sync and Delete call the backend lifecycle endpoints; startup restores repositories through the backend list API.

Live browser verification covers sample ZIP, local folder and built-in demo. The GitHub browser test uses explicit remote-acquisition fixtures, followed by real backend ingestion; live GitHub and private repositories are not certified. Only Python is supported.

See the root README for exact setup, tests and the production build command. Put Vite overrides in `frontend/.env.local`, not only the project-root `.env`.
