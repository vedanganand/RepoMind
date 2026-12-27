"""Python file dependency graph endpoints."""
from fastapi import APIRouter, HTTPException
from pathlib import Path

from ..api.repository_routes import _get_repo_dir, _source_root
from ..code_intelligence.dependency_extractor import extract_project_dependencies, get_python_files
from ..code_intelligence.graph_builder import build_dependency_graph, graph_to_dict

router = APIRouter(prefix="/api/repositories", tags=["Code graph"])


@router.get("/{repo_id}/graph")
def repository_graph(repo_id: str):
    source_root = _source_root(_get_repo_dir(repo_id))
    dependencies = extract_project_dependencies(source_root)
    graph = build_dependency_graph(dependencies)
    for path in get_python_files(source_root):
        name = path.relative_to(source_root).as_posix()
        graph.add_node(name, label=name, type="file")
    return {"repo_id": repo_id, **graph_to_dict(graph)}
