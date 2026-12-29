# Network troubleshooting

1. Open http://localhost:8000/api/health (liveness) and /docs (actual API contract). Check /api/health/github, /api/health/ai and /api/health/storage separately. These status calls do not spend provider quota.
2. Open http://localhost:5173. Keep VITE_API_URL unset for relative /api requests through the dev/preview proxy to 127.0.0.1:8000. Vite loads frontend/.env.local, not the root backend .env. Do not append /api to a base URL when request paths already contain /api.
3. If startup reports an occupied IPv4 or IPv6 port, stop the owning terminal normally. STOP_REPOMIND.bat only controls instances started by its own supervisor. Never terminate every Node or Python process. An existing Vite process lock is not a reason to bypass that protection.
4. GITHUB_RATE_LIMIT: use the displayed reset time in your local timezone. The backend does not retry denied requests during cooldown. Optional GITHUB_TOKEN belongs only in the root .env; restart after changes. ZIP upload avoids GitHub acquisition. Never send tokens to React or paste them into chat.
5. GITHUB_AUTH: check token validity/expiration. GITHUB_FORBIDDEN: check repository permissions and organization restrictions. GITHUB_UNAVAILABLE: the repository may be missing, private or inaccessible. GITHUB_BRANCH_NOT_FOUND: use an existing branch, including its full slash-containing name.
6. GITHUB_NETWORK/GITHUB_TIMEOUT: check backend outbound HTTPS and DNS. Corporate proxies may require reviewed configuration; SSL verification remains enabled. Browser generic network errors alone cannot prove DNS versus CORS versus refused connection. Check the backend log's safe request ID/status, not credentials.
7. Poll /api/jobs/{id} after submission instead of resubmitting on a slow download. Cancel requests stop at safe boundaries. After a restart an interrupted job reports JOB_INTERRUPTED and needs an explicit retry. Do not automatically repeat every 403/404.
8. Cold embeddings: the backend now shares storage/model_cache/hub with the launcher. Download once, then reuse it; HF_HUB_OFFLINE=1 is suitable only with the complete cache. Uploads, graphs, search and impact need no Gemini request.
9. Missing or stale vector index: use Sync on the repository card. Unsupported Python content or a malformed ZIP is an ingestion error, not a GitHub authentication error.
10. Gemini errors are separate from GitHub. Check /api/health/ai and configure the key/model locally. GitHub credentials and Gemini credentials are unrelated.

See GITHUB_INTEGRATION_FIX.md for measured results, the confirmed live quota failure, test limitations and exact restart instructions.
