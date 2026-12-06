
from pathlib import Path

# Folders that we don't want to scan
IGNORED_DIRECTORIES = {
    ".git",
    "__pycache__",
    "node_modules",
    ".venv",
    "venv",
    "dist",
    "build",
}

# File extensions that RepoMind can recognize
SUPPORTED_EXTENSIONS = {
    ".py": "python",
    ".js": "javascript",
    ".jsx": "javascript",
    ".ts": "typescript",
    ".tsx": "typescript",
    ".java": "java",
    ".cpp": "cpp",
    ".c": "c",
    ".go": "go",
}

# Don't scan files larger than 1 MB
MAX_FILE_SIZE = 1024 * 1024


def scan_repository(repository_path):
    """
    Scan a repository and find supported source-code files.

    Returns a list containing information about each file.
    """

    root = Path(repository_path)

    # Check whether the given folder exists
    if not root.exists():
        raise FileNotFoundError(
            f"Repository folder not found: {repository_path}"
        )

    if not root.is_dir():
        raise NotADirectoryError(
            f"Expected a folder, received: {repository_path}"
        )

    scanned_files = []

    # Visit files and folders inside the repository
    for file_path in root.rglob("*"):

        # Ignore folders such as node_modules and .git
        if any(
            part in IGNORED_DIRECTORIES
            for part in file_path.parts
        ):
            continue

        # Only process actual files
        if not file_path.is_file():
            continue

        # Check whether the file extension is supported
        language = SUPPORTED_EXTENSIONS.get(file_path.suffix.lower())

        if language is None:
            continue

        # Ignore files that are too large
        try:
            file_size = file_path.stat().st_size
        except OSError:
            continue

        if file_size > MAX_FILE_SIZE:
            continue

        # Store information about the discovered file
        scanned_files.append({
            "file_path": file_path.relative_to(root).as_posix(),
            "language": language,
            "file_size": file_size,
        })

    return scanned_files
