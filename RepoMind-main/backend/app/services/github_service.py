"""Restricted GitHub REST acquisition. No arbitrary destinations or credential redirects."""
import io, logging, random, re, threading, time, hashlib
from urllib.parse import urlsplit, unquote, quote, urljoin
import httpx
from ..config import settings

log=logging.getLogger(__name__)
_CACHE={}
_LOCK=threading.RLock()
STATUS={'verified_at':None,'quota':{}}
client_factory=lambda: httpx.Client(timeout=httpx.Timeout(60,connect=10),follow_redirects=False,trust_env=False)

class GitHubError(Exception):
    def __init__(self,code,message,status=502,retryable=False,**extra):
        self.status=status
        self.error={'code':code,'message':message,'retryable':retryable,**extra}
        super().__init__(message)

def parse_repository(raw, branch=None):
    raw=raw.strip()
    if '://' not in raw:
        if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+',raw):
            raise GitHubError('INVALID_GITHUB_URL','Enter a github.com repository URL or owner/repo.',400)
        raw='https://github.com/'+raw
    try:
        url=urlsplit(raw)
        port=url.port
    except ValueError:
        raise GitHubError('INVALID_GITHUB_URL','Invalid GitHub URL.',400) from None
    if url.scheme!='https' or url.hostname!='github.com' or port or url.username or url.password or url.query or url.fragment:
        raise GitHubError('INVALID_GITHUB_URL','Only HTTPS github.com repository URLs are supported.',400)
    parts=unquote(url.path).strip('/').split('/')
    if len(parts)<2 or not all(re.fullmatch(r'[A-Za-z0-9_.-]+',p) and p not in {'.','..'} for p in parts[:2]):
        raise GitHubError('INVALID_GITHUB_URL','Invalid owner or repository name.',400)
    owner,repo=parts[:2]; repo=repo.removesuffix('.git')
    if not repo: raise GitHubError('INVALID_GITHUB_URL','Repository name is missing.',400)
    inferred=None
    if len(parts)>2:
        if parts[2]!='tree' or len(parts)<4: raise GitHubError('INVALID_GITHUB_URL','Use a repository or /tree/branch URL.',400)
        inferred='/'.join(parts[3:])
    selected=(branch or inferred or '').strip() or None
    if selected and (len(selected)>255 or any(c in selected for c in ['..','~','^',':','?','*','[','\\','@{']) or selected.startswith('/') or selected.endswith('/') or any(ord(c)<33 for c in selected)):
        raise GitHubError('INVALID_BRANCH','Invalid branch name.',400)
    return owner,repo,selected

def _headers(url):
    h={'Accept':'application/vnd.github+json','User-Agent':'RepoMind-local','X-GitHub-Api-Version':'2022-11-28'}
    if urlsplit(url).hostname=='api.github.com' and settings.GITHUB_TOKEN:
        h['Authorization']='Bearer '+settings.GITHUB_TOKEN
    return h

def _safe_url(url):
    u=urlsplit(url)
    if u.scheme!='https' or u.hostname not in {'api.github.com','codeload.github.com'} or u.port or u.username or u.password:
        raise GitHubError('UNSAFE_GITHUB_REDIRECT','GitHub returned an unsupported redirect destination.',502)

def _check(response,kind):
    headers=response.headers
    safe={k:headers[k] for k in ['x-ratelimit-limit','x-ratelimit-remaining','x-ratelimit-reset','retry-after','x-github-request-id'] if k in headers}
    with _LOCK:
        STATUS.update(verified_at=time.time(),quota={**STATUS.get('quota',{}),**safe})
    rid=headers.get('x-github-request-id','')
    if re.fullmatch(r'[A-Za-z0-9:-]{1,100}',rid): log.info('GitHub request id=%s status=%s',rid,response.status_code)
    s=response.status_code
    if s<400: return
    if s in {403,429}:
        try:
            until = float(headers.get('x-ratelimit-reset', '0')) if headers.get('x-ratelimit-remaining')=='0' else time.time()+float(headers.get('retry-after','60'))
        except ValueError: until=time.time()+60
        if s==429 or headers.get('x-ratelimit-remaining')=='0' or 'retry-after' in headers:
            with _LOCK: STATUS['retry_until']=until
    rate=s==429 or (s==403 and (headers.get('x-ratelimit-remaining')=='0' or 'retry-after' in headers))
    if rate:
        raise GitHubError('GITHUB_RATE_LIMIT','GitHub request limit reached. Wait for reset, configure an optional backend GITHUB_TOKEN, or upload a ZIP.',429,True,quota=safe)
    if s==403:
        # GitHub may identify secondary limits only in the response message.
        try: message=response.json().get('message','').lower()
        except ValueError: message=''
        if 'rate limit' in message or 'secondary' in message:
            with _LOCK: STATUS['retry_until']=time.time()+60
            raise GitHubError('GITHUB_RATE_LIMIT','GitHub secondary rate limit reached. Wait before retrying or upload a ZIP.',429,True,quota=safe)
        raise GitHubError('GITHUB_FORBIDDEN','GitHub denied access. Check token permissions and organization restrictions; ZIP upload is available.',403,quota=safe)
    if s==401: raise GitHubError('GITHUB_AUTH','GitHub token is invalid or expired. Check the backend GITHUB_TOKEN.',401)
    if s==404:
        raise GitHubError('GITHUB_BRANCH_NOT_FOUND' if kind=='branch' else 'GITHUB_UNAVAILABLE',
            'Branch not found. Select an existing branch.' if kind=='branch' else 'Repository unavailable. Check the URL or access permissions.',404)
    if s==409: raise GitHubError('GITHUB_EMPTY','Repository is empty or has no downloadable commits.',400)
    raise GitHubError('GITHUB_UPSTREAM','GitHub temporarily failed. Retry manually or upload a ZIP.',502,s>=500)

