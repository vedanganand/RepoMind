# RepoMind 2.0 — final release-readiness report

Audit date: 2026-12-25 UTC. Target name supplied by the requester: RepoMind 2.0.

## Assessment

**NOT READY for a public or multi-user production release.** The exercised local Python repository workflows pass the checks below after the audit fixes. Authentication, repository ownership authorization, live Gemini answer quality, production concurrency/recovery and a reproducible backend dependency lock remain release gates. No unexecuted check is marked verified.

The actual project is the inner `RepoMind-main/` directory containing `backend/` and `frontend/`. There is no Git metadata in this supplied workspace, so no commit/tag or clean-diff assertion can be made. The requested `docs/PROGRESS.md` and `docs/IMPLEMENTATION_PLAN.md` do not exist anywhere in this checkout. Consequently, a feature-by-feature attestation against those exact documents is impossible. This audit inspected the implementations and the available `integration_implementation_plan.md`, phase 3–5 documents and README instead. Planned items were not treated as completed features.

The source still identifies the API as 1.1.0 and the frontend package as 0.1.0. Those identifiers were not changed to imply a production 2.0 release. Align release versions and a tag after the outstanding gates are resolved.

## Actual verification results

| Check | Actual outcome | Evidence |
| --- | --- | --- |
| Existing backend baseline | 21 passed before changes | Initial `python -m pytest backend/tests -q` execution |
| Final backend unit/API integration suite | **43 passed**, zero failed, 11.25 s in recorded final run | [BACKEND_TEST_RESULTS.xml](BACKEND_TEST_RESULTS.xml) |
| Backend compile check | Passed | `python -m compileall -q backend`, exit 0 |
| Backend dependency consistency | Passed: `No broken requirements found` | `python -m pip check`; this is not a vulnerability scan |
| Clean locked frontend installation | Passed, 120 packages installed | Final `npm ci --no-audit --no-fund`, exit 0 |
| Frontend tests | **8 passed**, zero failed | [FRONTEND_TEST_RESULTS.json](FRONTEND_TEST_RESULTS.json) |
| Production frontend build | Passed, Vite 8.4.6, 99 modules | `npm run build`, exit 0; JS 309.96 kB / 99.98 kB gzip; CSS 32.07 kB / 6.39 kB gzip |
| Browser end-to-end tests against production preview | **6 passed**, zero skipped/failed/flaky, 69.58 s | [BROWSER_TEST_RESULTS.json](BROWSER_TEST_RESULTS.json) |
| Automated accessibility | No axe violations in tested states | Browser checks on landing, upload, empty dashboard, populated explorer, missing-key chat and populated demo graph |
| Responsive layout | Passed the asserted 390×844 checks | Upload, empty dashboard and populated demo graph; no horizontal document overflow in those states |
| Real semantic retrieval / SQLite integrity | Passed, no embeddings/vector/HTTP/database mocks | [RELEASE_RUNTIME_RESULTS.json](RELEASE_RUNTIME_RESULTS.json), `python -m backend.tests.live_release_check` |
| Real backend process restart | Passed: persisted metadata, source and FAISS generation survived; test repository deleted | [RESTART_CHECK_RESULTS.json](RESTART_CHECK_RESULTS.json) |
| Frontend dependency advisory audit | Zero reported vulnerabilities, including development dependencies | [FRONTEND_DEPENDENCY_AUDIT.json](FRONTEND_DEPENDENCY_AUDIT.json) |
| Live Gemini success, live citations and account quota/fallback | **NOT VERIFIED** | No `GEMINI_API_KEY` was configured; real missing-key HTTP 503 and UI handling were exercised |
| Live public/private GitHub service access | **NOT VERIFIED** | GitHub acquisition responses are explicit browser fixtures; downstream ingestion is real. Private GitHub support is absent |
| Production load, multi-worker, crash/power-loss recovery | **NOT VERIFIED / unsupported** | Local smoke measurements and interrupted-manifest unit test only |

Backend API integration tests use temporary real SQLite and real FAISS with deterministic **test-only embeddings** and, for answer-response tests, a **test-only LLM response**. Provider fallback unit tests also use test doubles. These do not certify actual model quality. Separately, browser ZIP/folder/demo imports and the live retrieval check used the downloaded real `all-MiniLM-L6-v2` model and actual persisted FAISS indexes. No mock answers or embeddings were introduced into application production code.

The six browser scenarios are:

