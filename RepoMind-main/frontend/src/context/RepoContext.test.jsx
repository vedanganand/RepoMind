// @vitest-environment jsdom
import React from 'react';
import { renderHook, act, waitFor, cleanup } from '@testing-library/react';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { RepoProvider, useRepoContext } from './RepoContext';
import * as api from '../services/api';

vi.mock('../services/api', () => ({
  checkBackendHealth: vi.fn(async () => ({ status: 'healthy', project:'RepoMind' })),
  getApiErrorMessage: vi.fn((err) => err.message),
  uploadPythonRepository: vi.fn(async () => ({repo_id: 'sample-123', total_files: 1, indexed_chunks: 1})),
  getRepositoryFiles: vi.fn(async () => ({ files: [{file_path: 'main.py', symbols: [{symbol: 'run'}]}] })),
  getRepositoryGraph: vi.fn(async () => ({nodes: [], edges: []})),
  getRepositoryIndexStatus: vi.fn(async () => ({indexed: true, chunk_count: 1})),
  reindexBackendRepository: vi.fn(async () => ({indexed_chunks: 1})),
  deleteBackendRepository: vi.fn(async () => ({deleted: true})),
  indexRepositoryChunks: vi.fn(), getRepositoryImpact: vi.fn(), askRepositoryQuestion: vi.fn(),
  importGitHubRepository: vi.fn(async()=>({repo_id:"sample-123",indexed_chunks:1})),
  listBackendRepositories: vi.fn(async () => []), importSourceRepository: vi.fn(),
}));

beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });
afterEach(cleanup);
const wrapper = ({children}) => <RepoProvider>{children}</RepoProvider>;

async function uploadedContext() {
  const hook = renderHook(() => useRepoContext(), { wrapper });
  await act(async () => { await hook.result.current.uploadRepositoryToBackend({name:'sample.zip'}); });
  return hook;
}

test('backend symbol names support explorer search', async () => {
  const {result} = await uploadedContext();
  expect(result.current.activeRepo.files[0].symbols[0].name).toBe('run');
});

test('Sync reindexes ZIP source even though browser chunks are empty', async () => {
  const {result} = await uploadedContext();
  await act(async () => { await result.current.syncRepositoryToBackend(result.current.activeRepo); });
  expect(api.reindexBackendRepository).toHaveBeenCalledWith('sample-123');
  expect(api.indexRepositoryChunks).not.toHaveBeenCalled();
});

test('Delete removes backend data before local state', async () => {
  const {result} = await uploadedContext();
  await act(async () => { await result.current.removeRepository('sample-123'); });
  expect(api.deleteBackendRepository).toHaveBeenCalledWith('sample-123');
  expect(result.current.repositories).toHaveLength(0);
});

test('Failed deletion retains repository and displays error', async () => {
  api.deleteBackendRepository.mockRejectedValueOnce(new Error('Storage unavailable'));
  const {result} = await uploadedContext();
  await act(async () => { await result.current.removeRepository('sample-123'); });
  expect(result.current.repositories).toHaveLength(1);
  expect(result.current.activeRepo.indexStatus.message).toBe('Storage unavailable');
});

test('missing backend sources remain visible with an actionable error', async () => {
  api.listBackendRepositories.mockResolvedValueOnce([{repo_id:'missing-123',repository_name:'Missing',status:'missing_sources'}]);
  api.getRepositoryFiles.mockRejectedValueOnce(new Error('Source folder missing'));
  const {result} = renderHook(() => useRepoContext(), {wrapper});
  await waitFor(() => expect(result.current.repositories).toHaveLength(1));
  expect(result.current.activeRepo.id).toBe('missing-123');
  expect(result.current.activeRepo.indexStatus.message).toBe('Source folder missing');
});

test('restoration preserves the selected repository instead of selecting the last loaded one', async () => {
  localStorage.setItem('repomind_active_repo_v1', JSON.stringify('first'));
  api.listBackendRepositories.mockResolvedValueOnce([
    {repo_id:'first',repository_name:'First'}, {repo_id:'second',repository_name:'Second'},
  ]);
  const {result} = renderHook(() => useRepoContext(), {wrapper});
  await waitFor(() => expect(result.current.repositories).toHaveLength(2));
  expect(result.current.activeRepoId).toBe('first');
});


test('GitHub result uses authoritative backend ID for later sync and delete', async () => {
  const {result}=renderHook(()=>useRepoContext(),{wrapper});
  await act(async()=>{await result.current.importGitHubToBackend('o/r','feature/topic',{});});
  expect(result.current.activeRepo.id).toBe('sample-123');
  expect(result.current.activeRepo.sourceType).toBe('github');
  await act(async()=>{await result.current.syncRepositoryToBackend(result.current.activeRepo);});
  expect(api.reindexBackendRepository).toHaveBeenCalledWith('sample-123');
  await act(async()=>{await result.current.removeRepository('sample-123');});
  expect(api.deleteBackendRepository).toHaveBeenCalledWith('sample-123');
});
