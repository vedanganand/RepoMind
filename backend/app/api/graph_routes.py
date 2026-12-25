"""Python file dependency graph endpoints."""
from fastapi import APIRouter, HTTPException
from pathlib import Path

from ..api.repository_routes import REPOSITORY_ROOT
from ..code_intelligence.dependency_extractor import extract_project_dependencies
from ..code_intelligence.graph_builder import build_dependency_graph, graph_to_dict

router = APIRouter(prefix="/api/repositories", tags=["Code graph"])


@router.get("/{repo_id}/graph")
def repository_graph(repo_id: str):
    root = (REPOSITORY_ROOT / repo_id).resolve()
    if REPOSITORY_ROOT.resolve() not in root.parents or not root.is_dir():
        raise HTTPException(status_code=404, detail="Repository not found")
    # Support ZIPs with a single enclosing project directory.
    children = list(root.iterdir())
    source_root = children[0] if len(children) == 1 and children[0].is_dir() else root
    dependencies = extract_project_dependencies(source_root)
    graph = build_dependency_graph(dependencies)
    return {"repo_id": repo_id, **graph_to_dict(graph)}
