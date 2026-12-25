"""File-level change impact endpoints."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from .repository_routes import REPOSITORY_ROOT
from ..code_intelligence.dependency_extractor import extract_project_dependencies
from ..code_intelligence.graph_builder import build_dependency_graph
from ..code_intelligence.impact_analyzer import analyze_impact

router = APIRouter(prefix="/api/repositories", tags=["Change impact"])


class ImpactRequest(BaseModel):
    changed_file: str = Field(min_length=1)


@router.post("/{repo_id}/impact")
def repository_impact(repo_id: str, payload: ImpactRequest):
    root = (REPOSITORY_ROOT / repo_id).resolve()
    if REPOSITORY_ROOT.resolve() not in root.parents or not root.is_dir():
        raise HTTPException(status_code=404, detail="Repository not found")
    children = list(root.iterdir())
    source_root = children[0] if len(children) == 1 and children[0].is_dir() else root
    dependencies = extract_project_dependencies(source_root)
    graph = build_dependency_graph(dependencies)
    return analyze_impact(graph, payload.changed_file)
