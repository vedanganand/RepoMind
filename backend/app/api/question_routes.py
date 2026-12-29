"""HTTP endpoints for indexing code and asking repository questions."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..ai_engine.llm import LLMConfigurationError
from ..ai_engine.rag_pipeline import answer_question, index_code_chunks
from ..ai_engine.vector_store import get_index_stats
from .repository_routes import _get_repo_dir, reindex_repository, repository_index_status

router = APIRouter(prefix="/api", tags=["AI / RAG"])


class CodeChunkInput(BaseModel):
    file_path: str
    language: str = "unknown"
    symbol: str = "module"
    symbol_type: str = "code"
    code: str
    start_line: int = Field(ge=1)
    end_line: int = Field(ge=1)


class IndexChunksRequest(BaseModel):
    repo_id: str = Field(min_length=1)
    chunks: list[CodeChunkInput]


class IndexChunksResponse(BaseModel):
    repo_id: str
    indexed_chunks: int
    message: str


class AskRequest(BaseModel):
    repo_id: str = Field(min_length=1)
    question: str = Field(min_length=1)
    top_k: int = Field(default=6, ge=1, le=20)


class SourceReference(BaseModel):
    source_id: str
    file_path: str
    start_line: int | None = None
    end_line: int | None = None
    symbol: str = "module"
    score: float = 0.0


class AskResponse(BaseModel):
    answer: str
    sources: list[SourceReference] = Field(default_factory=list)


@router.post("/repositories/{repo_id}/index", response_model=IndexChunksResponse)
def index_repository_chunks(repo_id: str, payload: IndexChunksRequest):
    """Index parsed chunks. Intended for the repository-ingestion integration."""
    if repo_id != payload.repo_id:
        raise HTTPException(status_code=400, detail="repo_id in URL and body must match")
    _get_repo_dir(repo_id)
    try:
        # Browser-provided chunks cannot replace the authoritative source index.
        count = reindex_repository(repo_id)['indexed_chunks']
        return {
            "repo_id": repo_id,
            "indexed_chunks": count,
            "message": "Repository code chunks indexed successfully",
        }
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/questions/ask", response_model=AskResponse)
def ask_repository_question(payload: AskRequest):
    _get_repo_dir(payload.repo_id)
    if not repository_index_status(payload.repo_id)['indexed']:
        raise HTTPException(status_code=409, detail='Repository index is missing or stale. Re-index before asking questions.')
    try:
        return answer_question(payload.repo_id, payload.question, payload.top_k)
    except LLMConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
