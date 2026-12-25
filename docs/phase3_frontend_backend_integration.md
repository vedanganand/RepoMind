# Phase 3 — React and FastAPI integration

## What changed
- ZIP upload now sends the original archive to `POST /api/repositories/upload`.
- FastAPI performs Python-only extraction, AST parsing, chunk creation and FAISS indexing.
- React stores the backend-generated `repo_id` and loads files/symbols from the backend.
- Code Explorer receives source content and symbol metadata from `GET /api/repositories/{repo_id}/files`.
- Dependency Graph receives the backend graph from `GET /api/repositories/{repo_id}/graph`.
- Change Impact requests use `POST /api/repositories/{repo_id}/impact`.
- AI chat continues to call `POST /api/questions/ask` with the same backend repository ID.

## Run locally
Terminal 1 (project root):
```bash
uvicorn backend.app.main:app --reload
```

Terminal 2:
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`, upload a ZIP containing Python source files, and wait for the backend response.

## Important scope notes
- The ZIP upload path is backend-authoritative and Python-only.
- The existing local-folder and public-GitHub tabs still use the legacy browser-side analysis path. They are not yet integrated with backend ingestion.
- Private GitHub ingestion is not implemented.
- Browser state is still localStorage-based; server-side repository metadata persistence is Phase 4.
- Graph and impact requests are backend-backed for repositories created through ZIP upload.
- Frontend build could not be confirmed in this environment because `vite` was not installed and `npm ci` timed out. Run `npm install` locally before validating the build.
