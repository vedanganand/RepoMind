from pathlib import Path

from backend.app.repository_processing.ingestion import ingest_repository


def test_python_ingestion_creates_ast_chunks(tmp_path: Path):
    (tmp_path / "app.py").write_text(
        "def greet(name):\n    return f'hello {name}'\n", encoding="utf-8"
    )
    (tmp_path / "notes.txt").write_text("not source", encoding="utf-8")
    (tmp_path / ".venv").mkdir()
    (tmp_path / ".venv" / "hidden.py").write_text("def no(): pass")

    result = ingest_repository(tmp_path)

    assert result["total_files"] == 1
    assert result["total_symbols"] == 1
    assert result["total_chunks"] == 1
    assert result["chunks"][0]["symbol"] == "greet"
    assert result["chunks"][0]["start_line"] == 1
