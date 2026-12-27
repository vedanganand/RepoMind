"""Local Windows setup and owned-process lifecycle. No Gemini requests on startup."""
import json, os, shutil, socket, subprocess, sys, time, webbrowser
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
os.chdir(ROOT)
sys.path.insert(0,str(ROOT))
os.environ.setdefault('HF_HOME',str(ROOT/'storage'/'model_cache'))
PY=ROOT/'.venv'/'Scripts'/'python.exe'
STATE=ROOT/'storage'/'local-processes.json'

def health():
    import httpx
    from backend.app.config import settings
    from backend.app.models.database import init_db, _connect
    print('Gemini key configured:', bool(settings.GEMINI_API_KEY))
    print('Gemini model:', settings.GEMINI_MODEL or 'not selected')
    init_db()
    with _connect() as db: print('SQLite:',db.execute('PRAGMA integrity_check').fetchone()[0])
    print('Embedding cache exists:', (ROOT/'storage'/'model_cache'/'hub').exists())
    Path(settings.VECTOR_INDEX_PATH).mkdir(parents=True,exist_ok=True)
    print('Vector storage: ready')
    for port in (8000,5173):
        try: print('Port',port,httpx.get(f'http://127.0.0.1:{port}',timeout=3).status_code)
        except Exception: print('Port',port,'offline')

def setup():
    for name in ('python','node','npm'):
        if not shutil.which(name): raise RuntimeError(f'Install {name} first')
    if not PY.exists(): subprocess.run([sys.executable,'-m','venv',str(ROOT/'.venv')],check=True)
    subprocess.run([str(PY),'-m','pip','install','-r','backend/requirements.txt'],check=True)
    subprocess.run([shutil.which('npm.cmd') or 'npm','ci'],cwd=ROOT/'frontend',check=True)
    if not (ROOT/'.env').exists(): shutil.copyfile(ROOT/'.env.example', ROOT/'.env')
    subprocess.run([str(PY),'-c','from backend.app.ai_engine.embeddings import get_embedding_model; get_embedding_model()'],cwd=ROOT,check=True)
    subprocess.run([str(PY),str(Path(__file__).resolve()),'health'],check=True)

