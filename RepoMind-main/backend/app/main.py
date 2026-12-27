"""RepoMind FastAPI application entry point."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api.question_routes import router as question_router
from .api.repository_routes import router as repository_router
from .api.graph_routes import router as graph_router
from .api.impact_routes import router as impact_router
from .api.github_routes import router as github_router
from .services.github_service import GitHubError
from fastapi.responses import JSONResponse
from contextlib import asynccontextmanager
from .api.github_routes import init_jobs


@asynccontextmanager
async def lifespan(app):
    init_jobs(recover=True)
    yield

app = FastAPI(
    lifespan=lifespan,
    title="RepoMind API",
    description="Python-only AI Codebase Intelligence Engine",
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(repository_router)
app.include_router(question_router)
app.include_router(graph_router)
app.include_router(impact_router)
app.include_router(github_router)


@app.exception_handler(GitHubError)
async def github_error(request, exc):
    return JSONResponse(status_code=exc.status,content={'success':False,'detail':exc.error['message'],'error':exc.error})


@app.get('/api/health/github')
def github_health():
    from .config import settings
    from .services.github_service import STATUS
    from .api.github_routes import init_jobs
    from .models.database import _connect
    init_jobs()
    with _connect() as db:
        active=db.execute("SELECT count(*) FROM import_jobs WHERE status IN ('queued','running')").fetchone()[0]
    return {'configured':bool(settings.GITHUB_TOKEN),'public_access_supported':True,**STATUS,'active_jobs':active}


@app.get('/api/health/ai')
def ai_health():
    data=service_readiness()
    return {k:v for k,v in data.items() if k.startswith(('gemini','embedding'))}


@app.get('/api/health/storage')
def storage_health():
    data=service_readiness()
    return {k:data[k] for k in ('sqlite','vector_storage_exists')}


@app.get("/")
def home():
    return {"message": "Welcome to RepoMind API"}


@app.get('/api/health')
async def health():
    # Liveness must not wait for disk, models, worker capacity or external services.
    from .config import PROJECT_ROOT
    import hashlib
    return {'status':'healthy','project':'RepoMind',
        'workspace_id':hashlib.sha256(PROJECT_ROOT.as_posix().lower().encode()).hexdigest()}


@app.get('/api/health/embeddings')
def embedding_health():
    return {k:v for k,v in service_readiness().items() if k.startswith('embedding')}


def service_readiness():
    import json
    from .config import settings, PROJECT_ROOT
    from .models.database import _connect
    from .ai_engine.embeddings import get_embedding_model
    try:
        with _connect() as db:
            db.execute('SELECT 1')
        sqlite_status = 'ready'
    except Exception:
        sqlite_status = 'unavailable'
    last = None
    verification = PROJECT_ROOT / 'storage' / 'gemini-status.json'
    if verification.exists():
        try:
            last = json.loads(verification.read_text()).get('verified_at')
        except (OSError, ValueError):
            pass
    return {'status': 'healthy', 'project': 'RepoMind', 'sqlite': sqlite_status,
        'gemini_configured': bool(settings.GEMINI_API_KEY),
        'gemini_model': settings.GEMINI_MODEL or None, 'gemini_last_verified': last,
        'embedding_loaded': bool(get_embedding_model.cache_info().currsize),
        'vector_storage_exists': __import__('pathlib').Path(settings.VECTOR_INDEX_PATH).is_dir()}
