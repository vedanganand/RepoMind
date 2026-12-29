# GitHub ingestion and networking fix

## Confirmed findings

- GitHub requests originated in React: one unauthenticated metadata call, one recursive tree call, then individual raw-file downloads, capped at 120 files. Backend token authentication was unavailable to that path.
- The frontend URL regex retained only the first slash-delimited branch component. A branch such as feature/topic was incorrectly reduced to feature.
- No POST /api/repositories/github or import-job endpoint existed. Browser parsing and a source-file upload were doing acquisition instead.
- Axios defaulted to an absolute localhost:8000 URL despite a configured Vite proxy. This bypassed the proxy. Only localhost:5173 was allowed by CORS, and Vite did not enforce a strict port.
- An existing development server was observed listening on IPv6 ::1:5173. The launcher checked only IPv4, so it could start an unnecessary backend and then fail on Vite's existing-process lock. The launcher now detects either address and refuses to take over.
- A real public archive exposed a parser crash on bare except handlers: AST ExceptHandler.name may be None, and the parser attempted to join it into a qualified name. This is fixed and regression-tested.
- Manual backend startup used a different embedding cache location from the launcher, causing redundant model acquisition and long first-upload waits. The embedding cache now defaults to the same project-local storage/model_cache/hub location.
- Repository listing could backfill a folder still being extracted/indexed. It now skips folders with their active upload archive present.

The original user's historical 403/404 responses and headers were not available, so their exact historical cause cannot be reconstructed. During live browser verification, GitHub returned a primary limit failure: x-ratelimit-limit=60 and x-ratelimit-remaining=0, with a reset timestamp. That live failure is confirmed, not guessed. The backend returns GITHUB_RATE_LIMIT, retains safe headers, and blocks further requests for the current cooldown. No further live GitHub retry was attempted.

## Implemented flow

React sends URL, optional branch and an idempotency request ID to POST /api/repositories/github. The response is HTTP 202 with job_id/status. The browser polls GET /api/jobs/{id}, displays actual stages and a metadata/branch preview, and loads files/graph/index status with the completed result's backend repo_id. Cancellation uses DELETE /api/jobs/{id}. A ref guard and disabled button prevent duplicate submits; the server deduplicates active normalized owner/repository/branch requests and persists request IDs.

Two local worker threads and an eight-job admission bound isolate expensive work from the API event loop. SQLite persists job status/results/errors. Jobs interrupted by a backend process restart are marked failed with JOB_INTERRUPTED; they are not silently reported complete or automatically resumed. An individual download request has connection/read timeouts and streamed archive progress has an overall time budget.

Acquisition uses repository metadata to discover default_branch, verifies the branch, obtains its commit, and calls GitHub's documented /repos/{owner}/{repo}/zipball/{commit} endpoint. It downloads one archive, not individual source files. HTTPS redirects are restricted to api.github.com and codeload.github.com, and Authorization is added only for api.github.com. User-provided destinations outside github.com are rejected. GITHUB_TOKEN is optional, backend-only, loaded by existing settings, and never returned or logged.

The archive is streamed with a 50 MiB bound and goes through the same _process_upload pipeline as ZIP upload. Extraction rejects traversal and symlinks, limits entries and expanded size, selects Python files, parses without executing source, and builds real local embeddings/FAISS. Graph construction and repository persistence use existing implementations. Failed/cancelled processing cleans up its owned data.

Safe GET retries are limited to three attempts for transport failures and temporary server errors, with bounded delay/jitter. 401, 403, 404 and 429 do not receive automatic retries. Primary/secondary quota failures are distinguished from access-denied errors. A 404 means unavailable or inaccessible; it is not described as definitively nonexistent. Metadata is cached for 60 seconds, separated by credential identity. Connection reuse applies within each import. Quota headers are retained when archive-download headers omit them.

## Endpoints

| Method | Endpoint | Behavior |
| --- | --- | --- |
| POST | /api/repositories/github | Validates input and queues/deduplicates a job |
| GET | /api/jobs/{id} | Persisted stage, preview, result or structured error |
| DELETE | /api/jobs/{id} | Cooperative cancellation request |
| GET | /api/health/github | Configuration, last known quota/verification time, cooldown and active jobs; no external requests |
| GET | /api/health/ai | Configuration and locally known embedding/Gemini status; no generation |
| GET | /api/health/storage | Local SQLite/vector-directory status |
| GET | /api/health | Existing liveness and local configuration status |