def serve():
    import secrets, threading, hashlib, copy
    from http.server import BaseHTTPRequestHandler, HTTPServer
    import httpx, uvicorn
    from uvicorn.config import LOGGING_CONFIG
    if not PY.exists(): raise RuntimeError('Virtual environment missing. Run SETUP.bat first.')
    workspace=hashlib.sha256(ROOT.as_posix().lower().encode()).hexdigest()
    def reachable(port):
        for address in ('127.0.0.1','::1'):
            try:
                with socket.create_connection((address,port),timeout=.25): return True
            except OSError: pass
        return False
    if reachable(5174):
        raise RuntimeError('A local control service already uses 5174. Use CHECK_HEALTH.bat or STOP_REPOMIND.bat for an existing owned instance.')
    reuse_backend=False; frontend_origin=None
    if reachable(8000):
        try:
            data=httpx.get('http://127.0.0.1:8000/api/health',timeout=3).json()
            reuse_backend=data.get('workspace_id')==workspace and data.get('status')=='healthy'
        except Exception: pass
        if not reuse_backend: raise RuntimeError('Port 8000 is occupied by another or outdated backend. Close its owning terminal. Nothing was stopped.')
    if reachable(5173):
        for origin in ('http://127.0.0.1:5173','http://localhost:5173'):
            try:
                data=httpx.get(origin+'/__repomind/identity',timeout=3).json()
                if data.get('workspace_id')==workspace: frontend_origin=origin; break
            except Exception: pass
        if not frontend_origin: raise RuntimeError('Port 5173 is occupied by another or outdated frontend. Close that terminal and retry. Nothing was stopped.')
    logs=ROOT/'logs'; logs.mkdir(exist_ok=True)
    if frontend_origin:
        with (logs/'frontend.log').open('a',encoding='utf-8') as output:
            output.write('Reusing verified workspace frontend; its stdout remains in its owning terminal.\n')
    config=copy.deepcopy(LOGGING_CONFIG)
    config['handlers']['backend_file']={'class':'logging.FileHandler','filename':str(logs/'backend.log'),'encoding':'utf-8','formatter':'default'}
    config['loggers']['uvicorn']['handlers'].append('backend_file')
    config['loggers']['uvicorn.access']['handlers'].append('backend_file')
    token=secrets.token_urlsafe(32); stopping=threading.Event()
    class Control(BaseHTTPRequestHandler):
        def log_message(self,*args): pass
        def do_POST(self):
            if self.headers.get('Authorization')!='Bearer '+token: self.send_error(403); return
            self.send_response(200); self.end_headers(); stopping.set()
    control=HTTPServer(('127.0.0.1',5174),Control)
    threading.Thread(target=control.serve_forever,daemon=True).start()
    server=None; thread=None; frontend=None
    try:
        if not reuse_backend:
            server=uvicorn.Server(uvicorn.Config('backend.app.main:app',host='127.0.0.1',port=8000,log_config=config))
            thread=threading.Thread(target=server.run,daemon=True); thread.start()
        for _ in range(60):
            if thread and not thread.is_alive(): raise RuntimeError('Backend exited. See logs/backend.log and the traceback above.')
            try:
                data=httpx.get('http://127.0.0.1:8000/api/health',timeout=1).json()
                if data.get('workspace_id')==workspace and data.get('status')=='healthy': break
            except Exception: pass
            time.sleep(.5)
        else: raise RuntimeError('Backend readiness timed out. See logs/backend.log.')
        if frontend_origin is None:
            frontend=subprocess.Popen([shutil.which('npm.cmd') or 'npm','run','dev','--','--host','127.0.0.1','--strictPort'],cwd=ROOT/'frontend',creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf-8',errors='replace')
            def relay():
                with (logs/'frontend.log').open('a',encoding='utf-8') as output:
                    for line in frontend.stdout:
                        output.write(line); output.flush()
                        print(line.encode(sys.stdout.encoding or 'utf-8',errors='replace').decode(sys.stdout.encoding or 'utf-8'),end='',flush=True)
            threading.Thread(target=relay,daemon=True).start()
            frontend_origin='http://127.0.0.1:5173'
        for _ in range(60):
            if frontend and frontend.poll() is not None: raise RuntimeError('Frontend exited. See logs/frontend.log.')
            try:
                response=httpx.get(frontend_origin+'/api/health',timeout=2)
                if response.is_success and response.json().get('workspace_id')==workspace: break
            except Exception: pass
            time.sleep(.5)
        else: raise RuntimeError('Frontend proxy is not ready. Check logs/frontend.log and VITE_API_URL.')
        STATE.parent.mkdir(exist_ok=True)
        STATE.write_text(json.dumps({'token':token}))
        webbrowser.open(frontend_origin)
        print('RepoMind connection verified at '+frontend_origin,flush=True)
        print('Keep this service window open. Closing it stops services owned by this launcher.',flush=True)
        print('STOP_REPOMIND.bat stops only services started by this instance; reused services are preserved.',flush=True)
        while not stopping.wait(1):
            if (frontend and frontend.poll() is not None) or (thread and not thread.is_alive()): break
    finally:
        if server: server.should_exit=True
        if thread: thread.join(timeout=15)
        if frontend and frontend.poll() is None:
            import signal
            try: frontend.send_signal(signal.CTRL_BREAK_EVENT); frontend.wait(timeout=8)
            except (OSError,subprocess.TimeoutExpired): subprocess.run(['taskkill','/PID',str(frontend.pid),'/T','/F'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        control.shutdown(); STATE.unlink(missing_ok=True)

def stop():
    import httpx
    if not STATE.exists(): print('No script-owned instance recorded.'); return
    state=json.loads(STATE.read_text())
    try:
        r=httpx.post('http://127.0.0.1:5174',headers={'Authorization':'Bearer '+state['token']},timeout=5)
        r.raise_for_status(); print('Shutdown requested for script-owned instance.')
    except Exception: print('Control unavailable; no unrelated processes were terminated.')

if __name__=='__main__':
    try: {'setup':setup,'health':health,'serve':serve,'stop':stop}[sys.argv[1]]()
    except KeyboardInterrupt: pass
    except RuntimeError as exc:
        print('Local operation failed:',str(exc))
        sys.exit(1)
    except Exception as exc:
        print('Local operation failed:',type(exc).__name__)
        sys.exit(1)
