import json

import networkx as nx

from backend.app.code_intelligence.graph_builder import (
    build_dependency_graph,
    graph_to_dict,
)


def test_build_dependency_graph_creates_directed_edges_and_file_nodes():
    dependencies = [
        {
            "source": "app/main.py",
            "target": "app/utils.py",
            "type": "imports",
            "line": 4,
        },
        {
            "source": "app/main.py",
            "target": "app/config.py",
            "type": "imports",
            "line": 5,
        },
    ]

    graph = build_dependency_graph(dependencies)

    assert isinstance(graph, nx.DiGraph)
    assert graph.number_of_nodes() == 3
    assert graph.number_of_edges() == 2
    assert graph.has_edge("app/main.py", "app/utils.py")
    assert not graph.has_edge("app/utils.py", "app/main.py")
    assert graph.nodes["app/main.py"] == {
        "label": "app/main.py",
        "type": "file",
    }
    assert graph.edges["app/main.py", "app/utils.py"] == {
        "relationship": "imports",
        "line": 4,
    }


def test_build_dependency_graph_handles_empty_input():
    graph = build_dependency_graph([])

    assert isinstance(graph, nx.DiGraph)
    assert graph.number_of_nodes() == 0
    assert graph.number_of_edges() == 0


def test_build_dependency_graph_deduplicates_repeated_relationships():
    dependency = {
        "source": "app/main.py",
        "target": "app/utils.py",
        "type": "imports",
        "line": 4,
    }

    graph = build_dependency_graph([dependency, dependency.copy()])

    assert graph.number_of_nodes() == 2
    assert graph.number_of_edges() == 1
    assert graph.edges["app/main.py", "app/utils.py"]["line"] == 4


def test_graph_to_dict_is_json_compatible_and_includes_required_fields():
    graph = build_dependency_graph(
        [
            {
                "source": "app/main.py",
                "target": "app/utils.py",
                "type": "imports",
            }
        ]
    )

    result = graph_to_dict(graph)

    assert result == {
        "nodes": [
            {"id": "app/main.py", "label": "app/main.py", "type": "file"},
            {"id": "app/utils.py", "label": "app/utils.py", "type": "file"},
        ],
        "edges": [
            {
                "source": "app/main.py",
                "target": "app/utils.py",
                "relationship": "imports",
                "line": None,
            }
        ],
    }
    json.dumps(result)