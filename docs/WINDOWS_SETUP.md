# Windows local setup

Open the inner project directory containing backend and frontend in VS Code. Use Python 3.14 and Node 24 as tested. Double-click SETUP.bat once, then START_REPOMIND.bat. Keep its terminal open. STOP_REPOMIND.bat requests shutdown only from the launcher-owned control endpoint; it never scans for and kills unrelated Python/Node processes. CHECK_HEALTH.bat checks local resources without a Gemini generation request.

The scripts use the project-local .venv interpreter directly, including when PowerShell activation is restricted. Paths are derived from script locations. Services bind to 127.0.0.1; the application URL is http://localhost:5173 and Swagger is http://localhost:8000/docs. Ports 8000, 5173 and local control port 5174 must be free. An occupied port causes startup to stop rather than terminating its owner.

Save your credential locally in the root .env under GEMINI_API_KEY; do not paste it into chat. The setup script copies .env.example only if .env does not exist. Model configuration is explicit: run `.\.venv\Scripts\python.exe scripts\configure_gemini.py` after saving the key. It makes one tiny generation request only when credentials and an available allowlisted model exist. Restart after configuration changes.

For manual operation, use `.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000` in one terminal and `cd frontend; npm run dev -- --host 127.0.0.1` in another. Run npm commands from frontend, not the outer project directory. Vite overrides belong in frontend/.env.local. The embedding cache defaults to storage/model_cache in the launcher. Model initialization can take time; no dedicated GPU is required.

Startup uses no Redis, Docker, PostgreSQL, OpenAI or paid hosting. There is no durable job queue: ingestion runs in the backend thread pool. Do not expose this single-user instance publicly; ownership authorization is not implemented.
