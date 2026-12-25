# RepoMind Phase 4 — Storage and reliability

## Delivered

- Added SQLite metadata at `storage/repomind.db` (WAL mode) for repository identity, status, source path, file/symbol/chunk counts, parse errors, and timestamps.
- Repository listing now reads persistent metadata and backfills folders created by earlier phases as `needs_reindex`.
- ZIP ingestion persists a `ready` repository record after indexing succeeds.
- Added index status, re-index, and delete endpoints.
- Re-index replaces the existing per-repository FAISS index instead of appending duplicate vectors.
- Delete removes the repository source folder, vector index, and SQLite metadata.
- Tightened repository ID validation and fixed vector-index deletion so it does not recreate the folder being deleted.
- Exposed frontend API helpers for re-index and delete.

## API additions

- `GET /api/repositories/{repo_id}/index-status`
- `POST /api/repositories/{repo_id}/reindex`
- `DELETE /api/repositories/{repo_id}`

Existing endpoints remain compatible. SQLite is initialized automatically when the repository router loads.

## Reliability notes

- SQLite uses parameterized queries and WAL mode.
- FAISS writes use temporary files followed by atomic file replacement. The index and JSON metadata are still two separate replacements, protected by a process-local lock; run a single Uvicorn worker while indexing.
- Repository files and vector indexes remain on local disk. Back up `storage/` to preserve the local installation.
- This phase does not add authentication, multi-worker distributed locking, background jobs, or cloud storage.
