"""Opt-in real-model release check. Requires an API running at localhost:8000.

Run from project root: python -m backend.tests.live_release_check
No embeddings, vector operations, database operations or HTTP calls are mocked.
"""
import io
import json
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx

from backend.app.ai_engine.vector_store import search_chunks
from backend.app.config import PROJECT_ROOT
from backend.app.models import database


def main():
    sample = PROJECT_ROOT / 'sample_repositories' / 'python_demo'
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as archive:
        for path in sample.glob('*.py'):
            archive.writestr(path.name, path.read_bytes())
    results = {'mode': 'real HTTP, SQLite, Sentence Transformers and FAISS; no Gemini generation'}
    with httpx.Client(base_url='http://127.0.0.1:8000', timeout=120) as client:
        before = time.perf_counter()
        response = client.post('/api/repositories/upload', files={'file': ('runtime-sample.zip', buffer.getvalue())})
        response.raise_for_status()
        uploaded = response.json()
        results['sample_upload_seconds'] = round(time.perf_counter() - before, 4)
        repo_id = uploaded['repo_id']
        prefix = '/api/repositories/' + repo_id
        try:
            assert uploaded['total_files'] == 2
            results['sample_indexed_chunks'] = uploaded['indexed_chunks']
            before = time.perf_counter()
            hits = search_chunks(repo_id, 'say hello to someone by name', top_k=3)
            results['first_local_search_seconds_including_model_load'] = round(time.perf_counter()-before, 4)
            assert hits and hits[0]['file_path'] == 'greetings.py', hits
            assert hits[0]['symbol'] == 'say_hello', hits
            results['top_hit'] = {key:hits[0][key] for key in ['file_path','symbol','start_line','end_line','score']}
            times = []
            for _ in range(3):
                before = time.perf_counter()
                assert search_chunks(repo_id, 'say hello to someone by name', top_k=3)
                times.append(round(time.perf_counter()-before, 4))
            results['warm_search_seconds'] = times
            assert client.post(prefix + '/reindex').json()['indexed_chunks'] == uploaded['indexed_chunks']
        finally:
            assert client.delete(prefix).status_code == 200
        assert database.get_repository(repo_id) is None
        with database._connect() as db:
            assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
        results['sqlite_integrity'] = 'ok'
        # Verify indexing work does not block the API event loop.
        code = '\n'.join(f'def function_{i}(value):\n    return value + {i}\n' for i in range(50))
        with ThreadPoolExecutor(max_workers=1) as pool:
            before = time.perf_counter()
            future = pool.submit(client.post, '/api/repositories/import', json={
                'name':'runtime-performance', 'files':[{'path':'functions.py','content':code}]})
            latency = []
            while not future.done():
                started = time.perf_counter()
                assert client.get('/api/health').status_code == 200
                latency.append(round(time.perf_counter()-started, 4))
                time.sleep(0.05)
            response = future.result()
            response.raise_for_status()
            large = response.json()
            try:
                assert large['indexed_chunks'] == 50
                results['fifty_chunk_upload_seconds'] = round(time.perf_counter()-before,4)
                results['concurrent_health_requests'] = len(latency)
                results['concurrent_health_max_seconds'] = max(latency, default=None)
            finally:
                assert client.delete('/api/repositories/' + large['repo_id']).status_code == 200
    results['status'] = 'passed'
    output = PROJECT_ROOT / 'docs' / 'RELEASE_RUNTIME_RESULTS.json'
    output.write_text(json.dumps(results, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(results, indent=2))


if __name__ == '__main__':
    main()
