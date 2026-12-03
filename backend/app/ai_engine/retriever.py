"""Semantic retrieval layer used by the RAG pipeline."""
from .vector_store import search_chunks


def retrieve_relevant_chunks(repo_id: str, question: str, top_k: int = 6) -> list[dict]:
    return search_chunks(repo_id=repo_id, query=question, top_k=top_k)
