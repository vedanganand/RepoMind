# Backend connection refused — current verification

The reported ECONNREFUSED targets the correct address. At inspection there was no listener on port 8000. The earlier backend log contained successful health responses but no fatal traceback explaining the process ending. The exact historical termination trigger cannot be established from that log; it is not presented as a missing-package or .env error.

Correct application: backend.app.main:app, under D:/RepoMind-main/RepoMind-main. Correct interpreter: .venv/Scripts/python.exe. Running that interpreter with `-m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000` completed startup successfully. `pip check` reported no broken requirements. No packages were installed and no credentials were changed.

## Repair

START_REPOMIND.bat now opens a separate visible cmd service console using /k, so it remains open on failure and is not just a short-lived background command. It validates the virtual-environment executable first. scripts/local.py explicitly explains that the service console must stay open. The existing supervisor starts FastAPI before Vite, checks actual health and proxy responses, retains separate logs and only stops owned processes. The Vite proxy was not changed.

Keep the window titled `RepoMind Services - keep this window open` open. STOP_REPOMIND.bat is the normal shutdown. Closing the service console can stop its services; this is a local console process, not an installed Windows service.

## Actual results

- Direct diagnostic startup: successful, with no Python startup traceback.
- Independent START_REPOMIND.bat launch: successful after the launching diagnostic command exited.
- Listener: 127.0.0.1:8000, verified using Get-NetTCPConnection.
- /api/health, /docs and /api/repositories on backend: all HTTP 200.
- http://127.0.0.1:5173/api/health: HTTP 200 through Vite.
- Invoke-RestMethod direct/proxy checks: valid healthy/RepoMind responses.
- Browser: actual dashboard indicator verified as FastAPI Connected using a real health response.
- Backend tests: 84 passed.
- Frontend tests: 20 passed; production build passed.
- No API Online label was forced, no provider quota was used, no .env contents were displayed and no GitHub push was performed.

Services were left running in the independent visible service window. The application URL is http://127.0.0.1:5173 and Swagger is http://127.0.0.1:8000/docs. Logs are logs/backend.log and logs/frontend.log, excluded from Git. GitHub/Gemini provider restrictions remain separate from backend availability.
