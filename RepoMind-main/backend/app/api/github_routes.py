"""SQLite job state and a bounded local worker; no Redis required."""
import json, threading, time, logging
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from ..models.database import _connect
from ..services.github_service import GitHubError, parse_repository, acquire
from .repository_routes import _process_upload, remove_repository

router=APIRouter(prefix='/api',tags=['GitHub jobs'])
_POOL=ThreadPoolExecutor(max_workers=2,thread_name_prefix='github-import')
_SLOTS=threading.BoundedSemaphore(8)
_LOCK=threading.RLock()
log=logging.getLogger(__name__)

def init_jobs(recover=False):
    with _connect() as db:
        db.execute('CREATE TABLE IF NOT EXISTS import_jobs (id TEXT PRIMARY KEY, dedupe TEXT NOT NULL, request_id TEXT UNIQUE, status TEXT NOT NULL, stage TEXT NOT NULL, data TEXT NOT NULL, updated REAL NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0)')
        if recover:
            db.execute("UPDATE import_jobs SET status='failed',stage='Interrupted by backend restart',data=?,updated=? WHERE status IN ('queued','running')",(json.dumps({'error':{'code':'JOB_INTERRUPTED','message':'Backend restarted. Retry the import.','retryable':True}}),time.time()))

def get_job(identifier):
    init_jobs()
    with _connect() as db: row=db.execute('SELECT * FROM import_jobs WHERE id=?',(identifier,)).fetchone()
    if row is None: raise HTTPException(404,'Import job not found')
    data=json.loads(row['data'])
    return {'job_id':row['id'],'status':row['status'],'stage':row['stage'],'updated_at':row['updated'],**data,'cancel_requested':bool(row['cancelled'])}

def update(identifier,status,stage,**data):
    with _connect() as db:
        row=db.execute('SELECT data,cancelled FROM import_jobs WHERE id=?',(identifier,)).fetchone()
        if row['cancelled'] and status not in {'cancelled','failed'}: raise GitHubError('JOB_CANCELLED','Import cancelled.',409)
        combined=json.loads(row['data']); combined.update(data)
        db.execute('UPDATE import_jobs SET status=?,stage=?,data=?,updated=? WHERE id=?',(status,stage,json.dumps(combined),time.time(),identifier))

def work(identifier,url,branch):
    result=None
    try:
        def progress(stage,**extra): update(identifier,'running',stage,**extra)
        name,content,info=acquire(url,branch,progress)
        result=_process_upload(name,content,progress)
        progress('Building dependency graph')
        from .graph_routes import repository_graph
        repository_graph(result['repo_id'])
        update(identifier,'completed','Completed',result=result,preview=info)
    except GitHubError as exc:
        if result: remove_repository(result['repo_id'])
        update(identifier,'cancelled' if exc.error['code']=='JOB_CANCELLED' else 'failed','Cancelled' if exc.error['code']=='JOB_CANCELLED' else 'Failed',error=exc.error)
    except HTTPException as exc:
        if result: remove_repository(result['repo_id'])
        if get_job(identifier)['cancel_requested']:
            update(identifier,'cancelled','Cancelled',error={'code':'JOB_CANCELLED','message':'Import cancelled.','retryable':True})
        else:
            update(identifier,'failed','Failed',error={'code':'INGESTION_FAILED','message':str(exc.detail),'retryable':False})
    except Exception:
        if result: remove_repository(result['repo_id'])
        log.error('Import job %s failed during processing',identifier)
        update(identifier,'failed','Failed',error={'code':'PROCESSING_FAILED','message':'Repository processing failed. Check backend dependencies/storage and retry.','retryable':True})
    finally: _SLOTS.release()

class GitHubImport(BaseModel):
    repository_url: str = Field(min_length=1,max_length=2048)
    branch: str | None = Field(default=None,max_length=255)
    request_id: str | None = Field(default=None,max_length=100)

@router.post('/repositories/github',status_code=202)
def start_import(payload: GitHubImport):
    owner,repo,branch=parse_repository(payload.repository_url,payload.branch)
    dedupe=json.dumps([owner.lower(),repo.lower(),branch])
    init_jobs()
    with _LOCK:
        with _connect() as db:
            existing=db.execute("SELECT id FROM import_jobs WHERE (dedupe=? AND status IN ('queued','running')) OR (request_id IS NOT NULL AND request_id=?) ORDER BY updated DESC LIMIT 1",(dedupe,payload.request_id)).fetchone()
            if existing: return get_job(existing['id'])
            if not _SLOTS.acquire(blocking=False): raise HTTPException(429,'Local import queue full. Wait for an active job to finish.')
            identifier=uuid4().hex
            db.execute('INSERT INTO import_jobs VALUES (?,?,?,?,?,?,?,0)',(identifier,dedupe,payload.request_id,'queued','Connecting to GitHub','{}',time.time()))
        try: _POOL.submit(work,identifier,payload.repository_url,branch)
        except Exception:
            _SLOTS.release(); raise
    return get_job(identifier)

@router.get('/jobs/{identifier}')
def job_status(identifier:str): return get_job(identifier)

@router.delete('/jobs/{identifier}')
def cancel_job(identifier:str):
    job=get_job(identifier)
    if job['status'] in {'queued','running'}:
        with _connect() as db: db.execute('UPDATE import_jobs SET cancelled=1 WHERE id=?',(identifier,))
    return get_job(identifier)
