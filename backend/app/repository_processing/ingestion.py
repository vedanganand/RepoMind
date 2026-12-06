
from pathlib import Path

from .file_scanner import scan_repository
from .chunker import chunk_code
from .parsers.python_parser import PythonParser


def ingest_repository(repository_path):
    """
    Scan a repository, parse Python files and create code chunks.

    Returns repository information, parsed symbols and chunks.
    """

    root = Path(repository_path)

    if not root.exists():
        raise FileNotFoundError(
            f"Repository not found: {repository_path}"
        )

    if not root.is_dir():
        raise NotADirectoryError(
            f"Expected a repository folder: {repository_path}"
        )

    # Step 1: Find supported source files
    files = scan_repository(root)

    # Step 2: Prepare parser and result collections
    parser = PythonParser()

    all_symbols = []
    all_chunks = []
    parse_errors = []

    # Step 3: Process every discovered file
    for file_info in files:

        file_path = file_info["file_path"]
        language = file_info["language"]

        full_path = root / file_path

        try:
            source_code = full_path.read_text(
                encoding="utf-8",
                errors="replace"
            )
        except OSError as error:
            parse_errors.append({
                "file_path": file_path,
                "error": str(error)
            })
            continue

        # Step 4: Parse Python source code
        if language == "python":
            try:
                symbols = parser.parse(
                    source_code,
                    file_path
                )
                all_symbols.extend(symbols)

            except ValueError as error:
                parse_errors.append({
                    "file_path": file_path,
                    "error": str(error)
                })

        # Step 5: Divide source code into chunks
        chunks = chunk_code(
            code=source_code,
            file_path=file_path,
            language=language,
            chunk_size=80,
            overlap=10
        )

        all_chunks.extend(chunks)

    # Step 6: Return complete repository information
    return {
        "repository_name": root.name,
        "repository_path": str(root.resolve()),
        "total_files": len(files),
        "files": files,
        "total_symbols": len(all_symbols),
        "symbols": all_symbols,
        "total_chunks": len(all_chunks),
        "chunks": all_chunks,
        "parse_errors": parse_errors
    }
