"""HTTP lifecycle checks: real SQLite/FAISS, deterministic test embeddings only."""
import io
import zipfile
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.api import repository_routes
from backend.app.ai_engine import vector_store, rag_pipeline
from backend.app.models import database
from backend.app.code_intelligence.dependency_extractor import extract_project_dependencies


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(database, 'DB_PATH', tmp_path / 'test.db')
    monkeypatch.setattr(repository_routes, 'REPOSITORY_ROOT', tmp_path / 'sources')
    monkeypatch.setattr(vector_store.settings, 'VECTOR_INDEX_PATH', str(tmp_path / 'vectors'))
    monkeypatch.setattr(vector_store, 'embed_chunks', lambda chunks: np.tile(
        np.array([[1., 0., 0.]], dtype=np.float32), (len(chunks), 1)))
    monkeypatch.setattr(vector_store, 'embed_texts', lambda texts: np.tile(
        np.array([[1., 0., 0.]], dtype=np.float32), (len(texts), 1)))
    database.init_db()
    with TestClient(app) as instance:
        yield instance


def archive(files):
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w') as zipped:
        for name, content in files.items():
            zipped.writestr(name, content)
    return output.getvalue()


def test_sample_repository_lifecycle(client, monkeypatch):
    sample = Path(__file__).resolve().parents[2] / 'sample_repositories' / 'python_demo'
    data = archive({p.name: p.read_text() for p in sample.glob('*.py')})
    response = client.post('/api/repositories/upload', files={'file': ('sample.zip', data)})
    assert response.status_code == 200, response.text
    uploaded = response.json()
    repo_id = uploaded['repo_id']
    prefix = f'/api/repositories/{repo_id}'
    assert len(client.get(prefix + '/files').json()['files']) == 2
    graph = client.get(prefix + '/graph').json()
    assert {n['id'] for n in graph['nodes']} == {'main.py', 'greetings.py'}
    impact = client.post(prefix + '/impact', json={'changed_file': 'greetings.py'})
    assert impact.status_code == 200
    assert impact.json()['direct_dependents'] == []
    first = client.get(prefix + '/index-status').json()
    assert first['parse_errors'] == 0
    assert first['chunk_count'] == uploaded['indexed_chunks'] > 0
    assert client.post(prefix + '/reindex').status_code == 200
    assert client.get(prefix + '/index-status').json()['chunk_count'] == first['chunk_count']
    monkeypatch.setattr(rag_pipeline, 'generate_answer', lambda *args: 'Evidence [S1].')
    answer = client.post('/api/questions/ask', json={'repo_id': repo_id, 'question': 'How are greetings created?'})
    assert answer.status_code == 200
    assert '[S1]' in answer.json()['answer'] and '[S999]' not in answer.json()['answer']
    assert all(s['file_path'] in {'main.py', 'greetings.py'} for s in answer.json()['sources'])
    monkeypatch.setattr(rag_pipeline, 'generate_answer', lambda *args: 'Invented claim [S999].')
    rejected = client.post('/api/questions/ask', json={'repo_id':repo_id, 'question':'Explain?'})
    assert rejected.json()['sources'] == []
    assert 'Invented claim' not in rejected.json()['answer']
    assert client.delete(prefix).status_code == 200
    assert client.get(prefix + '/files').status_code == 404
    assert client.get(prefix + '/index-status').status_code == 404
    assert database.get_repository(repo_id) is None
    assert not (Path(vector_store.settings.VECTOR_INDEX_PATH) / repo_id).exists()


@pytest.mark.parametrize('filename,data', [
    ('invalid.zip', b'not a zip'),
    ('unsafe.zip', archive({'../escape.py': 'x=1'})),
    ('empty.zip', archive({'readme.txt': 'empty'})),
])
def test_invalid_upload_cleans_up(client, filename, data):
    assert client.post('/api/repositories/upload', files={'file': (filename, data)}).status_code == 400
    assert database.list_repositories() == []
    assert not list(repository_routes.REPOSITORY_ROOT.glob('*'))


