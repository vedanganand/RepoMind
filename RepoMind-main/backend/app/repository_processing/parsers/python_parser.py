
import ast

from .base_parser import BaseParser


class PythonParser(BaseParser):
    """
    Parses Python source code and extracts functions,
    classes and imports with their line numbers.
    """

    def parse(self, source_code, file_path):
        try:
            tree = ast.parse(source_code)
        except SyntaxError as error:
            raise ValueError(
                f"Could not parse {file_path}: {error}"
            ) from error

        lines = source_code.splitlines()
        results = []
        parents = {child: parent for parent in ast.walk(tree) for child in ast.iter_child_nodes(parent)}

        for node in ast.walk(tree):
            scope = []
            parent = parents.get(node)
            while parent is not None:
                if isinstance(parent, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    scope.append(parent.name)
                parent = parents.get(parent)
            qualified_name = '.'.join([*reversed(scope), getattr(node, 'name', None) or 'import'])

            # Extract functions and methods
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):

                start_line = min(
                    [node.lineno] +
                    [decorator.lineno for decorator in node.decorator_list]
                )
                end_line = node.end_lineno

                results.append({
                    "file_path": file_path,
                    "language": "python",
                    "symbol": node.name,
                    "name": node.name,
                    "qualified_name": qualified_name,
                    "is_async": isinstance(node, ast.AsyncFunctionDef),
                    "arguments": [argument.arg for argument in [*node.args.posonlyargs, *node.args.args, *node.args.kwonlyargs]],
                    "symbol_type": "function",
                    "code": "\n".join(
                        lines[start_line - 1:end_line]
                    ),
                    "start_line": start_line,
                    "end_line": end_line
                })

            # Extract classes
            elif isinstance(node, ast.ClassDef):

                start_line = min(
                    [node.lineno] +
                    [decorator.lineno for decorator in node.decorator_list]
                )
                end_line = node.end_lineno

                results.append({
                    "file_path": file_path,
                    "language": "python",
                    "symbol": node.name,
                    "symbol_type": "class",
                    "name": node.name,
                    "qualified_name": qualified_name,
                    "code": "\n".join(
                        lines[start_line - 1:end_line]
                    ),
                    "start_line": start_line,
                    "end_line": end_line
                })

            # Extract imports
            elif isinstance(node, (ast.Import, ast.ImportFrom)):

                start_line = node.lineno
                end_line = node.end_lineno

                results.append({
                    "file_path": file_path,
                    "language": "python",
                    "symbol": "import",
                    "symbol_type": "import",
                    "name": "import",
                    "qualified_name": "import",
                    "code": "\n".join(
                        lines[start_line - 1:end_line]
                    ),
                    "start_line": start_line,
                    "end_line": end_line
                })

        results.sort(
            key=lambda item: (
                item["start_line"],
                item["end_line"],
                item["symbol_type"]
            )
        )

        return results