Input/remote GitHub errors include success=false, compatible detail text and error={code,message,retryable,...}. Asynchronous failures use the same error object in the job. No raw provider error body, token, stack trace or arbitrary upstream URL is returned. DNS, proxy, CORS and connection failures cannot always be distinguished by a browser; the frontend says so rather than inventing an exact cause.

## Actual verification

- Backend suite: **83 passed**. See GITHUB_BACKEND_TESTS.xml. Covers common URLs, .git/trailing slash, default/non-main/slash branches, invalid destinations, 401/403/404/429/500/503, primary/secondary headers, network/timeouts, redirect credential stripping, metadata cache, cooldown, idempotency/cancellation, ZIP failures, unsupported files, indexing failure, symlink rejection and restart interruption handling.
- Frontend: **12 passed**, including authoritative backend IDs, job results, quota errors and cancellation. Production build passed (99 modules).
- Deterministic browser suite: six scenarios exercised ZIP, folder, demo, graph/impact, source browsing, missing-key chat, mobile/accessibility and the GitHub job UI contract. GitHub job UI uses explicit job-response fixtures and a real locally persisted repository; no browser-to-GitHub request is made.
- Real public service import: pallets/itsdangerous succeeded **without a token**: 103,998-byte archive, 15 Python files, 146 chunks, 15 graph nodes, 21 edges, three semantic search hits. The disposable repository was deleted. See LIVE_GITHUB_RESULTS.json.
- Additional live browser import: **BLOCKED by GitHub quota**. The seven-case run had six passing local cases and one failed live case. Preserve this as GITHUB_LIVE_BROWSER_TESTS.json. It is not counted as a successful live URL-to-dashboard run.
- The deterministic browser rerun is recorded separately as GITHUB_BROWSER_TESTS.json. Final outcome: six passed in 17.46 seconds; no blocked live result is relabeled as passed.
- Gemini successful generation/citations remain unverified: ingestion never invokes Gemini, and the missing-key UI behavior was exercised instead. Existing credentials were not changed.

## Changed implementation files

New: backend/app/services/github_service.py, backend/app/api/github_routes.py, backend/tests/test_github.py, frontend/src/services/api.test.js.

Updated: backend/app/config.py, backend/app/main.py, backend/app/api/repository_routes.py, backend/app/repository_processing/parsers/python_parser.py, backend/app/ai_engine/embeddings.py, frontend/src/services/api.js, frontend/src/context/RepoContext.jsx, frontend/src/components/RepositoryUpload.jsx, frontend/vite.config.js, frontend/playwright.config.js, frontend/e2e/release.spec.js, frontend/src/context/RepoContext.test.jsx, scripts/local.py, .env.example and setup/network documentation.

## External restrictions and remaining limits

A GitHub quota cannot be fixed by bypassing it. Wait until the displayed local reset time, optionally configure your own authorized backend GITHUB_TOKEN, or use ZIP upload. Public repositories do not inherently require a token: the real public import succeeded without one before quota was exhausted. Private repositories require appropriate repository access and read permissions. No token was created or exposed.

Only Python ingestion is implemented. The queue is process-local, with persistent status but no automatic resumption or distributed multi-worker coordination. Cancellation is cooperative at stage/chunk boundaries; an active HTTP read or embedding operation may finish before cancellation takes effect. Metadata and externally known quota state are process-local caches; jobs/results survive restarts. Hard-crash cross-storage transaction recovery is not certified. This remains a localhost single-user application without repository ownership authorization.

Backend direct connections currently ignore proxy environment variables deliberately; corporate proxy-only networks may need an explicitly reviewed backend proxy configuration. No TLS verification or browser security was disabled. A request's configured API base override can still bypass the proxy intentionally; leave VITE_API_URL unset for the documented setup.

## Restart

Use STOP_REPOMIND.bat for script-owned instances. If Vite is running in a separate VS Code terminal, press Ctrl+C in that owning terminal; the launcher does not kill it. Double-click START_REPOMIND.bat after ports 8000, 5173 and 5174 are free. Open http://localhost:5173. Default relative /api requests use the Vite proxy to IPv4 127.0.0.1:8000; CORS also permits both local frontend origins. Vite port 5173 is strict.

Optional root .env setting: GITHUB_TOKEN= (save your own read token locally, never in chat). Do not use GEMINI_API_KEY for GitHub. Leave VITE_API_URL unset unless deliberately using a different API origin. Existing root .env credentials are preserved.

Official contracts: [GitHub archives](https://docs.github.com/en/rest/repos/contents#download-a-repository-archive-zip), [GitHub REST troubleshooting](https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api). API limits/access rules remain authoritative.
