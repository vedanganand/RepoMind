
import ast
from pathlib import Path
from ..repository_processing.file_scanner import scan_repository


def get_python_files(project_root):
    """Find all Python files inside a project."""
    root = Path(project_root).resolve()

    return [root / item['file_path'] for item in scan_repository(root)]


def extract_imports(file_path):
    """Extract import statements from a Python file."""
    file_path = Path(file_path)

    try:
        source = file_path.read_text(encoding="utf-8")
        tree = ast.parse(source)
    except (OSError, UnicodeDecodeError, SyntaxError):
        return []

    imports = []

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imports.append({
                    "module": alias.name,
                    "line": node.lineno,
                    "type": "import"
                })

        elif isinstance(node, ast.ImportFrom):
            imports.append({
                "module": node.module or "",
                "names": [alias.name for alias in node.names],
                "level": node.level,
                "line": node.lineno,
                "type": "from_import"
            })

    return imports


def extract_project_dependencies(project_root):
    """
    Identify dependencies between Python files
    within the same project.
    """
    root = Path(project_root).resolve()
    python_files = get_python_files(root)

    module_map = {}

    # Map module names to their corresponding files.
    for file_path in python_files:
        relative_path = file_path.relative_to(root)
        module_name = ".".join(relative_path.with_suffix("").parts)

        if module_name.endswith(".__init__"):
            module_name = module_name[:-9]

        module_map[module_name] = relative_path.as_posix()

    dependencies = []

    for file_path in python_files:
        relative_path = file_path.relative_to(root)
        source_file = relative_path.as_posix()

        imports = extract_imports(file_path)

        for item in imports:
            module = item["module"]
            candidates = []

            if item["type"] == "import":
                candidates.append(module)

            else:
                package_parts = list(relative_path.with_suffix("").parts[:-1])

                if item["level"] > 0:
                    remove_count = item["level"] - 1
                    if remove_count > len(package_parts):
                        continue

                    base_parts = package_parts[:len(package_parts) - remove_count]
                else:
                    base_parts = []

                if module:
                    base_parts.extend(module.split("."))

                if base_parts:
                    candidates.append(".".join(base_parts))
                for name in item["names"]:
                    if name != "*":
                        candidates.append(".".join([*base_parts, name]))

            for candidate in candidates:
                target_file = module_map.get(candidate)

                if target_file and target_file != source_file:
                    dependencies.append({
                        "source": source_file,
                        "target": target_file,
                        "type": "imports",
                        "line": item["line"]
                    })

    # Remove duplicate relationships.
    unique_dependencies = {
        (
            item["source"],
            item["target"],
            item["line"]
        ): item
        for item in dependencies
    }

    return list(unique_dependencies.values())
