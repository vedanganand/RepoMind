"""Repository upload, ingestion, indexing, and listing endpoints."""
import re
import shutil
import zipfile
import io
import hashlib
import threading
import weakref
import stat
from contextlib import contextmanager
from pathlib import Path, PurePosixPath
from uuid import uuid4

from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from ..ai_engine.rag_pipeline import index_code_chunks
from ..config import PROJECT_ROOT
from ..repository_processing.ingestion import ingest_repository
from ..repository_processing.file_scanner import scan_repository
from ..models.database import delete_repository, get_repository, init_db, list_repositories, save_repository
from ..ai_engine.vector_store import delete_index, get_index_stats

router = APIRouter(prefix="/api/repositories", tags=["Repositories"])
REPOSITORY_ROOT = PROJECT_ROOT / "storage" / "repositories"
MAX_ARCHIVE_BYTES = 50 * 1024 * 1024
MAX_EXTRACTED_BYTES = 200 * 1024 * 1024
MAX_FILES = 5000
init_db()
_REPOSITORY_LOCKS = weakref.WeakValueDictionary()
_LOCKS_GUARD = threading.Lock()


@contextmanager
def repository_lock(repo_id: str):
    with _LOCKS_GUARD:
        lock = _REPOSITORY_LOCKS.get(repo_id)
        if lock is None:
            lock = threading.RLock()
            _REPOSITORY_LOCKS[repo_id] = lock
    with lock:
        yield


class SourceFile(BaseModel):
    path: str = Field(min_length=1, max_length=1024)
    content: str


class SourceImport(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    files: list[SourceFile] = Field(min_length=1, max_length=5000)


@router.post('/import')
async def import_source_files(payload: SourceImport):
    """Use the same authoritative ingestion for folder, GitHub and demo imports."""
    return await run_in_threadpool(_process_source_import, payload)


def _process_source_import(payload: SourceImport):
    if sum(len(item.content.encode('utf-8')) for item in payload.files) > MAX_ARCHIVE_BYTES:
        raise HTTPException(status_code=413, detail='Source import exceeds 50 MB')
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
        for item in payload.files:
            archive.writestr(item.path, item.content)
    name = re.sub(r'[^a-zA-Z0-9_-]+', '-', payload.name).strip('-') or 'repository'
    return _process_upload(f'{name}.zip', output.getvalue())


def _repository_path(repo_id: str) -> Path:
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,120}", repo_id):
        raise HTTPException(status_code=404, detail="Repository not found")
    root = REPOSITORY_ROOT.resolve()
    path = (root / repo_id).resolve()
    if root not in path.parents:
        raise HTTPException(status_code=404, detail="Repository not found")
    return path


def _get_repo_dir(repo_id: str) -> Path:
    path = _repository_path(repo_id)
    if not path.is_dir():
        raise HTTPException(status_code=404, detail="Repository not found")
    return path


def _source_root(repo_dir: Path) -> Path:
    children = list(repo_dir.iterdir())
    if len(children) == 1 and children[0].is_dir() and not (children[0] / '__init__.py').exists():
        return children[0]
    return repo_dir


def _source_digest(root: Path) -> str:
    digest = hashlib.sha256()
    for item in scan_repository(root):
        digest.update(item['file_path'].encode('utf-8'))
        digest.update(b'\0')
        digest.update((root / item['file_path']).read_bytes())
        digest.update(b'\0')
    return digest.hexdigest()


def _safe_extract(archive_path: Path, destination: Path) -> None:
    total = 0
    with zipfile.ZipFile(archive_path) as archive:
        entries = archive.infolist()
        if len(entries) > MAX_FILES:
            raise ValueError(f"Archive contains more than {MAX_FILES} entries")
        for item in entries:
            if stat.S_ISLNK(item.external_attr >> 16):
                raise ValueError('ZIP symlinks are not supported')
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
    content = await file.read(MAX_ARCHIVE_BYTES + 1)
    if len(content) > MAX_ARCHIVE_BYTES:
        raise HTTPException(status_code=413, detail="ZIP exceeds 50 MB upload limit")
    return await run_in_threadpool(_process_upload, file.filename, content)