@pytest.mark.parametrize('limit,value,files,expected', [
    ('MAX_ARCHIVE_BYTES', 10, {'main.py':'x=1'}, 413),
    ('MAX_FILES', 1, {'main.py':'x=1','other.py':'x=2'}, 400),
    ('MAX_EXTRACTED_BYTES', 2, {'main.py':'x=1'}, 400),
])
def test_upload_quotas(client, monkeypatch, limit, value, files, expected):
    monkeypatch.setattr(repository_routes, limit, value)
    response = client.post('/api/repositories/upload', files={'file':('quota.zip',archive(files))})
    assert response.status_code == expected
    assert database.list_repositories() == []


def test_routes_are_unique():
    seen = set()
    def routes(items):
        for route in items:
            if hasattr(route, 'original_router'):
                yield from routes(route.original_router.routes)
            else:
                yield route
    for route in routes(app.routes):
        for method in getattr(route, 'methods', []):
            key = (method, route.path)
            assert key not in seen, key
            seen.add(key)


def test_source_import_uses_backend_lifecycle(client):
    response = client.post('/api/repositories/import', json={
        'name': 'folder-import', 'files': [
            {'path': 'main.py', 'content': 'from helper import run\ndef main():\n    return run()\n'},
            {'path': 'helper.py', 'content': 'def run():\n    return 1\n'},
        ]})
    assert response.status_code == 200, response.text
    prefix = '/api/repositories/' + response.json()['repo_id']
    assert client.post(prefix + '/impact', json={'changed_file': 'helper.py'}).json()['direct_dependents'] == ['main.py']
    assert client.post(prefix + '/impact', json={'changed_file': 'missing.py'}).status_code == 404
    assert client.delete(prefix).status_code == 200


def test_unknown_repository_cannot_create_or_query_orphan_indexes(client):
    assert client.post('/api/repositories/unknown/index', json={'repo_id':'unknown', 'chunks':[]}).status_code == 404
    assert client.post('/api/questions/ask', json={'repo_id':'unknown', 'question':'hello'}).status_code == 404


def test_missing_source_can_still_be_deleted(client):
    import shutil
    response = client.post('/api/repositories/import', json={'name':'missing', 'files':[
        {'path':'main.py','content':'def main():\n    return 1\n'}]})
    repo_id = response.json()['repo_id']
    shutil.rmtree(repository_routes.REPOSITORY_ROOT / repo_id)
    records = client.get('/api/repositories').json()['repositories']
    assert next(r for r in records if r['repo_id']==repo_id)['status'] == 'missing_sources'
    assert client.delete('/api/repositories/' + repo_id).status_code == 200
    assert database.get_repository(repo_id) is None


def test_vector_ids_do_not_alias_or_create_folders_on_reads(tmp_path, monkeypatch):
    monkeypatch.setattr(vector_store.settings, 'VECTOR_INDEX_PATH', str(tmp_path / 'vectors'))
    assert vector_store.get_index_stats('missing') == {'indexed': False, 'chunk_count': 0}
    assert not (tmp_path / 'vectors').exists()
    with pytest.raises(ValueError):
        vector_store.get_index_stats('a/b')


def test_source_change_blocks_stale_answers(client):
    uploaded = client.post('/api/repositories/import', json={'name':'stale', 'files':[
        {'path':'main.py', 'content':'def main():\n    return 1\n'}]}).json()
    repo_id = uploaded['repo_id']
    (repository_routes.REPOSITORY_ROOT / repo_id / 'main.py').write_text('def main():\n    return 2\n')
    prefix = '/api/repositories/' + repo_id
    assert client.get(prefix + '/index-status').json()['stale'] is True
    assert client.post('/api/questions/ask', json={'repo_id':repo_id, 'question':'What changed?'}).status_code == 409
    assert client.post(prefix + '/reindex').status_code == 200
    assert client.get(prefix + '/index-status').json()['indexed'] is True


