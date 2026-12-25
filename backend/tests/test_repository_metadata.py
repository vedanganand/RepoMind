from backend.app.models import database


def test_repository_metadata_crud(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "test.db")
    database.init_db()
    record = {
        "repo_id": "repo-test-123", "repository_name": "Example",
        "repository_path": str(tmp_path / "repo"), "status": "ready",
        "total_files": 3, "total_symbols": 5, "total_chunks": 7,
        "indexed_chunks": 7, "parse_errors": 0,
    }
    database.save_repository(record)
    saved = database.get_repository("repo-test-123")
    assert saved["repository_name"] == "Example"
    assert saved["indexed_chunks"] == 7
    assert database.list_repositories()[0]["repo_id"] == "repo-test-123"
    database.delete_repository("repo-test-123")
    assert database.get_repository("repo-test-123") is None
