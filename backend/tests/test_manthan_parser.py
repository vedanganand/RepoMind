
from backend.app.repository_processing.parsers.python_parser import PythonParser


# Create a small sample Python program
sample_code = """
import math

def add(a, b):
    return a + b

class Calculator:
    def multiply(self, a, b):
        return a * b
"""


# Create our parser
parser = PythonParser()

# Ask the parser to analyze the sample code
results = parser.parse(sample_code, "sample.py")

# Display the results
print("\n========== RepoMind Parser Test ==========\n")

for item in results:
    print("Type:", item["symbol_type"])
    print("Name:", item["symbol"])
    print("Start line:", item["start_line"])
    print("End line:", item["end_line"])
    print("Code:")
    print(item["code"])
    print("-----------------------------------------")

# Check whether the expected elements were found
symbols = {
    (item["symbol"], item["symbol_type"])
    for item in results
}

assert ("add", "function") in symbols
assert ("Calculator", "class") in symbols
assert ("multiply", "function") in symbols
assert ("import", "import") in symbols

print("\nSUCCESS: All expected code elements were detected!")
