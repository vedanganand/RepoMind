"""Generate semantic embeddings for symbol-aware code chunks."""
from functools import lru_cache
from typing import Any

import numpy as np

from ..config import settings


@lru_cache(maxsize=1)
def get_embedding_model():
    """Load the configured model once per backend process."""
    try:
        from sentence_transformers import SentenceTransformer
        import torch
    except ImportError as exc:
        raise RuntimeError(
            "sentence-transformers is missing. Install backend requirements."
        ) from exc
    # Limit CPU oversubscription so ingestion leaves capacity for API requests.
    torch.set_num_threads(settings.EMBEDDING_CPU_THREADS)
    return SentenceTransformer(settings.EMBEDDING_MODEL, cache_folder=settings.EMBEDDING_CACHE_PATH)


def chunk_to_embedding_text(chunk: dict[str, Any]) -> str:
    """Include symbol and file context to improve code retrieval."""
    return (
        f"File: {chunk.get('file_path', '')}\n"
        f"Language: {chunk.get('language', 'unknown')}\n"
        f"Symbol type: {chunk.get('symbol_type', 'code')}\n"
        f"Symbol: {chunk.get('symbol', 'module')}\n"
        f"Code:\n{chunk.get('code', '')}"
    )


def embed_texts(texts: list[str]) -> np.ndarray:
    """Return normalized float32 vectors; normalized vectors enable cosine search."""
    if not texts:
        return np.empty((0, 0), dtype=np.float32)

    vectors = get_embedding_model().encode(
        texts,
        convert_to_numpy=True,
        normalize_embeddings=True,
        show_progress_bar=False,
    )
    return np.asarray(vectors, dtype=np.float32)


def embed_chunks(chunks: list[dict[str, Any]]) -> np.ndarray:
    return embed_texts([chunk_to_embedding_text(chunk) for chunk in chunks])
