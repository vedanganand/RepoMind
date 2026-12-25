"""Repository upload, ingestion, indexing, and listing endpoints."""
import re
import shutil
import zipfile
from pathlib import Path, PurePosixPath
from uuid import uuid4

from fastapi import APIRouter, File, HTTPException, UploadFile

from ..ai_engine.rag_pipeline import index_code_chunks
from ..config import PROJECT_ROOT
from ..repository_processing.ingestion import ingest_repository
from ..models.database import delete_repository, get_repository, init_db, list_repositories, save_repository
from ..ai_engine.vector_store import delete_index, get_index_stats

router = APIRouter(prefix="/api/repositories", tags=["Repositories"])
REPOSITORY_ROOT = PROJECT_ROOT / "storage" / "repositories"
MAX_ARCHIVE_BYTES = 50 * 1024 * 1024
MAX_EXTRACTED_BYTES = 200 * 1024 * 1024
MAX_FILES = 5000
init_db()


def _get_repo_dir(repo_id: str) -> Path:
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,120}", repo_id):
        raise HTTPException(status_code=404, detail="Repository not found")
    root = REPOSITORY_ROOT.resolve()
    path = (root / repo_id).resolve()
    if root not in path.parents or not path.is_dir():
        raise HTTPException(status_code=404, detail="Repository not found")
    return path


def _source_root(repo_dir: Path) -> Path:
    children = list(repo_dir.iterdir())
    return children[0] if len(children) == 1 and children[0].is_dir() else repo_dir


def _safe_extract(archive_path: Path, destination: Path) -> None:
    total = 0
    with zipfile.ZipFile(archive_path) as archive:
        entries = archive.infolist()
        if len(entries) > MAX_FILES:
            raise ValueError(f"Archive contains more than {MAX_FILES} entries")
        for item in entries:
            member = PurePosixPath(item.filename)
            if member.is_absolute() or ".." in member.parts:
                raise ValueError("ZIP contains an unsafe path")
            if item.is_dir():
                continue
            if item.file_size > MAX_EXTRACTED_BYTES:
                raise ValueError("A ZIP member is too large")
            total += item.file_size
            if total > MAX_EXTRACTED_BYTES:
                raise ValueError("Uncompressed archive exceeds the size limit")
            # Only extract Python files and harmless directory structure.
            if member.suffix.lower() != ".py":
                continue
            target = (destination / Path(*member.parts)).resolve()
            if destination.resolve() not in target.parents:
                raise ValueError("ZIP contains an unsafe path")
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(item) as source, target.open("wb") as output:
                shutil.copyfileobj(source, output)


@router.post("/upload")
async def upload_python_repository(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".zip"):
        raise HTTPException(status_code=400, detail="Upload a .zip repository archive")
    REPOSITORY_ROOT.mkdir(parents=True, exist_ok=True)
    repo_id = re.sub(r"[^a-zA-Z0-9_-]+", "-", Path(file.filename).stem).strip("-").lower()
    repo_id = f"{repo_id or 'repository'}-{uuid4().hex[:8]}"
    repo_dir = REPOSITORY_ROOT / repo_id
    archive_path = REPOSITORY_ROOT / f"{repo_id}.zip"
    try:
        content = await file.read(MAX_ARCHIVE_BYTES + 1)
        if len(content) > MAX_ARCHIVE_BYTES:
            raise HTTPException(status_code=413, detail="ZIP exceeds 50 MB upload limit")
        archive_path.write_bytes(content)
        repo_dir.mkdir(parents=True, exist_ok=False)
        _safe_extract(archive_path, repo_dir)
        # Handle ZIPs with a single enclosing project directory.
        children = list(repo_dir.iterdir())
        source_root = children[0] if len(children) == 1 and children[0].is_dir() else repo_dir
        result = ingest_repository(source_root)
        if not result["chunks"]:
            raise ValueError("No parsable Python code chunks were found in the ZIP")
        indexed = index_code_chunks(repo_id, result["chunks"])
        save_repository({"repo_id": repo_id, "repository_name": result["repository_name"],
            "original_filename": file.filename, "repository_path": str(repo_dir), "status": "ready",
            "total_files": result["total_files"], "total_symbols": result["total_symbols"],
            "total_chunks": result["total_chunks"], "indexed_chunks": indexed,
            "parse_errors": result["parse_errors"]})
        return {
            "repo_id": repo_id,
            "repository_name": result["repository_name"],
            "total_files": result["total_files"],
            "total_symbols": result["total_symbols"],
            "total_chunks": result["total_chunks"],
            "indexed_chunks": indexed,
            "parse_errors": result["parse_errors"],
            "message": "Python repository ingested and indexed successfully",
        }
    except zipfile.BadZipFile as exc:
        shutil.rmtree(repo_dir, ignore_errors=True)
        delete_index(repo_id)
        delete_repository(repo_id)
        raise HTTPException(status_code=400, detail="Invalid ZIP archive") from exc
    except HTTPException:
        shutil.rmtree(repo_dir, ignore_errors=True)
        delete_index(repo_id)
        delete_repository(repo_id)
        raise
    except Exception as exc:
        shutil.rmtree(repo_dir, ignore_errors=True)
        delete_index(repo_id)
        delete_repository(repo_id)
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        archive_path.unlink(missing_ok=True)