def test_model_change_marks_index_stale(client, monkeypatch):
    uploaded = client.post('/api/repositories/import', json={'name':'model', 'files':[
        {'path':'main.py', 'content':'def main():\n    return 1\n'}]}).json()
    monkeypatch.setattr(vector_store.settings, 'EMBEDDING_MODEL', 'another-model')
    assert vector_store.get_index_stats(uploaded['repo_id'])['stale'] is True


def test_source_edit_during_reindex_does_not_claim_ready(client, monkeypatch):
    uploaded = client.post('/api/repositories/import', json={'name':'editing', 'files':[
        {'path':'main.py', 'content':'def main():\n    return 1\n'}]}).json()
    repo_id = uploaded['repo_id']
    original = repository_routes.index_code_chunks
    def changing_index(identifier, chunks):
        count = original(identifier, chunks)
        (repository_routes.REPOSITORY_ROOT / identifier / 'main.py').write_text('def main():\n    return 2\n')
        return count
    monkeypatch.setattr(repository_routes, 'index_code_chunks', changing_index)
    prefix = '/api/repositories/' + repo_id
    assert client.post(prefix + '/reindex').status_code == 500
    assert database.get_repository(repo_id)['status'] == 'error'
    assert client.get(prefix + '/index-status').json()['indexed'] is False


def test_failed_vector_commit_keeps_previous_generation(client, monkeypatch):
    uploaded = client.post('/api/repositories/import', json={'name':'atomic', 'files':[
        {'path':'main.py', 'content':'def main():\n    return 1\n'}]}).json()
    repo_id = uploaded['repo_id']
    before = vector_store.get_index_stats(repo_id)
    def fail_replace(*args):
        raise OSError('simulated interrupted commit')
    monkeypatch.setattr(vector_store.os, 'replace', fail_replace)
    with pytest.raises(OSError):
        vector_store.index_chunks(repo_id, [{'file_path':'new.py', 'code':'x=1', 'start_line':1, 'end_line':1}])
    assert vector_store.get_index_stats(repo_id) == before


def test_relative_submodule_import(tmp_path):
    package = tmp_path / 'pkg'
    package.mkdir()
    (package / '__init__.py').write_text('')
    (package / 'worker.py').write_text('from . import helper\n')
    (package / 'helper.py').write_text('VALUE = 1\n')
    dependencies = extract_project_dependencies(tmp_path)
    assert any(d['source'] == 'pkg/worker.py' and d['target'] == 'pkg/helper.py' for d in dependencies)


def test_explorer_symbol_contract():
    from backend.app.repository_processing.parsers.python_parser import PythonParser
    symbols = PythonParser().parse('class Service:\n    async def run(self, value):\n        return value\n', 'service.py')
    method = next(symbol for symbol in symbols if symbol['symbol'] == 'run')
    assert method['name'] == 'run'
    assert method['qualified_name'] == 'Service.run'
    assert method['arguments'] == ['self', 'value']
    assert method['is_async'] is True


def test_single_package_directory_retains_import_namespace(client):
    data = archive({'pkg/__init__.py':'', 'pkg/main.py':'from pkg.helper import run\ndef main():\n    return run()\n',
                    'pkg/helper.py':'def run():\n    return 1\n'})
    response = client.post('/api/repositories/upload', files={'file':('package.zip',data)})
    assert response.status_code == 200, response.text
    prefix = '/api/repositories/' + response.json()['repo_id']
    graph = client.get(prefix + '/graph').json()
    assert any(e['source'] == 'pkg/main.py' and e['target'] == 'pkg/helper.py' for e in graph['edges'])
    assert client.post(prefix + '/impact', json={'changed_file':'pkg/helper.py'}).json()['direct_dependents'] == ['pkg/main.py']
