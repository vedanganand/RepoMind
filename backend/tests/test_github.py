import io, time, zipfile, threading
import httpx
import pytest
from backend.tests.test_release_integration import client, archive
from backend.app.services import github_service as gh
from backend.app.api import github_routes as jobs

@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    gh._CACHE.clear(); gh.STATUS.clear(); gh.STATUS.update(verified_at=None,quota={})
    monkeypatch.setattr(gh.time,'sleep',lambda value:None)
    monkeypatch.setattr(gh.settings,'GITHUB_TOKEN','')

@pytest.mark.parametrize('url,expected',[
 ('o/r',('o','r',None)),(' https://github.com/o/r/ ',('o','r',None)),
 ('https://github.com/o/r.git',('o','r',None)),('https://github.com/o/r/tree/develop',('o','r','develop')),
 ('https://github.com/o/r/tree/feature/topic',('o','r','feature/topic')),
 ('https://github.com/o/r/tree/feature%2Ftopic',('o','r','feature/topic'))])
def test_inputs(url,expected): assert gh.parse_repository(url)==expected

@pytest.mark.parametrize('url',['https://evil.test/o/r','http://github.com/o/r','https://github.com@evil.test/o/r','file:///tmp/a','https://github.com/o/r/issues','https://github.com:bad/o/r','../r','o/..'])
def test_invalid(url):
    with pytest.raises(gh.GitHubError): gh.parse_repository(url)

def install(monkeypatch,handler):
    monkeypatch.setattr(gh,'client_factory',lambda:httpx.Client(transport=httpx.MockTransport(handler),follow_redirects=False))

def wait(client,identifier):
    for _ in range(250):
        job=client.get('/api/jobs/'+identifier).json()
        if job['status'] not in {'queued','running'}: return job
        threading.Event().wait(.02)
    pytest.fail('Job did not finish')

def handler_ok(request):
    path=request.url.path
    if path.endswith('/branches/develop') or '/branches/feature/' in path:
        return httpx.Response(200,json={'commit':{'sha':'a'*40}})
    if '/zipball/' in path: return httpx.Response(302,headers={'location':'https://codeload.github.com/o/r/zip/'+('a'*40)})
    if request.url.host=='codeload.github.com': return httpx.Response(200,content=archive({'bundle/main.py':'def hello():\n    return 42\n'}))
    return httpx.Response(200,json={'full_name':'o/r','default_branch':'develop','private':False})

def test_complete_backend_archive_pipeline(client,monkeypatch):
    requests=[]
    def handler(request):
        requests.append(request)
        return handler_ok(request)
    install(monkeypatch,handler)
    monkeypatch.setattr(gh.settings,'GITHUB_TOKEN','test-token-only')
    start=client.post('/api/repositories/github',json={'repository_url':'o/r','request_id':'test-complete'})
    assert start.status_code==202
    result=wait(client,start.json()['job_id'])
    assert result['status']=='completed',result
    assert result['preview']['branch']=='develop'
    repo=result['result']['repo_id']
    assert client.get(f'/api/repositories/{repo}/files').status_code==200
    assert client.get(f'/api/repositories/{repo}/graph').status_code==200
    assert client.post(f'/api/repositories/{repo}/impact',json={'changed_file':'main.py'}).status_code==200
    assert client.post(f'/api/repositories/{repo}/reindex').status_code==200
    assert client.delete(f'/api/repositories/{repo}').status_code==200
    assert all(r.headers.get('authorization')=='Bearer test-token-only' for r in requests if r.url.host=='api.github.com')
    assert all('authorization' not in r.headers for r in requests if r.url.host=='codeload.github.com')
    assert len(requests)==4
    repeat=client.post('/api/repositories/github',json={'repository_url':'o/r','request_id':'test-complete'})
    assert repeat.json()['job_id']==start.json()['job_id']
    assert len(requests)==4

@pytest.mark.parametrize('status,headers,code',[
 (401,{},'GITHUB_AUTH'),(403,{},'GITHUB_FORBIDDEN'),
 (403,{'x-ratelimit-remaining':'0','x-ratelimit-reset':'9999999999'},'GITHUB_RATE_LIMIT'),
 (403,{'retry-after':'60'},'GITHUB_RATE_LIMIT'),(404,{},'GITHUB_UNAVAILABLE'),
 (429,{'retry-after':'60'},'GITHUB_RATE_LIMIT'),(500,{},'GITHUB_UPSTREAM'),(503,{},'GITHUB_UPSTREAM')])
def test_upstream_errors(client,monkeypatch,status,headers,code):
    calls=[]
    def handler(request):
        calls.append(1)
        return httpx.Response(status,headers=headers,json={'message':'private diagnostic not echoed'})
    install(monkeypatch,handler)
    result=wait(client,client.post('/api/repositories/github',json={'repository_url':'o/r'}).json()['job_id'])
    assert result['status']=='failed'
    assert result['error']['code']==code
    assert len(calls)==(3 if status in {500,503} else 1)
    assert 'private diagnostic' not in str(result)

@pytest.mark.parametrize('error,code',[(httpx.ConnectError,'GITHUB_NETWORK'),(httpx.ReadTimeout,'GITHUB_TIMEOUT')])
def test_connection_failures(client,monkeypatch,error,code):
    def handler(request): raise error('safe test failure',request=request)
    install(monkeypatch,handler)
    result=wait(client,client.post('/api/repositories/github',json={'repository_url':'o/r'}).json()['job_id'])
    assert result['error']['code']==code

