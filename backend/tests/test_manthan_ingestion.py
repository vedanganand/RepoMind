
from backend.app.repository_processing.ingestion import ingest_repository


print("\n========== REPOMIND PIPELINE TEST ==========\n")

# Test our sample repository
result = ingest_repository(
    "sample_repositories/python_demo"
)

# Check repository information
assert result["repository_name"] == "python_demo"

# Check discovered files
assert result["total_files"] == 2

# Check extracted programming structures
assert result["total_symbols"] == 8

# Check generated chunks
assert result["total_chunks"] == 2

# Check parsing errors
assert len(result["parse_errors"]) == 0

print("TEST 1 PASSED: Repository identified")
print("TEST 2 PASSED: Two source files discovered")
print("TEST 3 PASSED: Eight symbols extracted")
print("TEST 4 PASSED: Two code chunks generated")
print("TEST 5 PASSED: No parsing errors")

# Check that both sample files were processed
file_names = {
    item["file_path"] for item in result["files"]
}

assert "main.py" in file_names
assert "greetings.py" in file_names

print("TEST 6 PASSED: Both Python files processed")

print("\nSUCCESS: COMPLETE PIPELINE WORKING!")
