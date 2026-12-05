from backend.app.code_intelligence.function_mapper import (
    analyze_python_file,
    extract_classes,
    extract_function_calls,
    extract_functions,
)


def test_extract_functions_from_simple_file(tmp_path):
    file_path = tmp_path / "simple.py"
    file_path.write_text("def greet(name):\n    return name\n", encoding="utf-8")

    functions = extract_functions(file_path)

    assert functions == [
        {
            "name": "greet",
            "qualified_name": "greet",
            "arguments": ["name"],
            "line": 1,
            "scope": None,
            "is_async": False,
        }
    ]


def test_extract_classes_and_their_methods(tmp_path):
    file_path = tmp_path / "service.py"
    file_path.write_text(
        "class Base:\n"
        "    pass\n"
        "\n"
        "class Service(Base):\n"
        "    def run(self, value):\n"
        "        return value\n",
        encoding="utf-8",
    )

    classes = extract_classes(file_path)
    functions = extract_functions(file_path)

    assert classes[1] == {
        "name": "Service",
        "qualified_name": "Service",
        "line": 4,
        "parent_classes": ["Base"],
        "methods": ["run"],
    }
    assert functions[0]["scope"] == "Service"
    assert functions[0]["arguments"] == ["self", "value"]


def test_extract_all_function_argument_kinds(tmp_path):
    file_path = tmp_path / "arguments.py"
    file_path.write_text(
        "def configure(pos_only, /, regular, *items, option, **extras):\n"
        "    pass\n",
        encoding="utf-8",
    )

    functions = extract_functions(file_path)

    assert functions[0]["arguments"] == [
        "pos_only",
        "regular",
        "items",
        "option",
        "extras",
    ]


def test_extract_async_functions(tmp_path):
    file_path = tmp_path / "async_module.py"
    file_path.write_text("async def load(url):\n    return url\n", encoding="utf-8")

    functions = extract_functions(file_path)

    assert functions[0]["name"] == "load"
    assert functions[0]["is_async"] is True
    assert functions[0]["line"] == 1


def test_extract_calls_with_callers_and_attributes(tmp_path):
    file_path = tmp_path / "calls.py"
    file_path.write_text(
        "def run():\n"
        "    validate()\n"
        "    client.send()\n"
        "\n"
        "class Handler:\n"
        "    def handle(self):\n"
        "        self.validate()\n",
        encoding="utf-8",
    )

    calls = extract_function_calls(file_path)

    assert calls == [
        {"caller": "run", "callee": "validate", "line": 2},
        {"caller": "run", "callee": "client.send", "line": 3},
        {"caller": "Handler.handle", "callee": "self.validate", "line": 7},
    ]


def test_extract_nested_functions_and_calls(tmp_path):
    file_path = tmp_path / "nested.py"
    file_path.write_text(
        "def outer():\n"
        "    def inner(value):\n"
        "        process(value)\n"
        "    inner(1)\n",
        encoding="utf-8",
    )

    result = analyze_python_file(file_path)

    assert [function["qualified_name"] for function in result["functions"]] == [
        "outer",
        "outer.inner",
    ]
    assert result["functions"][1]["scope"] == "outer"
    assert result["calls"] == [
        {"caller": "outer.inner", "callee": "process", "line": 3},
        {"caller": "outer", "callee": "inner", "line": 4},
    ]


def test_invalid_python_syntax_returns_empty_extractions(tmp_path):
    file_path = tmp_path / "invalid.py"
    file_path.write_text("def broken(:\n    pass\n", encoding="utf-8")

    assert extract_functions(file_path) == []
    assert extract_classes(file_path) == []
    assert extract_function_calls(file_path) == []
    assert analyze_python_file(file_path) == {
        "file": str(file_path),
        "functions": [],
        "classes": [],
        "calls": [],
    }


def test_empty_python_file_returns_empty_extractions(tmp_path):
    file_path = tmp_path / "empty.py"
    file_path.write_text("", encoding="utf-8")

    assert analyze_python_file(file_path) == {
        "file": str(file_path),
        "functions": [],
        "classes": [],
        "calls": [],
    }