def test_missing_branch(client,monkeypatch):
    def handler(request):
        if '/branches/' in request.url.path: return httpx.Response(404)
        return handler_ok(request)
    install(monkeypatch,handler)
    result=wait(client,client.post('/api/repositories/github',json={'repository_url':'o/r','branch':'missing'}).json()['job_id'])
    assert result['error']['code']=='GITHUB_BRANCH_NOT_FOUND'

@pytest.mark.parametrize('payload,code',[(b'notzip','INGESTION_FAILED'),(archive({'only.txt':'unsupported'}),'INGESTION_FAILED')])
def test_bad_archives(client,monkeypatch,payload,code):
    def handler(request):
        if request.url.host=='codeload.github.com': return httpx.Response(200,content=payload)
        return handler_ok(request)
    install(monkeypatch,handler)
    result=wait(client,client.post('/api/repositories/github',json={'repository_url':'o/r'}).json()['job_id'])
    assert result['error']['code']==code
    assert client.get('/api/repositories').json()['repositories']==[]

def test_unsafe_redirect(client,monkeypatch):
    def handler(request):
        if '/zipball/' in request.url.path: return httpx.Response(302,headers={'location':'http://127.0.0.1/private'})
        return handler_ok(request)
    install(monkeypatch,handler)
    result=wait(client,client.post('/api/repositories/github',json={'repository_url':'o/r'}).json()['job_id'])
    assert result['error']['code']=='UNSAFE_GITHUB_REDIRECT'

def test_cancel_and_duplicate(client,monkeypatch):
    entered=threading.Event(); release=threading.Event()
    def handler(request):
        entered.set(); release.wait(5)
        return handler_ok(request)
    install(monkeypatch,handler)
    first=client.post('/api/repositories/github',json={'repository_url':'o/r'}).json()['job_id']
    assert entered.wait(2)
    second=client.post('/api/repositories/github',json={'repository_url':'o/r'}).json()['job_id']
    assert first==second
    client.delete('/api/jobs/'+first)
    release.set()
    assert wait(client,first)['status']=='cancelled'
    assert client.get('/api/repositories').json()['repositories']==[]

def test_restart_marks_interrupted_jobs(client):
    jobs.init_jobs()
    with jobs._connect() as db:
        db.execute('INSERT INTO import_jobs VALUES (?,?,?,?,?,?,?,0)',('interrupted','test',None,'running','Downloading','{}',time.time()))
    jobs.init_jobs(True)
    assert client.get('/api/jobs/interrupted').json()['error']['code']=='JOB_INTERRUPTED'

def test_health_does_not_call_github(client,monkeypatch):
    install(monkeypatch,lambda request:pytest.fail('Health used quota'))
    assert client.get('/api/health/github').status_code==200
    assert client.get('/api/health/ai').status_code==200
    assert client.get('/api/health/storage').status_code==200


def test_parser_accepts_bare_exception_handlers():
    from backend.app.repository_processing.parsers.python_parser import PythonParser
    assert PythonParser().parse('def run():\n    try:\n        pass\n    except:\n        pass\n','main.py')


def test_slash_branch_and_metadata_cache(client,monkeypatch):
    requests=[]
    def handler(request):
        requests.append(request)
        return handler_ok(request)
    install(monkeypatch,handler)
    for branch in ['feature/topic','develop']:
        result=wait(client,client.post('/api/repositories/github',json={'repository_url':'o/r','branch':branch}).json()['job_id'])
        assert result['status']=='completed',result
        assert result['preview']['branch']==branch
        client.delete('/api/repositories/'+result['result']['repo_id'])
    assert sum(r.url.path=='/repos/o/r' for r in requests)==1
    assert any(b'feature%2Ftopic' in r.url.raw_path for r in requests)


def test_index_failure_cleans_up(client,monkeypatch):
    from backend.app.api import repository_routes
    install(monkeypatch,handler_ok)
    def fail(*args): raise RuntimeError('test embedding failure')
    monkeypatch.setattr(repository_routes,'index_code_chunks',fail)
    result=wait(client,client.post('/api/repositories/github',json={'repository_url':'o/r'}).json()['job_id'])
    assert result['status']=='failed'
    assert client.get('/api/repositories').json()['repositories']==[]


def test_cooldown_prevents_repeat_requests(monkeypatch):
    calls=[]
    def handler(request):
        calls.append(1)
        return httpx.Response(429,headers={'retry-after':'60'})
    install(monkeypatch,handler)
    with gh.client_factory() as instance:
        for _ in range(2):
            with pytest.raises(gh.GitHubError): gh.request(instance,'https://api.github.com/repos/o/r')
    assert len(calls)==1


def test_zip_symlinks_are_rejected(client):
    output=io.BytesIO()
    with zipfile.ZipFile(output,'w') as zipped:
        entry=zipfile.ZipInfo('evil.py'); entry.create_system=3; entry.external_attr=0o120777 << 16
        zipped.writestr(entry,'/etc/passwd')
    assert client.post('/api/repositories/upload',files={'file':('symlink.zip',output.getvalue())}).status_code==400


def test_archive_headers_preserve_last_known_api_quota():
    gh._check(httpx.Response(200,headers={'x-ratelimit-remaining':'42'}),'repository')
    gh._check(httpx.Response(200,headers={'x-github-request-id':'download'}),'archive')
    assert gh.STATUS['quota']['x-ratelimit-remaining']=='42'


def test_liveness_is_independent_of_optional_diagnostics(client,monkeypatch):
    from backend.app import main
    def unavailable(): raise RuntimeError('Optional services unavailable')
    monkeypatch.setattr(main,'service_readiness',unavailable)
    response=client.get('/api/health')
    assert response.status_code==200
    assert response.json()['status']=='healthy'
    assert response.json()['project']=='RepoMind'
