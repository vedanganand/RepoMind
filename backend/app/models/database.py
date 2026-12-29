"""SQLite persistence for repository lifecycle metadata."""
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from ..config import PROJECT_ROOT

DB_PATH = PROJECT_ROOT / "storage" / "repomind.db"

@contextmanager
def _connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_PATH, timeout=30)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA journal_mode=WAL")
    try:
        with db:
            yield db
    finally:
        db.close()

def init_db():
    with _connect() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS repositories (
            repo_id TEXT PRIMARY KEY, repository_name TEXT NOT NULL,
            original_filename TEXT, repository_path TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'processing', total_files INTEGER NOT NULL DEFAULT 0,
            total_symbols INTEGER NOT NULL DEFAULT 0, total_chunks INTEGER NOT NULL DEFAULT 0,
            indexed_chunks INTEGER NOT NULL DEFAULT 0, parse_errors INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL, source_digest TEXT)""")
        columns = {row['name'] for row in db.execute('PRAGMA table_info(repositories)')}
        if 'source_digest' not in columns:
            db.execute('ALTER TABLE repositories ADD COLUMN source_digest TEXT')

def save_repository(repo: dict):
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as db:
        db.execute("""INSERT INTO repositories (repo_id, repository_name, original_filename,
        repository_path, status, total_files, total_symbols, total_chunks, indexed_chunks,
        parse_errors, created_at, updated_at, source_digest) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(repo_id) DO UPDATE SET repository_name=excluded.repository_name,
        original_filename=COALESCE(excluded.original_filename, repositories.original_filename),
        repository_path=excluded.repository_path, status=excluded.status,
        total_files=excluded.total_files, total_symbols=excluded.total_symbols,
        total_chunks=excluded.total_chunks, indexed_chunks=excluded.indexed_chunks,
        parse_errors=excluded.parse_errors, updated_at=excluded.updated_at,
        source_digest=COALESCE(excluded.source_digest, repositories.source_digest)""", (
            repo['repo_id'], repo.get('repository_name', repo['repo_id']), repo.get('original_filename'),
            repo['repository_path'], repo.get('status', 'ready'), repo.get('total_files', 0),
            repo.get('total_symbols', 0), repo.get('total_chunks', 0), repo.get('indexed_chunks', 0),
            repo.get('parse_errors', 0), repo.get('created_at', now), now, repo.get('source_digest')))

def get_repository(repo_id: str):
    with _connect() as db:
        row = db.execute('SELECT * FROM repositories WHERE repo_id=?', (repo_id,)).fetchone()
        return dict(row) if row else None

def list_repositories():
    with _connect() as db:
        return [dict(row) for row in db.execute('SELECT * FROM repositories ORDER BY created_at DESC')]

def delete_repository(repo_id: str):
    with _connect() as db:
        db.execute('DELETE FROM repositories WHERE repo_id=?', (repo_id,))
