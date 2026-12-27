# Current architecture

React/Vite calls FastAPI. ZIP upload and JSON source imports converge on one Python scanner/AST ingestion path. The backend never executes imported repository code. The scanner selects Python files, and AST symbols become retrieval chunks. Code Explorer receives actual source and symbol metadata from the server.

Sentence Transformers produces normalized embeddings; FAISS performs inner-product retrieval. Each repository uses immutable index/chunk generation files and a single atomically replaced JSON manifest naming the committed generation and embedding model. Failed commits preserve the previous pointer. Model changes and source-digest changes require re-indexing. This is a single-process design: vector operations use a process-local lock; re-index and delete are serialized per repository within that process.

SQLite records identity, status, counts, parse-error count, source digest and timestamps. Startup initializes the schema and migrates the digest column for older installations. Connections commit or roll back and close explicitly. Upload saves `ready` metadata only after indexing, and failed uploads remove their own source/index/metadata. The frontend restores persisted repositories through the list API, rather than depending on browser storage alone.

The static dependency graph includes every scanned source file and internal import edges. Impact analysis traverses incoming edges to find dependents. Function/class/call extraction exists as a library, but runtime cross-module call resolution and a complete call-graph product are not implemented.

RAG retrieves chunks, constructs file/line source metadata and invokes a configured Gemini model. Rate-limit errors alone trigger an optional fallback. Label validation rejects unknown or absent citation labels, but cannot prove a generated statement follows from the cited source.

Blocking ingestion/indexing runs in the worker thread pool, with configurable embedding CPU thread count. Imports still run synchronously from the caller's perspective; there is no durable job queue or progress endpoint. Large-scale throughput and multi-worker correctness have not been certified.

Authentication, ownership authorization, external deployment, persistent chat histories on the server, and private GitHub credentials are outside the current implementation. Local browser histories remain in localStorage. Release gates and evidence are in [FINAL_RELEASE_REPORT.md](FINAL_RELEASE_REPORT.md).

## GitHub jobs update

GitHub acquisition now runs in a bounded local worker pool with SQLite job status, progress/cancellation endpoints and one restricted archive download. Jobs interrupted by restart are failed rather than resumed. ZIP/folder imports retain their synchronous response contracts. See GITHUB_INTEGRATION_FIX.md for current networking, quota behavior and tests; it supersedes the earlier description of browser GitHub acquisition and absence of all progress endpoints.
