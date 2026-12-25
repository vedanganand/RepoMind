"""Discover Python source files for the current RepoMind MVP."""
from pathlib import Path

IGNORED_DIRECTORIES = {
    ".git", "__pycache__", "node_modules", ".venv", "venv",
    "dist", "build", ".mypy_cache", ".pytest_cache", ".tox",
}
MAX_FILE_SIZE = 1024 * 1024


def scan_repository(repository_path):
    root = Path(repository_path).resolve()
    if not root.exists():
        raise FileNotFoundError(f"Repository folder not found: {root}")
    if not root.is_dir():
        raise NotADirectoryError(f"Expected a folder: {root}")

    files = []
    for path in root.rglob("*.py"):
        if any(part in IGNORED_DIRECTORIES for part in path.relative_to(root).parts):
            continue
        try:
            if path.is_symlink() or not path.is_file():
                continue
            size = path.stat().st_size
        except OSError:
            continue
        if size > MAX_FILE_SIZE:
            continue
        files.append({
            "file_path": path.relative_to(root).as_posix(),
            "language": "python",
            "file_size": size,
        })
    return sorted(files, key=lambda item: item["file_path"])
