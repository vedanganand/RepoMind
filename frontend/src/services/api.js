import axios from 'axios';

const BASE_URL =
  import.meta.env.VITE_API_URL !== undefined
    ? import.meta.env.VITE_API_URL
    : 'http://localhost:8000';

const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: 120000,
});

export function getApiErrorMessage(error, fallback = 'Request failed') {
  if (error?.response?.data?.detail) {
    const detail = error.response.data.detail;
    return typeof detail === 'string' ? detail : JSON.stringify(detail);
  }
  return error?.message || fallback;
}

export async function checkBackendHealth() {
  const { data } = await apiClient.get('/api/health', { timeout: 5000 });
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