@router.get("")
def list_repositories_route():
    REPOSITORY_ROOT.mkdir(parents=True, exist_ok=True)
    known = {item["repo_id"] for item in list_repositories()}
    for path in REPOSITORY_ROOT.iterdir():
        if path.is_dir() and path.name not in known:
            save_repository({"repo_id": path.name, "repository_name": path.name,
                "repository_path": str(path), "status": "needs_reindex"})
    return {"repositories": list_repositories()}


@router.get("/{repo_id}/files")
def repository_files(repo_id: str):
    repo_dir = _get_repo_dir(repo_id)
    source_root = _source_root(repo_dir)
    result = ingest_repository(source_root)
    symbols_by_file = {}
    for symbol in result["symbols"]:
        symbols_by_file.setdefault(symbol["file_path"], []).append(symbol)
    files = []
    for info in result["files"]:
        path = source_root / info["file_path"]
        try:
            content = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            content = ""
        file_symbols = symbols_by_file.get(info["file_path"], [])
        files.append({
            **info,
            "content": content,
            "symbols": file_symbols,
            "symbolCount": len(file_symbols),
        })
    return {"repo_id": repo_id, "files": files, "symbols": result["symbols"]}


@router.get("/{repo_id}/index-status")
def repository_index_status(repo_id: str):
    _get_repo_dir(repo_id)
    record = get_repository(repo_id) or {"repo_id": repo_id, "status": "needs_reindex"}
    return {**record, **get_index_stats(repo_id)}


@router.post("/{repo_id}/reindex")
def reindex_repository(repo_id: str):
    repo_dir = _get_repo_dir(repo_id)
    try:
        result = ingest_repository(_source_root(repo_dir))
        indexed = index_code_chunks(repo_id, result["chunks"])
        save_repository({"repo_id": repo_id, "repository_name": result["repository_name"],
            "repository_path": str(repo_dir), "status": "ready", "total_files": result["total_files"],
            "total_symbols": result["total_symbols"], "total_chunks": result["total_chunks"],
            "indexed_chunks": indexed, "parse_errors": result["parse_errors"]})
        return {"repo_id": repo_id, "indexed_chunks": indexed,
                "total_files": result["total_files"], "status": "ready"}
    except Exception as exc:
        existing = get_repository(repo_id) or {"repo_id": repo_id, "repository_path": str(repo_dir)}
        existing["status"] = "error"
        save_repository(existing)
        raise HTTPException(status_code=500, detail=f"Re-indexing failed: {exc}") from exc


@router.delete("/{repo_id}")
def remove_repository(repo_id: str):
    repo_dir = _get_repo_dir(repo_id)
    delete_index(repo_id)
    shutil.rmtree(repo_dir)
    delete_repository(repo_id)
    return {"repo_id": repo_id, "deleted": True}