1. Sample ZIP upload, dashboard, source selection, symbol filtering/jump/highlight, graph/isolated files, impact, real missing-key chat error, Sync, restoration after clearing browser storage, and Delete/404 verification. Includes loaded explorer/chat accessibility scans and collection of browser JavaScript errors.
2. Public GitHub acquisition using explicit remote fixtures, followed by real backend persistence and file retrieval.
3. Upload/dashboard mobile viewport checks.
4. Landing/upload/dashboard automated accessibility checks.
5. Built-in demo ingestion, six graph files, actual dependency impact, graph accessibility and mobile overflow checks.
6. Local folder ingestion with a reachable dependency cycle, graph render/filter, target impact, keyboard node activation and view reset.

## Feature verification matrix

“Verified” below is limited to the exact checks described. It does not imply all language constructs, error paths, browsers or deployment environments were covered.

| Feature or historical claim | Implementation inspected | Status and checks actually passed |
| --- | --- | --- |
| Python scanner / ignored directories | `repository_processing/file_scanner.py` | Verified sample discovery and source-ingestion tests; graph now uses the same scanner policy |
| AST definitions, decorators and chunk line ranges | `parsers/python_parser.py`, `ingestion.py` | Verified parser/chunker tests and live sample retrieval; explorer metadata contract tested |
| ZIP ingestion and automatic indexing | `api/repository_routes.py` | Verified real browser upload and HTTP integration lifecycle |
| Archive safety and limits | `_safe_extract`, upload endpoint | Verified invalid archive, traversal, empty/non-Python archive, upload byte limit, entry limit and extracted-size limit with reduced test thresholds; no exhaustive ZIP fuzzing |
| Parse-error reporting / persistence | ingestion + SQLite | Count/list contract corrected; ordinary and failure upload integration checks passed; not all malformed encodings were tested |
| Per-repository embedding/index persistence | embeddings + vector store | Verified real 384-dimensional model, 7 sample chunks and actual process restart |
| Replace rather than append on re-index | vector store + endpoint | Verified repeated chunk count in integration tests and live check |
| Atomic index/metadata visibility | vector generation manifest | Verified simulated manifest-commit failure preserves previous generation; not a power-loss durability guarantee |
| Stale source/model detection | source digest + manifest | Verified changed-source HTTP 409, model-change stale status, and edits during re-index cannot claim readiness |
| Repository listing / SQLite persistence | database + list endpoint | Verified CRUD, connection reopening, actual process restart and browser restoration without local storage |
| Repository deletion | endpoint + React context | Verified source/index/row cleanup; failed frontend delete retains state; missing source folder can still be cleaned up |
| Graph edges and isolated files | dependency extractor + graph route | Verified directed edges, relative submodule imports, preserved package namespace, isolated sample files and browser demo graph |
| Impact traversal / shortest depth | impact analyzer + route | Verified existing unit tests, real dependency fixture, demo impact and unknown-file 404 |
| Function/class/call extraction library | `function_mapper.py` | Existing unit tests passed for their fixtures; complete runtime call resolution is not implemented or certified |
| Backend-authoritative React integration | context/API client | Verified ZIP, folder and demo workflows; GitHub acquisition fixture reaches same backend pipeline |
| Dashboard Sync / Delete / Status plumbing | Dashboard + context | Sync/Delete checked in real browser and unit tests; index status checked repeatedly via API; not every possible UI status transition was tested |
| Source browsing / filtering / navigation | CodeExplorer + symbol API | Verified actual source, symbol names, filtering and line highlighting; async/qualified-name contract unit tested |
| Citation navigation | SourceCitation + context | Verified frontend test passes exact repository/file/start/end line; successful live Gemini citation click-through remains unverified |
| Retrieval relevance | retriever/vector store | Verified greeting query ranks `greetings.py::say_hello`, lines 1–2, first; broad retrieval-quality benchmark not performed |
| Gemini configuration errors | LLM + question route + chat UI | Verified actual missing-key 503 and visible error without fabricated answer |
| Rate-limit fallback | LLM provider control flow | Verified **unit tests only**: fallback on 429 and not on unrelated failure; no live provider certification |
| Citation-label validation | RAG pipeline | Verified invalid label refuses whole generated answer and no fabricated source card; semantic entailment remains unverified |
| Responsive UI / accessibility | CSS + components | Verified stated viewport and automated axe states; not a full manual assistive-technology audit |
| Background processing | thread-pool ingestion | Blocking work off event loop verified by live health requests; durable background queue/progress is not implemented |
| Authentication / per-repository authorization | all routers + database schema | **Absent**: endpoints have no identity dependency and records have no owner field. Unauthenticated local calls succeed; not release-ready for multiple users |
| Dependency / release documentation | manifests + docs | Frontend clean install/build/audit passed and stale documentation corrected; backend full lock and release version alignment remain open |

## Fixes made during this audit

