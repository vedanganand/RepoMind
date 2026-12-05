"""Extract function, class, and call structure from Python source files."""

import ast
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union


FilePath = Union[str, Path]


class _StructureVisitor(ast.NodeVisitor):
    """Collect definitions and call sites while tracking lexical scopes."""

    def __init__(self) -> None:
        self.functions: List[Dict[str, Any]] = []
        self.classes: List[Dict[str, Any]] = []
        self.calls: List[Dict[str, Any]] = []
        self.scope_stack: List[Tuple[str, str]] = []
        self.function_stack: List[str] = []
        self.class_stack: List[Dict[str, Any]] = []

    def _qualified_name(self, name: str) -> str:
        scope_names = [scope_name for scope_name, _ in self.scope_stack]
        return ".".join(scope_names + [name])

    def _current_scope(self) -> Optional[str]:
        if not self.scope_stack:
            return None
        return ".".join(scope_name for scope_name, _ in self.scope_stack)

    @staticmethod
    def _argument_names(arguments: ast.arguments) -> List[str]:
        names = [argument.arg for argument in arguments.posonlyargs]
        names.extend(argument.arg for argument in arguments.args)
        if arguments.vararg is not None:
            names.append(arguments.vararg.arg)
        names.extend(argument.arg for argument in arguments.kwonlyargs)
        if arguments.kwarg is not None:
            names.append(arguments.kwarg.arg)
        return names

    @staticmethod
    def _expression_name(expression: ast.AST) -> str:
        if isinstance(expression, ast.Name):
            return expression.id
        if isinstance(expression, ast.Attribute):
            parent_name = _StructureVisitor._expression_name(expression.value)
            return f"{parent_name}.{expression.attr}" if parent_name else expression.attr
        return ast.unparse(expression)

    def _visit_function_header(self, node: Union[ast.FunctionDef, ast.AsyncFunctionDef]) -> None:
        for expression in node.decorator_list:
            self.visit(expression)

        for default in node.args.defaults:
            self.visit(default)
        for default in node.args.kw_defaults:
            if default is not None:
                self.visit(default)

        arguments = (
            node.args.posonlyargs
            + node.args.args
            + node.args.kwonlyargs
        )
        if node.args.vararg is not None:
            arguments.append(node.args.vararg)
        if node.args.kwarg is not None:
            arguments.append(node.args.kwarg)

        for argument in arguments:
            if argument.annotation is not None:
                self.visit(argument.annotation)
        if node.returns is not None:
            self.visit(node.returns)

    def _visit_function(
        self,
        node: Union[ast.FunctionDef, ast.AsyncFunctionDef],
        is_async: bool,
    ) -> None:
        self._visit_function_header(node)

        qualified_name = self._qualified_name(node.name)
        self.functions.append(
            {
                "name": node.name,
                "qualified_name": qualified_name,
                "arguments": self._argument_names(node.args),
                "line": node.lineno,
                "scope": self._current_scope(),
                "is_async": is_async,
            }
        )

        if self.scope_stack and self.scope_stack[-1][1] == "class":
            methods = self.class_stack[-1]["methods"]
            if node.name not in methods:
                methods.append(node.name)

        self.scope_stack.append((node.name, "function"))
        self.function_stack.append(qualified_name)
        for statement in node.body:
            self.visit(statement)
        self.function_stack.pop()
        self.scope_stack.pop()

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self._visit_function(node, is_async=False)

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
        self._visit_function(node, is_async=True)

    def visit_ClassDef(self, node: ast.ClassDef) -> None:
        for expression in node.decorator_list:
            self.visit(expression)
        for base in node.bases:
            self.visit(base)
        for keyword in node.keywords:
            self.visit(keyword.value)

        class_record = {
            "name": node.name,
            "qualified_name": self._qualified_name(node.name),
            "line": node.lineno,
            "parent_classes": [
                self._expression_name(base) for base in node.bases
            ],
            "methods": [],
        }
        self.classes.append(class_record)

        self.scope_stack.append((node.name, "class"))
        self.class_stack.append(class_record)
        for statement in node.body:
            self.visit(statement)
        self.class_stack.pop()
        self.scope_stack.pop()

    def visit_Call(self, node: ast.Call) -> None:
        self.calls.append(
            {
                "caller": self.function_stack[-1] if self.function_stack else None,
                "callee": self._expression_name(node.func),
                "line": node.lineno,
            }
        )
        self.generic_visit(node)


def _analyze_file(file_path: FilePath) -> Dict[str, Any]:
    """Read and analyze a Python file, returning empty results on read/parse errors."""
    file_name = str(file_path)
    result: Dict[str, Any] = {
        "file": file_name,
        "functions": [],
        "classes": [],
        "calls": [],
    }

    try:
        source = Path(file_path).read_text(encoding="utf-8")
        tree = ast.parse(source, filename=file_name)
    except (OSError, UnicodeDecodeError, SyntaxError, ValueError):
        return result

    visitor = _StructureVisitor()
    visitor.visit(tree)
    result["functions"] = visitor.functions
    result["classes"] = visitor.classes
    result["calls"] = visitor.calls
    return result


def extract_functions(file_path: FilePath) -> List[Dict[str, Any]]:
    """Extract function and method definitions from a Python file.

    Each record includes argument names, source line, enclosing scope,
    qualified name, and whether the definition is asynchronous.
    """
    return _analyze_file(file_path)["functions"]


def extract_classes(file_path: FilePath) -> List[Dict[str, Any]]:
    """Extract class definitions, base classes, and directly defined methods."""
    return _analyze_file(file_path)["classes"]


def extract_function_calls(file_path: FilePath) -> List[Dict[str, Any]]:
    """Extract call sites with their enclosing function and called expression."""
    return _analyze_file(file_path)["calls"]


def analyze_python_file(file_path: FilePath) -> Dict[str, Any]:
    """Return all extracted definitions and calls for a Python source file."""
    return _analyze_file(file_path)
