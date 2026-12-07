import axios from 'axios';

const BASE_URL =
  import.meta.env.VITE_API_URL !== undefined
    ? import.meta.env.VITE_API_URL
    : 'http://localhost:8000';

const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: 120000,
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Extract a readable message from Axios/FastAPI error responses.
 */
export function getApiErrorMessage(error, fallback = 'Request failed') {
  if (error?.response?.data?.detail) {
    const detail = error.response.data.detail;
    return typeof detail === 'string' ? detail : JSON.stringify(detail);
  }
  if (error?.message) {
    return error.message;
  }
  return fallback;
}

/**
 * Check FastAPI backend health (`GET /api/health`).
 */
export async function checkBackendHealth() {
  const { data } = await apiClient.get('/api/health', { timeout: 5000 });
  return data;
}

/**
 * Query persistent FAISS vector index status for a repository
 * (`GET /api/repositories/{repo_id}/index-status`).
 */
export async function getRepositoryIndexStatus(repoId) {
  const { data } = await apiClient.get(
    `/api/repositories/${encodeURIComponent(repoId)}/index-status`
  );
  return data;
}

/**
 * Push parsed code chunks to the backend RAG indexer
 * (`POST /api/repositories/{repo_id}/index`).
 */
export async function indexRepositoryChunks(repoId, chunks) {
  const payload = {
    repo_id: repoId,
    chunks: chunks.map((chunk) => ({
      file_path: chunk.file_path,
      language: chunk.language || 'unknown',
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

/**
 * Ask a grounded codebase question (`POST /api/questions/ask`).
 */
export async function askRepositoryQuestion(repoId, question, topK = 6) {
  const { data } = await apiClient.post('/api/questions/ask', {
    repo_id: repoId,
    question,
    top_k: topK,
  });
  return data;
}

export default apiClient;