- Fixed the upload/re-index SQLite binding error: ingestion returns a parse-error list, whereas SQLite stores an integer count. A successful index could previously be followed by failed metadata persistence and cleanup.
- Removed the duplicate GET `index-status` registration. A method/path uniqueness test now prevents recurrence.
- Made ZIP Sync call backend re-index even when the frontend has no chunk array. Made Delete call the backend before discarding local state, and surface failures.
- Restored persisted repositories from the backend list API, preserved the selected repository, and kept failed/missing-source entries visible with an error and deletion action.
- Unified folder, public-GitHub acquisition and demo source ingestion through a server-authoritative source-import endpoint. Client regex analysis is no longer authoritative for new imports.
- Repaired explorer symbol names/qualified names/arguments/async flags and file line counts. Removed the ZIP display-name field that had no effect.
- Added all scanned files to the graph, including files without edges. Resolved `from . import module` imports and retained a single Python package's namespace rather than stripping its package directory.
- Used a common source root and scanner policy across ingestion, graph and impact; unknown impact targets now return 404.
- Fixed cycle-driven repeated graph traversal by comparing the bounded stored depth. Added a real browser fixture with a reachable cycle.
- Replaced independent index/chunk file swaps with immutable generations and one atomic manifest pointer. Recorded embedding model identity; legacy generations require re-indexing.
- Added source-digest freshness checks and HTTP 409 for stale/missing question indexes; source edits during re-index are detected. Index IDs are validated without aliasing distinct unsafe strings, and index reads no longer create empty directories.
- Prevented external chunk payloads from creating orphan indexes or replacing persisted source authority. The compatibility `/index` route now re-indexes source and requires an existing repository.
- Closed SQLite connections explicitly and added an additive source-digest schema migration. Serialized re-index/delete within the process. Missing source folders no longer make metadata/index cleanup impossible.
- Moved expensive ZIP/source ingestion into the thread pool and bounded embedding CPU threads. Measured health responsiveness during actual indexing.
- Rejected generated answers with absent/unknown source labels instead of merely deleting a fabricated label while leaving its unsupported claim. Return only actually cited retrieved sources.
- Removed unverified hard-coded Gemini model IDs from configuration and UI instructions. Model selection must be explicit for the user's account. Provider failures have handled messages, and fallback failures are wrapped consistently.
- Removed invented zero symbol counts when the graph API does not provide counts, and labeled retrieval scores as cosine similarity rather than percentage confidence.
- Added visible errors to failed demo entry points and impact requests, rather than treating impact failure as zero affected files.
- Fixed mobile demo-footer overflow, keyboard upload activation, input labels, focus outlines, graph keyboard controls, contrast, heading order and landing-page landmarks. Marked the static landing preview as illustrative and removed multi-language ingestion claims.
- Updated router/build/test dependencies, fixed advisory findings, added frontend/browser/accessibility test tooling and verified a clean lockfile install. Added `httpx` to backend requirements for API integration tests.
- Replaced empty API/architecture/project-plan documents, updated README/setup and phase documents, and distinguished historical plans from current verification evidence.

## Real-model measurements

Measurements are from one Windows machine, one API worker and a small fixture. They have no production baseline or statistical confidence interval.

- Warm API sample ZIP upload: **0.4094 s**, 2 files, 7 chunks.
- First search in a separate local process, including model initialization: **25.9491 s**.
- Warm semantic searches: **0.0223, 0.0221, 0.0196 s**.
- Top hit for “say hello to someone by name”: `greetings.py`, `say_hello`, lines 1–2, score **0.4687638**. A score is similarity, not a probability of correctness.
- Fifty-chunk import: **0.8670 s**. During it, **16** health requests succeeded; maximum observed latency **0.0064 s**.
- SQLite `PRAGMA integrity_check`: **ok**.

An earlier measurement using `localhost` showed approximately two seconds of address fallback on this machine. Direct IPv4 health checks were approximately 4–9 ms; the final runtime script uses `127.0.0.1`. Cold model initialization remains substantial. None of these measurements certifies large-repository throughput or absence of all performance regressions.

## Remaining limitations and release gates

