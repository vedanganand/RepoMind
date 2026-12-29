import axios from 'axios';

const BASE_URL =
  import.meta.env.VITE_API_URL !== undefined
    ? import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '').replace(/\/$/, '')
    : '';

const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: 120000,
});

apiClient.interceptors.response.use(response => response, error => {
  const server = error?.response?.data?.error;
  if (server) {
    const reset = Number(server.quota?.['x-ratelimit-reset']);
    error.userMessage = server.message + (reset ? ` Try again after ${new Date(reset * 1000).toLocaleString()}.` : '');
  } else if (axios.isCancel(error)) error.userMessage = 'Request cancelled.';
  else if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') error.userMessage = 'Request timed out. Check backend health and retry.';
  else if (!error.response) error.userMessage = navigator.onLine === false ? 'Network disconnected. Reconnect and retry.' : 'Backend unavailable. Start RepoMind and check the API URL/proxy. Browsers cannot distinguish DNS, CORS and connection failures.';
  else if (error.response.status === 404) error.userMessage = 'Backend resource or endpoint unavailable. Check the repository and restart the updated backend.';
  return Promise.reject(error);
});

export function getApiErrorMessage(error, fallback = 'Request failed') {
  if (axios.isCancel(error)) return 'Request cancelled.';
  if (error.userMessage) return error.userMessage;
  if (error?.response?.data?.detail) {
    const detail = error.response.data.detail;
    return typeof detail === 'string' ? detail : JSON.stringify(detail);
  }
  return error?.message || fallback;
}

export async function checkBackendHealth(options = {}) {
  const { data } = await apiClient.get('/api/health', { timeout: 2500, ...options });
  return data;
}

export async function uploadPythonRepository(file, onProgress) {
  const body = new FormData();
  body.append('file', file);
  const { data } = await apiClient.post('/api/repositories/upload', body, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (event) => {
      if (event.total && onProgress) {
        onProgress(Math.round((event.loaded * 100) / event.total));
      }
    },
  });
  return data;
}

export async function listBackendRepositories() {
  const { data } = await apiClient.get('/api/repositories');
  return data.repositories || [];
}

export async function importSourceRepository(name, files) {
  const { data } = await apiClient.post('/api/repositories/import', {
    name, files: files.map((file) => ({path: file.file_path || file.path, content: file.content})),
  });
  return data;
}

export async function getRepositoryFiles(repoId) {
  const { data } = await apiClient.get(
    `/api/repositories/${encodeURIComponent(repoId)}/files`
  );
  return data;
}

export async function getRepositoryGraph(repoId) {
  const { data } = await apiClient.get(
    `/api/repositories/${encodeURIComponent(repoId)}/graph`
  );
  return data;
}

export async function getRepositoryImpact(repoId, changedFile) {
  const { data } = await apiClient.post(
    `/api/repositories/${encodeURIComponent(repoId)}/impact`,
    { changed_file: changedFile }
  );
  return data;
}

export async function getRepositoryIndexStatus(repoId) {
  const { data } = await apiClient.get(
    `/api/repositories/${encodeURIComponent(repoId)}/index-status`
  );
  return data;
}

export async function indexRepositoryChunks(repoId, chunks) {
  const payload = {
    repo_id: repoId,
    chunks: chunks.map((chunk) => ({
      file_path: chunk.file_path,
      language: chunk.language || 'python',
      symbol: chunk.symbol || 'module',
      symbol_type: chunk.symbol_type || 'code',
      code: chunk.code,
      start_line: Math.max(1, Number(chunk.start_line) || 1),
      end_line: Math.max(1, Number(chunk.end_line) || 1),
    })),
  };
  const { data } = await apiClient.post(
    `/api/repositories/${encodeURIComponent(repoId)}/index`,
    payload
  );
  return data;
}

export async function askRepositoryQuestion(repoId, question, topK = 6) {
  const { data } = await apiClient.post('/api/questions/ask', {
    repo_id: repoId,
    question,
    top_k: topK,
  });
  return data;
}

export default apiClient;


export async function reindexBackendRepository(repoId) {
  const { data } = await apiClient.post(
    `/api/repositories/${encodeURIComponent(repoId)}/reindex`
  );
  return data;
}

export async function deleteBackendRepository(repoId) {
  const { data } = await apiClient.delete(
    `/api/repositories/${encodeURIComponent(repoId)}`
  );
  return data;
}

export async function importGitHubRepository(repositoryUrl, branch, {signal, onProgress} = {}) {
  let jobId;
  const cancelled = () => {
    if (jobId) apiClient.delete(`/api/jobs/${jobId}`).catch(() => {});
  };
  signal?.addEventListener('abort', cancelled, {once:true});
  try {
    // Preserve the returned job ID even if cancellation races the short submission request.
    const {data: initial} = await apiClient.post('/api/repositories/github', {
      repository_url:repositoryUrl, branch:branch || null, request_id:crypto.randomUUID(),
    }, {timeout:15000});
    jobId=initial.job_id;
    if (signal?.aborted) {cancelled(); throw new axios.CanceledError();}
    const deadline=Date.now()+15*60*1000;
    while (Date.now()<deadline) {
      const {data:job}=await apiClient.get(`/api/jobs/${jobId}`, {signal,timeout:10000});
      onProgress?.(job);
      if (job.status==='completed') return job.result;
      if (job.status==='failed' || job.status==='cancelled') {
        const error=new Error(job.error?.message || 'Import failed.');
        const reset=Number(job.error?.quota?.['x-ratelimit-reset']);
        error.userMessage=error.message+(reset ? ` Retry after ${new Date(reset*1000).toLocaleString()}.` : '');
        throw error;
      }
      await new Promise(resolve=>setTimeout(resolve,700));
      if (signal?.aborted) throw new axios.CanceledError();
    }
    cancelled(); throw new Error('Local import exceeded its time budget. Cancellation requested; check job status before retrying.');
  } finally {signal?.removeEventListener('abort',cancelled);}
}

export async function getGitHubHealth() {return (await apiClient.get('/api/health/github')).data;}
