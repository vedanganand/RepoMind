# Phase 4 — storage and reliability

Current audit evidence is in [FINAL_RELEASE_REPORT.md](FINAL_RELEASE_REPORT.md).

SQLite stores repository identity, status, source path, file/symbol/chunk counts, parse-error count, source digest and timestamps. WAL is enabled; transactions and connections are closed explicitly. Older schemas gain the source-digest column on initialization.

Each vector update writes immutable FAISS/chunk files and atomically replaces one generation manifest. Readers use that committed pair. An interrupted commit keeps the previous pair; legacy indexes lacking model metadata require re-indexing. Source changes and embedding-model changes invalidate index readiness. Re-index replaces vectors rather than appending them. Per-repository process-local locks serialize re-index and delete.

Delete removes source, vector generation and database record. Failed uploads clean up their owned data. Frontend Sync and Delete now invoke these backend operations, and repositories are restored from the server even without local browser storage.

This is a single-worker local design. There is no distributed lock, durable job queue, cross-storage crash transaction, authentication or ownership authorization. Atomic manifest replacement does not imply power-loss durability. Back up `storage/` as a unit; run one Uvicorn worker.