1. **Production blocker: no authentication or repository ownership enforcement.** Source/list/question/delete/index endpoints are accessible to any caller who can reach the service. Add identity and owner checks to every repository operation and test isolation before a shared deployment. CORS does not supply that missing identity layer.
2. **AI acceptance remains incomplete.** No live Gemini success, account-specific model availability, quota exhaustion/fallback, adversarial prompt evaluation or semantic citation-quality review was possible without a key. Valid labels alone do not prove each statement is supported.
3. **Single-process lifecycle design.** No distributed locks, durable job queue or transaction spans SQLite, files and vectors. Delete failure midway, disk exhaustion, power loss and concurrent read/delete recovery are not fully certified. A manifest pointer is not a cross-storage transaction.
4. **Language/import/call scope.** Only Python is supported. Dynamic imports, namespace/package layouts beyond the tested fixtures, arbitrary `sys.path` behavior and complete runtime call graphs are not certified. Function/class chunks can omit module-level context when definitions are present and may overlap; large definitions may exceed model context/truncation limits.
5. **Acquisition limits.** Private GitHub is unsupported. Live public GitHub CORS/rate-limit/network behavior was not tested; acquisition is capped at 120 supported source files. Large folder/JSON imports still incur request-body memory costs; there are no per-user quotas or rate limits.
6. **Scale and usability limits.** Graph/source payloads are computed on demand and whole source files are loaded into the browser. No pagination, code virtualization, large-scale load benchmark or exhaustive viewport/browser/keyboard/screen-reader certification was performed.
7. **Packaging/deployment.** Backend dependencies are not fully pinned or vulnerability-scanned. Frontend dependency advisories are a point-in-time npm result, not proof of application security. No deployment, TLS, CI pipeline, migration rollback or backup/restore disaster test was run. Existing empty service/schema scaffolding is unused, not a completed service layer.
8. **Audit source/version gap.** The two requested completion-tracking documents and Git history were absent. A comprehensive attestation against their unseen claims is not possible. API/frontend release version identifiers still need alignment after a release decision.

## Setup and reproduction

Use the inner project root. Audited environment: Windows PowerShell, Python **3.14.2**, Node **24.15.0**, npm **11.12.1**, headless installed Microsoft Edge. Key Python versions: FastAPI 0.125.0, Starlette 0.50.0, Pydantic 2.12.5, NumPy 2.4.0, FAISS CPU 1.16.1, Sentence Transformers 6.3.0, Torch 2.15.0, Google GenAI 3.7.0, httpx 0.28.1, pytest 9.2.0. This records the tested environment; it is not a portable backend lock.

1. Create/activate a virtual environment; `python -m pip install -r backend/requirements.txt`.
2. Copy `.env.example` to `.env`. Set a real key and an account-supported `GEMINI_MODEL` for live answers. Optional fallback must also be account-supported. Missing key/model is intentionally a handled error.
3. For the downloaded audit cache, set `HF_HOME` to `<project>/storage/model_cache`. Set `HF_HUB_OFFLINE=1` only after the complete model is cached. Keep `EMBEDDING_CPU_THREADS=2` initially.
4. Start a single API worker: `python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000`. Check `/api/health` and `/docs`. Liveness does not certify provider readiness.
5. In `frontend/`, run `npm ci`. Optional Vite overrides belong in `frontend/.env.local`; the root `.env` is for Python. Default API is `http://localhost:8000` and allowed browser origin is `http://localhost:5173`.
6. Run `npm run dev` for development. For audited browser checks use `npm run build`, then `npm run preview -- --host 127.0.0.1 --port 5173 --strictPort`, and open `http://localhost:5173`.
7. ZIP the contents of `sample_repositories/python_demo` and upload it. Confirm 2 files and 7 chunks, browse symbols, open Graph, Sync and Delete. The built-in demo provides real internal dependencies; the small sample has no internal import edge.
8. Run the exact test commands in the table and root README. Playwright uses installed Edge (`channel: 'msedge'`); adapt that channel explicitly for other environments. The browser missing-key test expects Gemini to remain unconfigured. Run live-provider acceptance separately with valid credentials.
9. Re-index legacy vector folders lacking manifests and repositories marked stale/needs_reindex. Back up sources, SQLite and vector data together. Tests and runtime checks clean up their own repositories.

## Execution notes

The first restricted npm install failed with `Exit handler never called`; the authorized network-enabled install and final clean `npm ci` passed. A restricted model download failed DNS resolution and lacked a complete cache; the authorized download succeeded and final real-model checks used its cache. One restricted Windows FAISS import produced native exception `0xc0000008`; final recorded backend tests passed outside that sandbox. Earlier browser runs exposed actual mobile and accessibility failures; those were fixed before the recorded passing results. No such failed/interrupted run was counted as a pass.

A real process-restart check confirmed the audit-owned repository's SQLite row, source contents and FAISS generation survived a different Uvicorn process, followed by successful deletion. Audit-created repositories were removed; application servers used for verification were stopped when the audit finished.

**Release decision: keep this as a tested local candidate. Do not label the absent authorization layer, live AI acceptance, multi-worker recovery or unseen completion claims as verified.**
