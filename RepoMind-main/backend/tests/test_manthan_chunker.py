
from backend.app.repository_processing.chunker import chunk_code


print("\n========== REPOMIND CHUNKER TEST ==========\n")


# TEST 1: Check whether a small Python program becomes one chunk

sample_code = """def add(a, b):
    return a + b

def subtract(a, b):
    return a - b"""

chunks = chunk_code(
    code=sample_code,
    file_path="sample.py",
    language="python"
)

assert len(chunks) == 1
assert chunks[0]["file_path"] == "sample.py"
assert chunks[0]["language"] == "python"
assert chunks[0]["start_line"] == 1
assert chunks[0]["end_line"] == 5

print("TEST 1 PASSED: Small code creates one chunk")


# TEST 2: Check whether large code is divided correctly

large_code = "\n".join(
    f"print({i})" for i in range(1, 11)
)

chunks = chunk_code(
    code=large_code,
    file_path="large.py",
    language="python",
    chunk_size=4,
    overlap=1
)

assert len(chunks) == 3

assert chunks[0]["start_line"] == 1
assert chunks[0]["end_line"] == 4

assert chunks[1]["start_line"] == 4
assert chunks[1]["end_line"] == 7

assert chunks[2]["start_line"] == 7
assert chunks[2]["end_line"] == 10

print("TEST 2 PASSED: Large code is divided correctly")


# TEST 3: Check empty code

chunks = chunk_code(
    code="",
    file_path="empty.py",
    language="python"
)

assert len(chunks) == 0

print("TEST 3 PASSED: Empty code returns no chunks")


# TEST 4: Check invalid chunk settings

try:
    chunk_code(
        code=sample_code,
        file_path="sample.py",
        language="python",
        chunk_size=4,
        overlap=4
    )
    raise AssertionError("Invalid overlap was accepted")

except ValueError:
    print("TEST 4 PASSED: Invalid overlap is rejected")


print("\nSUCCESS: All chunker tests passed!")
