# RepoMind – AI Codebase Intelligence Engine

RepoMind is an AI-powered codebase intelligence platform designed to help developers ingest, explore, query, and analyze software repositories using semantic search, Retrieval-Augmented Generation (RAG), dependency graphing, and change-impact analysis.

## Objectives

- **Automated Repository Ingestion:** Clone GitHub repositories or upload ZIP archives, scan project files, detect languages, and extract structured code metadata and semantic chunks.
- **Codebase Q&A with RAG:** Generate vector embeddings for code chunks, index them in a vector store, and answer developer questions with grounded source citations.
- **Structural Code Intelligence:** Build dependency and function-relationship graphs to visualize module interactions and evaluate the blast radius of proposed code changes.
- **Unified Developer Experience:** Provide an interactive React dashboard for repository management, conversational code Q&A, dependency visualization, and impact inspection.

## Technology Stack

- **Backend:** Python, FastAPI, Pydantic
- **AI & Retrieval:** Code embeddings, Vector Database, Semantic Search, RAG Pipeline, LLM Integration
- **Code Intelligence:** AST Parsing, Dependency Extraction, Graph Modeling, Change-Impact Analysis
- **Frontend:** React, React Router, Axios, Vite

## Team & Module Responsibilities

| Team Member | Module | Core Responsibilities | Primary Paths |
| --- | --- | --- | --- |
| **Manthan Rohira** | Repository Processing | GitHub/ZIP ingestion, file scanning, language detection, code parsing, code chunking, metadata extraction | `backend/app/repository_processing/` |
| **Sudhanshu Pandey** | AI Engine | Code embeddings, vector database management, semantic search, RAG pipeline, LLM answer generation | `backend/app/ai_engine/` |
| **Darsh Jaiswal** | Code Intelligence | Dependency extraction, function relationship mapping, graph construction, change-impact analysis | `backend/app/code_intelligence/` |
| **Vedang Anand** | Frontend & Integration | User interface, React + Vite frontend, API integration, dashboard, deployment | `frontend/`, `backend/app/api/` |

## Project Structure

- `backend/` – FastAPI backend organized by domain modules (`repository_processing`, `ai_engine`, `code_intelligence`, `api`, `models`, `services`, `utils`) and unit tests (`tests/`).
- `frontend/` – Vite + React single-page application (`src/pages`, `src/components`, `src/services`, `src/styles`).
- `storage/` – Local storage directories for ingested repositories and generated vector indices.
- `sample_repositories/` – Sample codebases for local testing and demonstrations.
- `docs/` – Architecture notes, API documentation, and project planning documents.

## Configuration

Copy `.env.example` to `.env` and fill in your environment-specific values before running services.


## AI / RAG setup (Member 2)

The AI engine uses Sentence Transformers (`all-MiniLM-L6-v2`) for local code embeddings,
FAISS for persistent per-repository semantic search, and the Google Gemini API
for answer generation. See `backend/app/ai_engine/README.md` for the integration contract,
API examples, and limitations.

1. Copy `.env.example` to `.env` in the repository root.
2. Set `GEMINI_API_KEY` in `.env`; never commit the real key.
3. Install dependencies with `pip install -r requirements.txt`.
4. Start the API with `uvicorn backend.app.main:app --reload`.
5. Open `http://localhost:8000/docs`.

The ingestion/parser integration should call `index_code_chunks(repo_id, parsed_chunks)`
with the complete current chunk list after parsing. Each chunk needs `file_path`, `code`,
`start_line`, and `end_line`; `language`, `symbol`, and `symbol_type` improve retrieval.


### Gemini primary model and automatic fallback

- Primary: `gemini-4-hydrogen`
- Rate-limit fallback: `gemini-3.8-flash`
- Optional lighter fallback: set `GEMINI_FALLBACK_MODEL=gemini-3.5-flash-lite`

The backend switches to the fallback only when the primary model returns HTTP 429
/ `RESOURCE_EXHAUSTED`. Configure `GEMINI_API_KEY`, `GEMINI_MODEL`, and
`GEMINI_FALLBACK_MODEL` in `.env`.


## Python-only integration workflow (Phase 1)

The backend now exposes `POST /api/repositories/upload` for ZIP ingestion.
It extracts Python files safely, runs the backend Python AST ingestion pipeline,
indexes AST-aware function/class chunks in FAISS, and returns a `repo_id`.

Additional endpoints:
- `GET /api/repositories` — list stored repositories
- `GET /api/repositories/{repo_id}/files` — list Python files and parsed symbols
- `GET /api/repositories/{repo_id}/graph` — file-level Python import graph
- `POST /api/repositories/{repo_id}/impact` with `{"changed_file":"path/to/file.py"}` — file impact
- `POST /api/questions/ask` — ask the indexed repository a question

Run backend from the project root:
`uvicorn backend.app.main:app --reload`

Open `http://localhost:8000/docs`. Current ZIP upload limit is 50 MB compressed
and 200 MB extracted; only `.py` files are extracted/indexed. This is an MVP
integration and still needs authenticated GitHub ingestion, persistent repository
metadata, background indexing, and full end-to-end runtime testing.


## Phase 3 — React/FastAPI integration
The ZIP upload flow now posts the archive directly to FastAPI. The backend
performs Python-only parsing and FAISS indexing, and the frontend then loads
file contents/symbols and dependency graph data using the returned backend
repository ID. Change-impact requests are sent to the backend API. See
`docs/phase3_frontend_backend_integration.md` for setup and current limitations.

## Phase 4: storage and reliability

Repository metadata is persisted in `storage/repomind.db`. The backend now supports listing repository status, checking index statistics, re-indexing a repository, and deleting its source and vector data. See `docs/phase4_storage_reliability.md` for details.
## Phase 5 — testing and release readiness

See [`docs/phase5_testing_release.md`](docs/phase5_testing_release.md) for test results, known limitations, and the local release checklist.
