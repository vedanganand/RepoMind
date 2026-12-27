from backend.app.ai_engine.rag_pipeline import _build_context


def test_context_contains_file_symbol_and_line_citation():
    chunks = [{
        "file_path": "src/auth.py",
        "symbol": "validate_token",
        "symbol_type": "function",
        "start_line": 10,
        "end_line": 18,
        "code": "def validate_token(token): pass",
        "score": 0.82,
    }]

    context, sources = _build_context(chunks)

    assert "[S1]" in context
    assert "src/auth.py" in context
    assert "Lines: 10-18" in context
    assert sources[0]["source_id"] == "S1"
    assert sources[0]["file_path"] == "src/auth.py"
    assert sources[0]["start_line"] == 10
    assert sources[0]["end_line"] == 18