def _process_upload(filename: str, content: bytes, progress=None):
    progress = progress or (lambda stage: None)
    REPOSITORY_ROOT.mkdir(parents=True, exist_ok=True)
    repo_id = re.sub(r"[^a-zA-Z0-9_-]+", "-", Path(filename).stem).strip("-").lower()[:100]
    repo_id = f"{repo_id or 'repository'}-{uuid4().hex[:8]}"
    repo_dir = REPOSITORY_ROOT / repo_id
    archive_path = REPOSITORY_ROOT / f"{repo_id}.zip"
    try:
        if len(content) > MAX_ARCHIVE_BYTES:
            raise HTTPException(status_code=413, detail="ZIP exceeds 50 MB upload limit")
        archive_path.write_bytes(content)
        repo_dir.mkdir(parents=True, exist_ok=False)
        progress('Extracting files')
        _safe_extract(archive_path, repo_dir)
        # Handle ZIPs with a single enclosing project directory.
        source_root = _source_root(repo_dir)
        progress('Scanning and parsing source files')
        result = ingest_repository(source_root)
        if source_root == repo_dir:
            result['repository_name'] = Path(filename).stem
        if not result["chunks"]:
            raise ValueError("No parsable Python code chunks were found in the ZIP")
        progress('Generating embeddings and indexing')
        indexed = index_code_chunks(repo_id, result["chunks"])
        progress('Saving repository')
        save_repository({"repo_id": repo_id, "repository_name": result["repository_name"],
            "original_filename": filename, "repository_path": str(repo_dir), "status": "ready",
            "total_files": result["total_files"], "total_symbols": result["total_symbols"],
            "total_chunks": result["total_chunks"], "indexed_chunks": indexed,
            "parse_errors": len(result["parse_errors"]), "source_digest": _source_digest(source_root)})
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
        if path.is_dir() and path.name not in known and not (REPOSITORY_ROOT / f'{path.name}.zip').exists():
            save_repository({"repo_id": path.name, "repository_name": path.name,
                "repository_path": str(path), "status": "needs_reindex"})
    for record in list_repositories():
        if not _repository_path(record['repo_id']).is_dir() and record['status'] != 'missing_sources':
            record['status'] = 'missing_sources'
            save_repository(record)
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
            "line_count": len(content.splitlines()),
            "symbols": file_symbols,
            "symbolCount": len(file_symbols),
        })
    return {"repo_id": repo_id, "files": files, "symbols": result["symbols"]}


@router.get("/{repo_id}/index-status")
def repository_index_status(repo_id: str):
    repo_dir = _get_repo_dir(repo_id)
    record = get_repository(repo_id) or {"repo_id": repo_id, "status": "needs_reindex"}
    stats = get_index_stats(repo_id)
    if stats['indexed'] and record.get('source_digest') != _source_digest(_source_root(repo_dir)):
        stats.update(indexed=False, stale=True, message='Repository source changed; re-index required')
    return {**record, **stats}


@router.post("/{repo_id}/reindex")
def reindex_repository(repo_id: str):
    with repository_lock(repo_id):
        return _reindex_repository(repo_id)


def _reindex_repository(repo_id: str):
    repo_dir = _get_repo_dir(repo_id)
    try:
        source_root = _source_root(repo_dir)
        digest = _source_digest(source_root)
        result = ingest_repository(source_root)
        indexed = index_code_chunks(repo_id, result["chunks"])
        if digest != _source_digest(source_root):
            raise RuntimeError('Repository source changed during indexing; retry re-indexing')
        save_repository({"repo_id": repo_id, "repository_name": result["repository_name"],
            "repository_path": str(repo_dir), "status": "ready", "total_files": result["total_files"],
            "total_symbols": result["total_symbols"], "total_chunks": result["total_chunks"],
            "indexed_chunks": indexed, "parse_errors": len(result["parse_errors"]),
            "source_digest": digest})
        return {"repo_id": repo_id, "indexed_chunks": indexed,
                "total_files": result["total_files"], "status": "ready"}
    except Exception as exc:
        existing = get_repository(repo_id) or {"repo_id": repo_id, "repository_path": str(repo_dir)}
        existing["status"] = "error"
        save_repository(existing)
        raise HTTPException(status_code=500, detail=f"Re-indexing failed: {exc}") from exc


@router.delete("/{repo_id}")
def remove_repository(repo_id: str):
    with repository_lock(repo_id):
        return _remove_repository(repo_id)


def _remove_repository(repo_id: str):
    repo_dir = _repository_path(repo_id)
    if not repo_dir.is_dir() and get_repository(repo_id) is None:
        raise HTTPException(status_code=404, detail='Repository not found')
    delete_index(repo_id)
    if repo_dir.exists():
        shutil.rmtree(repo_dir)
    delete_repository(repo_id)
    return {"repo_id": repo_id, "deleted": True}
