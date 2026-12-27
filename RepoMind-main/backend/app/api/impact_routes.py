"""File-level change impact endpoints."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from .repository_routes import _get_repo_dir, _source_root
from ..code_intelligence.dependency_extractor import extract_project_dependencies
from ..code_intelligence.graph_builder import build_dependency_graph
from ..code_intelligence.impact_analyzer import analyze_impact

router = APIRouter(prefix="/api/repositories", tags=["Change impact"])


class ImpactRequest(BaseModel):
    changed_file: str = Field(min_length=1)


@router.post("/{repo_id}/impact")
def repository_impact(repo_id: str, payload: ImpactRequest):
    source_root = _source_root(_get_repo_dir(repo_id))
    changed_path = (source_root / payload.changed_file).resolve()
    if source_root.resolve() not in changed_path.parents or not changed_path.is_file():
        raise HTTPException(status_code=404, detail="Python source file not found")
    dependencies = extract_project_dependencies(source_root)
    graph = build_dependency_graph(dependencies)
    return analyze_impact(graph, payload.changed_file)
