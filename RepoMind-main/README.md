# RepoMind — AI Codebase Intelligence

RepoMind currently supports **Python repositories**. Upload a ZIP, import a local folder, use the public GitHub acquisition flow, or explicitly load the bundled demo. All new imports are parsed and persisted by FastAPI, embedded with Sentence Transformers, and indexed with FAISS. React provides source exploration, repository questions, import graphs and file impact analysis.

**Release status:** see [the final release report](docs/FINAL_RELEASE_REPORT.md) for measured results and remaining gates. This checkout is a local single-user application; it is not approved for public or multi-user deployment. The requested `docs/PROGRESS.md` and `docs/IMPLEMENTATION_PLAN.md` were not present in the supplied checkout. The available plan is [integration_implementation_plan.md](docs/integration_implementation_plan.md).

## Setup

Run commands from the inner project directory containing `backend/`, `frontend/` and `sample_repositories/`.

1. Create a Python virtual environment and install `python -m pip install -r backend/requirements.txt`. Tests also require `httpx`: `python -m pip install httpx`.
2. Copy `.env.example` to `.env`. For answers, set `GEMINI_API_KEY` and `GEMINI_MODEL` to a model enabled for your account. Optionally set `GEMINI_FALLBACK_MODEL`. There are no assumed model IDs. Embedding, browsing, graph and impact work without a Gemini key.
3. Start one backend worker: `python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000`.
4. In `frontend/`, use Node 24 (the audited version) and run `npm ci`, then `npm run dev`. Open `http://localhost:5173`.
5. Vite reads its own directory: put an optional API override in `frontend/.env.local`, for example `VITE_API_URL=http://localhost:8000`. The root `.env` configures Python, not Vite.

The embedding model downloads on first use and is cached. This audit used `HF_HOME=<project>/storage/model_cache`; use that same value to reuse its download. `HF_HUB_OFFLINE=1` works after the complete download. `EMBEDDING_CPU_THREADS=2` bounds CPU contention. SQLite, sources and vector generations are stored under `storage/`; back up that directory together. Old indexes without a generation manifest must be re-indexed.

## Verification

From the project root:

```text
python -m pytest -q backend/tests
python -m compileall -q backend
python -m pip check
```

From `frontend/`:

```text
npm test
npm run build
npm audit
npm run preview -- --host 127.0.0.1 --port 5173 --strictPort
```

With the API and preview running on ports 8000 and 5173, run `npm run test:e2e` in another frontend terminal. The checked-in Playwright configuration uses installed Microsoft Edge. Its missing-key scenario expects Gemini to be unconfigured; it verifies the real 503 error path. It does not verify live answers. GitHub acquisition uses explicit test fixtures, with real backend ingestion.

For real semantic retrieval and a small responsiveness measurement, run `python -m backend.tests.live_release_check` from the project root with the same model-cache configuration as the API. It creates and deletes only its own test repositories and writes `docs/RELEASE_RUNTIME_RESULTS.json`.

## Current scope and limits

- ZIP limits: 50 MiB compressed, 200 MiB declared uncompressed, 5,000 entries. Only Python files are extracted. The scanner ignores generated directories and files larger than 1 MiB.
- GitHub acquisition uses a backend archive job with optional backend-only GITHUB_TOKEN. The former 120-file browser cap is removed; archive/scanner limits still apply.
- Graphs represent static internal imports, including isolated source files. They do not resolve dynamic imports or complete runtime function-call relationships.
- Citation labels are validated against retrieved chunks. That does not establish semantic correctness of every generated claim.
- No login, per-repository ownership checks, background job queue, distributed lifecycle locking or deployment automation is implemented.
- Backend dependencies are not fully locked. See the report for the environment actually tested.

See [API contracts](docs/api_documentation.md) and [architecture](docs/architecture.md).

## Windows launcher

Double-click `SETUP.bat`, then `START_REPOMIND.bat`. See [Windows setup](docs/WINDOWS_SETUP.md), [free-tier configuration](docs/FREE_TIER_CONFIGURATION.md), [troubleshooting](docs/TROUBLESHOOTING.md), and [current system test](docs/FINAL_SYSTEM_TEST.md). Save credentials in the local root `.env`, never in chat.

## GitHub imports

GitHub URLs now use backend archive jobs rather than browser file downloads. See [GitHub integration results](docs/GITHUB_INTEGRATION_FIX.md) and [network troubleshooting](docs/NETWORK_TROUBLESHOOTING.md). Public access works when GitHub quota/access permit it. Optional GITHUB_TOKEN belongs only in the root .env. Default frontend requests use the Vite /api proxy; leave VITE_API_URL unset for this setup.

## API connectivity repair

See [API Offline repair](docs/API_OFFLINE_FIX.md) for verified startup, health/proxy checks and automatic reconnection. Basic liveness is separate from optional AI/storage readiness. The launcher can reuse a verified existing frontend while starting the missing backend.
