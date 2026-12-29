# API contracts

The authoritative interactive contract is FastAPI OpenAPI at `http://localhost:8000/docs` (`/openapi.json`). No authentication layer exists in this checkout; use only a trusted local single-user instance.

| Method | Path | Contract |
| --- | --- | --- |
| GET | `/api/health` | `status`, `project`; liveness only, not AI readiness |
| POST | `/api/repositories/upload` | Multipart field `file`, ZIP; returns repository ID, counts, parse-error details after indexing succeeds |
| POST | `/api/repositories/import` | JSON `{name, files:[{path,content}]}`; same authoritative Python ingestion and lifecycle as ZIP |
| GET | `/api/repositories` | `{repositories:[...]}` from SQLite; backfills legacy source directories as `needs_reindex` |
| GET | `/api/repositories/{repo_id}/files` | Source files, contents, line counts and symbols; symbol names, qualified names, arguments and async flags |
| GET | `/api/repositories/{repo_id}/graph` | `{repo_id,nodes,edges}`; an edge goes from importer to imported file |
| POST | `/api/repositories/{repo_id}/impact` | JSON `{changed_file}` using a returned source path; direct/transitive dependents and depth groups; unknown file is 404 |
| GET | `/api/repositories/{repo_id}/index-status` | Repository metadata plus `indexed`, `chunk_count`; stale generations include `stale` and `message` |
| POST | `/api/repositories/{repo_id}/reindex` | Rebuild complete index from persisted source; returns counts and status |
| DELETE | `/api/repositories/{repo_id}` | Delete sources, index and metadata; unknown repository is 404 |
| POST | `/api/repositories/{repo_id}/index` | Compatibility endpoint accepts `{repo_id,chunks}`; IDs must match; requires persisted source and re-indexes that source rather than trusting browser chunks |
| POST | `/api/questions/ask` | JSON `{repo_id,question,top_k:6}` (`top_k` 1–20); returns `{answer,sources}` |

Question sources contain `source_id`, `file_path`, `start_line`, `end_line`, `symbol`, `score`. Only cited retrieved IDs are returned. Responses without valid citation labels, or with fabricated labels, are replaced by an explanatory refusal. Missing/stale indexes return 409. Missing Gemini key/model returns 503. Provider runtime failures return a handled 500 with a generic message. Semantic correctness and live provider behavior remain separate verification gates.

Invalid ZIP, unsafe paths, or no parsable chunks return 400; compressed upload overflow returns 413; schema errors return 422. Parse failures in a mixed repository are returned as details while valid files may still be indexed. SQLite stores the number of parse errors rather than that list.

Folder imports are JSON source ingestion, not access to arbitrary server-local directories. GitHub acquisition happens in the browser and then sends source files to `/import`. Names are sanitized and IDs receive random suffixes. A single enclosing project directory is stripped, but a Python package directory containing `__init__.py` is preserved.

CORS currently allows `http://localhost:5173`. Other frontend origins require deliberate server configuration. CORS is not repository authorization.

## GitHub acquisition update

POST /api/repositories/github accepts repository_url, optional branch and request_id and returns a 202 job. Poll GET /api/jobs/{id}; DELETE requests cooperative cancellation. See GITHUB_INTEGRATION_FIX.md for the current contract and limitations. GitHub acquisition now happens in FastAPI, superseding the earlier browser acquisition description. CORS allows both localhost:5173 and 127.0.0.1:5173.
