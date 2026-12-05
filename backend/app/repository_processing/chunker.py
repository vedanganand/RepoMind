
def chunk_code(
    code,
    file_path,
    language,
    chunk_size=80,
    overlap=10
):
    """
    Divide source code into smaller chunks.

    Each chunk stores its file path, language,
    code content and original line numbers.
    """

    if chunk_size <= 0:
        raise ValueError("chunk_size must be greater than zero")

    if overlap < 0 or overlap >= chunk_size:
        raise ValueError(
            "overlap must be non-negative and smaller than chunk_size"
        )

    lines = code.splitlines()

    chunks = []
    start = 0

    while start < len(lines):

        end = min(start + chunk_size, len(lines))

        chunk_text = "\n".join(lines[start:end])

        chunk = {
            "file_path": file_path,
            "language": language,
            "symbol": f"chunk_{len(chunks) + 1}",
            "symbol_type": "code_chunk",
            "code": chunk_text,
            "start_line": start + 1,
            "end_line": end,
        }

        chunks.append(chunk)

        if end == len(lines):
            break

        start = end - overlap

    return chunks
