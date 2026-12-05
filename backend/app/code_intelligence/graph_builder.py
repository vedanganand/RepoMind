"""Build and serialize file dependency graphs."""

from typing import Any, Dict, List

import networkx as nx


def build_dependency_graph(
    dependencies: List[Dict[str, Any]],
) -> nx.DiGraph:
    """Build a directed graph from file dependency records.

    Each record must contain ``source``, ``target``, and ``type`` keys. The
    optional ``line`` value is stored on the edge when present.
    """
    graph = nx.DiGraph()

    for dependency in dependencies:
        source = dependency["source"]
        target = dependency["target"]

        graph.add_node(source, label=source, type="file")
        graph.add_node(target, label=target, type="file")
        graph.add_edge(
            source,
            target,
            relationship=dependency["type"],
            line=dependency.get("line"),
        )

    return graph


def graph_to_dict(graph: nx.DiGraph) -> Dict[str, List[Dict[str, Any]]]:
    """Convert a dependency graph to a JSON-serializable nodes/edges mapping."""
    nodes = [
        {
            "id": node,
            "label": attributes.get("label", node),
            "type": attributes.get("type", "file"),
        }
        for node, attributes in graph.nodes(data=True)
    ]
    edges = [
        {
            "source": source,
            "target": target,
            "relationship": attributes.get("relationship"),
            "line": attributes.get("line"),
        }
        for source, target, attributes in graph.edges(data=True)
    ]

    return {"nodes": nodes, "edges": edges}