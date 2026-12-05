import json

import networkx as nx

from backend.app.code_intelligence.impact_analyzer import analyze_impact


def test_analyze_impact_follows_incoming_edges_and_groups_by_depth():
    graph = nx.DiGraph(
        [
            ("direct_b.py", "changed.py"),
            ("direct_a.py", "changed.py"),
            ("app.py", "direct_a.py"),
            ("cli.py", "app.py"),
            ("changed.py", "dependency.py"),
        ]
    )

    result = analyze_impact(graph, "changed.py")

    assert result == {
        "changed_file": "changed.py",
        "direct_dependents": ["direct_a.py", "direct_b.py"],
        "indirect_dependents": ["app.py", "cli.py"],
        "all_affected_files": {
            "1": ["direct_a.py", "direct_b.py"],
            "2": ["app.py"],
            "3": ["cli.py"],
        },
    }


def test_analyze_impact_handles_cycles_without_including_changed_file():
    graph = nx.DiGraph(
        [
            ("changed.py", "helper.py"),
            ("helper.py", "changed.py"),
            ("consumer.py", "helper.py"),
        ]
    )

    result = analyze_impact(graph, "changed.py")

    assert result["direct_dependents"] == ["helper.py"]
    assert result["indirect_dependents"] == ["consumer.py"]
    assert "changed.py" not in result["all_affected_files"].get("1", [])


def test_analyze_impact_returns_empty_groups_for_missing_file_or_empty_graph():
    assert analyze_impact(nx.DiGraph(), "missing.py") == {
        "changed_file": "missing.py",
        "direct_dependents": [],
        "indirect_dependents": [],
        "all_affected_files": {},
    }
    assert analyze_impact(nx.DiGraph([("known.py", "other.py")]), "") == {
        "changed_file": "",
        "direct_dependents": [],
        "indirect_dependents": [],
        "all_affected_files": {},
    }


def test_analyze_impact_result_is_json_serializable():
    graph = nx.DiGraph([("dependent.py", "changed.py")])

    result = analyze_impact(graph, "changed.py")

    assert json.loads(json.dumps(result)) == result
