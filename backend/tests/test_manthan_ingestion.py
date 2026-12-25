from backend.app.repository_processing.ingestion import ingest_repository


def test_sample_repository_ingestion():
    result = ingest_repository("sample_repositories/python_demo")

    assert result["repository_name"] == "python_demo"
    assert result["total_files"] == 2
    assert result["total_symbols"] == 8
    # Symbol-aware ingestion creates one chunk for each class/function.
    assert result["total_chunks"] == 7
    assert result["parse_errors"] == []

    file_names = {item["file_path"] for item in result["files"]}
    assert file_names == {"main.py", "greetings.py"}
