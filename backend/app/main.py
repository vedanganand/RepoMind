"""RepoMind FastAPI application entry point."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api.question_routes import router as question_router
from .api.repository_routes import router as repository_router
from .api.graph_routes import router as graph_router
from .api.impact_routes import router as impact_router

app = FastAPI(
    title="RepoMind API",
    description="Python-only AI Codebase Intelligence Engine",
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(repository_router)
app.include_router(question_router)
app.include_router(graph_router)
app.include_router(impact_router)


@app.get("/")
def home():
    return {"message": "Welcome to RepoMind API"}


@app.get("/api/health")
def health():
    return {"status": "healthy", "project": "RepoMind"}
