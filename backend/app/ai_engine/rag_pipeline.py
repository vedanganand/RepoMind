"""Retrieval-Augmented Generation for repository questions."""
import re
from typing import Any

from .llm import LLMConfigurationError, generate_answer
from .retriever import retrieve_relevant_chunks
from .vector_store import index_chunks

SYSTEM_PROMPT = """You are RepoMind, an assistant that explains a software repository.
Use only the repository context supplied in the user message. Do not invent files,
functions, dependencies, behavior, or line numbers. Cite repository-specific claims
using the exact source labels provided, for example [S1]. Never create new source
labels. If the supplied context is insufficient, clearly say what cannot be
determined from the indexed code. Distinguish evidence from inference. Be concise,
but explain relevant control flow when useful."""


def _to_dict(chunk: Any) -> dict:
    if isinstance(chunk, dict):
        return dict(chunk)
    if hasattr(chunk, "model_dump"):
        return chunk.model_dump()
    if hasattr(chunk, "dict"):
        return chunk.dict()
    raise TypeError("Each parsed code chunk must be a dictionary or Pydantic model")


def index_code_chunks(repo_id: str, chunks: list[Any]) -> int:
    """Index the complete parsed chunk list produced by Member 1."""
    return index_chunks(repo_id, [_to_dict(chunk) for chunk in chunks])


def _build_context(chunks: list[dict]) -> tuple[str, list[dict]]:
    context_parts = []
    sources = []

    for number, chunk in enumerate(chunks, start=1):
        source_id = f"S{number}"
        path = chunk.get("file_path", "unknown")
        start = chunk.get("start_line")
        end = chunk.get("end_line")
        symbol = chunk.get("symbol", "module")
        symbol_type = chunk.get("symbol_type", "code")

        context_parts.append(
            f"[{source_id}]\n"
            f"File: {path}\n"
            f"Symbol: {symbol} ({symbol_type})\n"
            f"Lines: {start}-{end}\n"
            f"Code:\n{chunk.get('code', '')}"
        )
        sources.append({
            "source_id": source_id,
            "file_path": path,
            "start_line": start,
            "end_line": end,
            "symbol": symbol,
            "score": round(float(chunk.get("score", 0.0)), 4),
        })

    return "\n\n---\n\n".join(context_parts), sources


def answer_question(repo_id: str, question: str, top_k: int = 6) -> dict:
    if not question or not question.strip():
        raise ValueError("Question cannot be empty")

    retrieved = retrieve_relevant_chunks(repo_id, question.strip(), top_k=top_k)
    if not retrieved:
        return {
            "answer": "No indexed code was found for this repository. Ingest and index the repository before asking questions.",
            "sources": [],
        }

    context, sources = _build_context(retrieved)
    prompt = (
        f"Developer question:\n{question.strip()}\n\n"
        f"Retrieved repository context:\n{context}\n\n"
        "Answer the question using this context and cite each important claim."
    )
    answer = generate_answer(SYSTEM_PROMPT, prompt)

    allowed = {source["source_id"] for source in sources}
    cited = set(re.findall(r"\[(S\d+)\]", answer))
    # Removing a fabricated label leaves its unsupported claim intact. Reject
    # the response instead, and do not present uncited retrieval hits as evidence.
    if not cited or not cited.issubset(allowed):
        return {"answer": "The generated answer did not contain valid repository citations. Please retry or inspect the source files directly.", "sources": []}
    return {"answer": answer.strip(), "sources": [source for source in sources if source['source_id'] in cited]}


__all__ = ["answer_question", "index_code_chunks", "LLMConfigurationError"]
