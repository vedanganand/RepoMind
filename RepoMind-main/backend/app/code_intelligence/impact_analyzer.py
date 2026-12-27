"""Analyze files affected by a change in a dependency graph."""

from collections import defaultdict, deque
from typing import Any, Dict, List

import networkx as nx


def analyze_impact(
    graph: nx.DiGraph,
    changed_file: str,
) -> Dict[str, Any]:
    """Return files that depend directly or indirectly on ``changed_file``.

    Dependency edges point from a dependent file to the file it depends on,
    so this analysis traverses incoming edges. ``all_affected_files`` groups
    files by their shortest dependency distance, using string depth keys so
    the result is directly JSON-serializable.
    """
    affected_by_depth: Dict[int, List[str]] = defaultdict(list)

    if (
        not isinstance(changed_file, str)
        or not changed_file
        or changed_file not in graph
    ):
        return {
            "changed_file": changed_file,
            "direct_dependents": [],
            "indirect_dependents": [],
            "all_affected_files": {},
        }

    depths = {changed_file: 0}
    pending = deque([changed_file])

    while pending:
        current_file = pending.popleft()
        next_depth = depths[current_file] + 1

        for dependent in graph.predecessors(current_file):
            if dependent in depths:
                continue

            depths[dependent] = next_depth
            affected_by_depth[next_depth].append(dependent)
            pending.append(dependent)

    depth_groups = {
        str(depth): sorted(files)
        for depth, files in sorted(affected_by_depth.items())
    }
    direct_dependents = depth_groups.get("1", [])
    indirect_dependents = [
        file_path
        for depth, files in sorted(affected_by_depth.items())
        if depth > 1
        for file_path in sorted(files)
    ]

    return {
        "changed_file": changed_file,
        "direct_dependents": direct_dependents,
        "indirect_dependents": indirect_dependents,
        "all_affected_files": depth_groups,
    }