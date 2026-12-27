"""Persistent FAISS vector store with per-repository indexes."""
import json
import os
import re
import shutil
import threading
from pathlib import Path
from typing import Any
from uuid import uuid4

import numpy as np

from ..config import settings
from .embeddings import embed_chunks, embed_texts


def _faiss():
    try:
        import faiss
    except ImportError as exc:
        raise RuntimeError("FAISS is missing. Install backend requirements.") from exc
    return faiss

# The MVP should run one Uvicorn worker while indexing. This lock is process-local.
_LOCK = threading.RLock()


def _repo_folder(repo_id: str, create: bool = False) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,120}", repo_id):
        raise ValueError("Invalid repo_id")
    safe_id = repo_id
    root = Path(settings.VECTOR_INDEX_PATH).resolve()
    folder = (root / safe_id).resolve()
    if root not in folder.parents:
        raise ValueError("Invalid repo_id")
    if create:
        folder.mkdir(parents=True, exist_ok=True)
    return folder


def _load(repo_id: str):
    folder = _repo_folder(repo_id)
    index_file = folder / "index.faiss"
    metadata_file = folder / "chunks.json"
    manifest_file = folder / 'manifest.json'
    if manifest_file.exists():
        manifest = json.loads(manifest_file.read_text(encoding='utf-8'))
        if manifest.get('embedding_model') != settings.EMBEDDING_MODEL:
            raise RuntimeError('Embedding model changed; re-index this repository')
        generation = manifest.get('generation', '')
        if not re.fullmatch(r'[a-f0-9]{32}', generation):
            raise RuntimeError('Invalid vector manifest; re-index this repository')
        index_file = folder / f'index-{generation}.faiss'
        metadata_file = folder / f'chunks-{generation}.json'
        if not index_file.exists() or not metadata_file.exists():
            raise RuntimeError('Incomplete vector generation; re-index this repository')
    elif index_file.exists() or metadata_file.exists():
        raise RuntimeError('Legacy vector index lacks model metadata; re-index this repository')
    if not index_file.exists() or not metadata_file.exists():
        return None, []
    index = _faiss().read_index(str(index_file))
    chunks = json.loads(metadata_file.read_text(encoding="utf-8"))
    if index.ntotal != len(chunks):
        raise RuntimeError("FAISS index and chunk metadata are out of sync")
    return index, chunks


def _save(repo_id: str, index, chunks: list[dict[str, Any]]) -> None:
    folder = _repo_folder(repo_id, create=True)
    generation = uuid4().hex
    index_tmp = folder / f"index-{generation}.faiss"
    metadata_tmp = folder / f"chunks-{generation}.json"
    _faiss().write_index(index, str(index_tmp))
    metadata_tmp.write_text(
        json.dumps(chunks, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    manifest_tmp = folder / 'manifest.json.tmp'
    manifest_tmp.write_text(json.dumps({'generation': generation,
        'embedding_model': settings.EMBEDDING_MODEL}), encoding='utf-8')
    # One atomic pointer commits both files together; readers never see a mixed pair.
    os.replace(manifest_tmp, folder / 'manifest.json')
    for old in [*folder.glob('index*.faiss'), *folder.glob('chunks*.json')]:
        if old not in {index_tmp, metadata_tmp}:
            try:
                old.unlink()
            except OSError:
                pass  # Old unreferenced generations are harmless and retryable.


def _validate_chunks(chunks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    clean = []
    required = ("file_path", "code", "start_line", "end_line")
    for raw in chunks:
        chunk = dict(raw)
        missing = [key for key in required if key not in chunk]
        if missing:
            raise ValueError(f"Chunk missing required fields: {', '.join(missing)}")
        if not isinstance(chunk["code"], str) or not chunk["code"].strip():
            continue
        if (not isinstance(chunk['start_line'], int) or not isinstance(chunk['end_line'], int)
                or chunk['start_line'] < 1 or chunk['end_line'] < chunk['start_line']):
            raise ValueError('Invalid chunk line range')
        chunk.setdefault("language", "unknown")
        chunk.setdefault("symbol", "module")
        chunk.setdefault("symbol_type", "code")
        clean.append(chunk)
    return clean


def index_chunks(repo_id: str, chunks: list[dict[str, Any]]) -> int:
    """Replace a repository's previous index with embeddings for the supplied chunks.

    Replacing rather than appending prevents duplicate vectors every time a repo
    is re-indexed. The caller must pass the complete current chunk set.
    """
    clean = _validate_chunks(chunks)
    if not clean:
        delete_index(repo_id)
        return 0

    vectors = embed_chunks(clean)
    if vectors.ndim != 2 or vectors.shape[0] != len(clean):
        raise RuntimeError("Embedding model returned an invalid vector matrix")

    with _LOCK:
        index = _faiss().IndexFlatIP(vectors.shape[1])
        index.add(np.ascontiguousarray(vectors, dtype=np.float32))
        _save(repo_id, index, clean)
    return len(clean)


def search_chunks(repo_id: str, query: str, top_k: int = 6) -> list[dict[str, Any]]:
    """Return top matching chunks ranked by cosine similarity."""
    if not query.strip():
        raise ValueError("Search query cannot be empty")
    with _LOCK:
        index, chunks = _load(repo_id)
        if index is None or index.ntotal == 0:
            return []
        query_vector = embed_texts([query])
        scores, ids = index.search(
            np.ascontiguousarray(query_vector, dtype=np.float32),
            min(max(top_k, 1), index.ntotal),
        )

    results = []
    for score, position in zip(scores[0].tolist(), ids[0].tolist()):
        if position < 0:
            continue
        result = dict(chunks[position])
        result["score"] = float(score)
        results.append(result)
    return results


def delete_index(repo_id: str) -> None:
    with _LOCK:
        folder = _repo_folder(repo_id)
        if folder.exists():
            shutil.rmtree(folder)


def get_index_stats(repo_id: str) -> dict[str, int | bool]:
    with _LOCK:
        try:
            index, chunks = _load(repo_id)
        except (RuntimeError, OSError, json.JSONDecodeError) as exc:
            return {'indexed': False, 'chunk_count': 0, 'stale': True, 'message': str(exc)}
        return {
            "indexed": index is not None,
            "chunk_count": len(chunks),
        }
