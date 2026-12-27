# API Offline — verified repair

## Actual cause

At the start of this task, a Vite frontend was listening on IPv6 ::1:5173 and **nothing was listening on backend port 8000**. Both direct backend health calls failed with ConnectError, while the Vite /api/health proxy returned HTTP 502. The frontend was correctly unable to reach an API; this was not a Gemini/GitHub credential error.

The existing launcher refused all startup when frontend port 5173 was occupied. Thus a frontend started separately could prevent the launcher from starting the missing backend. The UI compounded this by checking health only once, with no automatic recovery after backend startup. Other operations could also mark the connection online without checking health. Historical reasons for a previously exited process cannot be proven from absent terminal history; no dependency/import crash was observed during this task.

## Changes

- scripts/local.py now recognizes this workspace through a non-secret workspace identity. It may reuse an independently running, verified frontend and start the missing backend. It refuses unrelated/outdated port owners and does not kill them.
- Backend readiness is awaited before creating a new frontend. Both direct health and the frontend proxy must return the matching workspace's health schema before the browser opens.
- GET /api/health is async, lightweight liveness only: no database query, provider call, embedding/index initialization, filesystem readiness check or thread-pool wait. Optional diagnostics are separate at /api/health/ai, /api/health/storage, /api/health/embeddings and /api/health/github.
- useBackendHealth centralizes actual connection detection with Connecting, Online, Offline, Reconnecting and Degraded states. It validates HTTP success and RepoMind's status/project schema. Unexpected proxy HTML/JSON cannot result in Online.
- Failed probes retry after 1, 2 and 4 seconds, then check every 30 seconds. Successful probes check every 30 seconds. Manual Retry Connection probes immediately. Requests are deduplicated; timers and in-flight probes are cancelled on unmount.
- Only the health hook controls the global connection indicator. Upload success, GitHub errors, repository 404, missing Gemini credentials and model readiness do not fake Online or mark backend liveness Offline.
- Vite binds explicitly to 127.0.0.1 with strict port 5173 and proxies /api to 127.0.0.1:8000. The shared Axios client retains complete /api paths and uses an empty base by default; a configured base ending in /api is normalized to avoid duplicate prefixes. frontend/.env.example documents optional origin-only overrides.
- Vite exposes a local development workspace marker so the launcher can safely recognize this project's existing frontend. Both localhost:5173 and 127.0.0.1:5173 remain allowed CORS origins.
- Backend diagnostics go to logs/backend.log and the terminal. New launcher-owned frontend output is mirrored to logs/frontend.log. When an existing frontend is reused, its output stays in its original terminal and the log records that fact. logs/ is ignored by Git.
- CHECK_HEALTH no longer loads/downloads an embedding model. Setup explicitly prepares the model instead; basic checks remain independent.

Modified files: backend/app/main.py, backend/tests/test_github.py, frontend/vite.config.js, frontend/.env.example, frontend/src/services/api.js, frontend/src/services/useBackendHealth.js, frontend/src/services/useBackendHealth.test.jsx, frontend/src/context/RepoContext.jsx, frontend/src/context/RepoContext.test.jsx, frontend/src/components/Sidebar.jsx, frontend/src/components/Navbar.jsx, frontend/src/styles/App.css, scripts/local.py, .gitignore and this report. Added frontend/e2e/check-recovery.mjs for the real restart check.

## Actual results

| Check | Result |
| --- | --- |
| Correct .venv backend startup | PASS — startup complete, no observed import/configuration traceback |
| http://127.0.0.1:8000/api/health | PASS — HTTP 200; observed 0.0216 s |
| http://localhost:8000/api/health | PASS — HTTP 200; observed 2.0481 s including address fallback |
| http://127.0.0.1:5173/api/health | PASS — HTTP 200 through Vite; observed 0.0084 s |
| http://localhost:5173/api/health | PASS — HTTP 200; observed 2.0789 s including address fallback |
| Swagger /docs | PASS — HTTP 200 |
| Repository list | PASS — HTTP 200 |
| Both CORS origins / OPTIONS | PASS — HTTP 200 and matching allow-origin |
| Backend pytest suite | PASS — 84 tests |
| Frontend tests | PASS — 20 tests |
| Frontend production build | PASS — 100 modules; JS 312.79 kB / 100.83 kB gzip |
| Browser suite | PASS — six local scenarios |
| Real Offline → Online recovery | PASS — real backend stopped, Offline observed, restarted and automatically returned Online without reload/second Retry click |
| Final running services | PASS — direct and proxy health verified after restart |

Evidence: API_CONNECTIVITY_RESULTS.json, API_RESTART_RECOVERY.json, API_OFFLINE_BACKEND_TESTS.xml, API_OFFLINE_BROWSER_TESTS.json. Browser coverage includes sample ZIP ingestion, source browsing, symbols, graph/impact, re-index/delete, folder/demo ingestion, missing-key chat handling, mobile/accessibility and the GitHub job UI contract using explicit job fixtures. Health unit tests cover wrong schemas, late startup, later shutdown/recovery, degraded status, optional-service failures, cancellation/unmount and overlapping retries. A backend test confirms liveness works even if optional readiness diagnostics fail.

The real restart verifier stopped only the supervisor-owned backend, preserved the independently running frontend, started a new supervised backend, and observed the existing browser recover automatically. The restarted services have deliberately been left running, as requested.

## Remaining limits

The approximately two-second localhost timings are IPv6-to-IPv4 connection fallback on this machine, not time spent loading models in health. Default proxy traffic uses direct IPv4 and avoids it. Use http://127.0.0.1:5173 for the most predictable local URL.

This task spent no external GitHub/Gemini quota. GitHub ingestion's live rate-limit restriction recorded in GITHUB_INTEGRATION_FIX.md remains external; its job UI and local integration tests pass. Successful live Gemini generation was not verified here; missing-key chat behavior was. Neither affects backend liveness. Existing root .env credentials were preserved.

Optional storage/AI readiness can still report unavailable independently. This remains a localhost single-user application, not an authenticated public deployment. Reused external services remain owned by their original terminals and are not terminated by STOP_REPOMIND.

## Exact startup/shutdown

The application is currently running at http://127.0.0.1:5173, with Swagger at http://127.0.0.1:8000/docs.

For a future start, double-click START_REPOMIND.bat in D:/RepoMind-main/RepoMind-main. It uses .venv/Scripts/python.exe, waits for real backend and proxy health, then opens the browser. If dependencies are missing, run SETUP.bat first. CHECK_HEALTH.bat diagnoses without model downloads or provider calls. STOP_REPOMIND.bat stops only this supervisor's owned services; close separately started Vite/backend terminals with Ctrl+C when you want those stopped too.