def request(client,url,kind='repository'):
    _safe_url(url)
    if STATUS.get('retry_until',0)>time.time():
        raise GitHubError('GITHUB_RATE_LIMIT','GitHub cooldown active. Wait for reset or upload a ZIP.',429,True,quota=STATUS.get('quota',{}))
    for attempt in range(3):
        try:
            r=client.get(url,headers=_headers(url))
            if r.status_code in {500,502,503,504} and attempt<2:
                time.sleep((2**attempt)*0.25+random.uniform(0,.1)); continue
            _check(r,kind); return r
        except httpx.TimeoutException:
            if attempt<2:
                time.sleep((2**attempt)*.25+random.uniform(0,.1)); continue
            raise GitHubError('GITHUB_TIMEOUT','GitHub connection timed out. Retry or upload a ZIP.',504,True) from None
        except httpx.RequestError:
            if attempt<2:
                time.sleep((2**attempt)*.25+random.uniform(0,.1)); continue
            raise GitHubError('GITHUB_NETWORK','Backend could not connect to GitHub. Check DNS, internet and HTTPS access.',502,True) from None

def metadata(client,owner,repo):
    key=(owner.lower(),repo.lower(),hashlib.sha256(settings.GITHUB_TOKEN.encode()).hexdigest())
    with _LOCK:
        item=_CACHE.get(key)
        if item and time.monotonic()-item[0]<60: return dict(item[1])
    r=request(client,f'https://api.github.com/repos/{owner}/{repo}')
    data=r.json()
    if not data.get('default_branch'): raise GitHubError('GITHUB_EMPTY','Repository has no default branch.',400)
    result={k:data.get(k) for k in ['full_name','default_branch','private','description']}
    with _LOCK:
        if len(_CACHE)>=128: _CACHE.pop(next(iter(_CACHE)))
        _CACHE[key]=(time.monotonic(),result)
    return result

def acquire(raw,branch,progress):
    from ..api.repository_routes import MAX_ARCHIVE_BYTES
    owner,repo,selected=parse_repository(raw,branch)
    with client_factory() as client:
        progress('Fetching repository information')
        info=metadata(client,owner,repo)
        selected=selected or info['default_branch']
        progress('Validating branch',preview={**info,'branch':selected})
        b=request(client,f'https://api.github.com/repos/{owner}/{repo}/branches/{quote(selected,safe="")}', 'branch').json()
        sha=b.get('commit',{}).get('sha')
        if not sha or not re.fullmatch(r'[a-fA-F0-9]{40,64}',sha): raise GitHubError('GITHUB_EMPTY','Branch has no valid commit.',400)
        url=f'https://api.github.com/repos/{owner}/{repo}/zipball/{sha}'
        progress('Downloading repository')
        download_started=time.monotonic()
        for _ in range(4):
            _safe_url(url)
            try:
                with client.stream('GET',url,headers=_headers(url)) as response:
                    if response.status_code in {301,302,303,307,308}:
                        url=urljoin(url,response.headers.get('location',''))
                        _safe_url(url); continue
                    if response.status_code>=400:
                        bounded=httpx.Response(response.status_code,headers=response.headers,content=next(response.iter_bytes(16384),b''))
                        _check(bounded,'archive')
                    _check(response,'archive')
                    output=io.BytesIO()
                    for block in response.iter_bytes(65536):
                        if time.monotonic()-download_started>120: raise GitHubError('GITHUB_TIMEOUT','GitHub archive download exceeded its time budget.',504,True)
                        progress('Downloading repository')
                        if output.tell()+len(block)>MAX_ARCHIVE_BYTES: raise GitHubError('ARCHIVE_TOO_LARGE','Repository archive exceeds 50 MiB. Upload a smaller Python ZIP.',413)
                        output.write(block)
                    return repo+'.zip',output.getvalue(),{**info,'branch':selected,'commit':sha}
            except httpx.TimeoutException: raise GitHubError('GITHUB_TIMEOUT','GitHub archive download timed out. Retry manually.',504,True) from None
            except httpx.RequestError: raise GitHubError('GITHUB_NETWORK','GitHub archive download failed. Check network connectivity.',502,True) from None
        raise GitHubError('UNSAFE_GITHUB_REDIRECT','Too many GitHub archive redirects.',502)
