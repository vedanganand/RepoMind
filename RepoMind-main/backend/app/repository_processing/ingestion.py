"""Python-only repository ingestion pipeline."""
from pathlib import Path

from .file_scanner import scan_repository
from .parsers.python_parser import PythonParser


def ingest_repository(repository_path):
    root = Path(repository_path).resolve()
    files = scan_repository(root)
    parser = PythonParser()
    symbols, chunks, errors = [], [], []

    for info in files:
        relative = info["file_path"]
        path = root / relative
        try:
            source = path.read_text(encoding="utf-8", errors="replace")
            parsed = parser.parse(source, relative)
            symbols.extend(parsed)
            # AST symbols form coherent retrieval chunks; preserve module code
            # when a file contains no definitions/imports.
            file_chunks = [
                item for item in parsed
                if item.get("symbol_type") in {"function", "class"}
            ]
            if not file_chunks and source.strip():
                lines = source.splitlines()
                file_chunks = [{
                    "file_path": relative, "language": "python",
                    "symbol": "module", "symbol_type": "module",
                    "code": source, "start_line": 1,
                    "end_line": max(1, len(lines)),
                }]
            chunks.extend(file_chunks)
        except (OSError, ValueError) as exc:
            errors.append({"file_path": relative, "error": str(exc)})

    return {
        "repository_name": root.name,
        "repository_path": str(root),
        "total_files": len(files),
        "files": files,
        "total_symbols": len(symbols),
        "symbols": symbols,
        "total_chunks": len(chunks),
        "chunks": chunks,
        "parse_errors": errors,
    }
