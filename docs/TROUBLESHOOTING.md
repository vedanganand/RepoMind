# Troubleshooting

- npm ci prints usage: run it in the frontend directory containing package-lock.json.
- npm EPERM/unlink on Windows: stop the instance with STOP_REPOMIND.bat and let ongoing tests/builds finish before npm ci. Do not terminate unrelated Node processes. Retry npm ci after the file lock is released.
- Missing Gemini key: save GEMINI_API_KEY in the inner project root .env. A credential sent in chat is not automatically installed. Check the boolean status using CHECK_HEALTH.bat; never print .env. Restart after edits.
- Model unavailable: run scripts/configure_gemini.py explicitly. It fails closed if no account-visible allowlisted free-tier generation model exists. No alternate paid API is used.
- 429/quota: wait for quota reset; local browse/search/graphs continue. Do not repeatedly click retries or activate billing.
- Startup port occupied: the launcher refuses to take over. Close the owning application yourself or use its normal shutdown. STOP_REPOMIND affects only a launcher-owned instance.
- Embedding first use is slow: allow the CPU model to initialize. The launcher reuses storage/model_cache. Offline operation needs the complete cached model; set HF_HUB_OFFLINE=1 only after it is downloaded.
- Stale vector model/source: use the dashboard Sync action to rebuild the authoritative index. Do not manually edit vector manifests.
- A large trace or provider failure: inspect the first error and HTTP status, without posting secrets. Successful model connectivity and actual RAG answers must be verified separately from backend liveness.
