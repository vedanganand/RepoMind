// @vitest-environment jsdom
import {test,expect,vi,afterEach} from 'vitest';
import axios from 'axios';
import api, {importGitHubRepository,getApiErrorMessage} from './api';
afterEach(()=>vi.restoreAllMocks());

test('GitHub import posts URL once and consumes authoritative job result',async()=>{
  const post=vi.spyOn(api,'post').mockResolvedValue({data:{job_id:'job'}});
  vi.spyOn(api,'get').mockResolvedValue({data:{status:'completed',stage:'Completed',result:{repo_id:'backend-123'}}});
  const result=await importGitHubRepository('o/r','feature/topic');
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0][1].branch).toBe('feature/topic');
  expect(result.repo_id).toBe('backend-123');
});

test('job failure retains actionable rate-limit message and reset time',async()=>{
  vi.spyOn(api,'post').mockResolvedValue({data:{job_id:'job'}});
  vi.spyOn(api,'get').mockResolvedValue({data:{status:'failed',error:{code:'GITHUB_RATE_LIMIT',message:'Quota reached; upload ZIP.',quota:{'x-ratelimit-reset':'2000000000'}}}});
  await expect(importGitHubRepository('o/r')).rejects.toMatchObject({userMessage:expect.stringContaining('Retry after')});
});

test('cancelled submission requests backend job cancellation',async()=>{
  const controller=new AbortController();
  vi.spyOn(api,'post').mockImplementation(async()=>{controller.abort();return {data:{job_id:'job'}};});
  const cancel=vi.spyOn(api,'delete').mockResolvedValue({data:{}});
  await expect(importGitHubRepository('o/r',null,{signal:controller.signal})).rejects.toBeInstanceOf(axios.CanceledError);
  expect(cancel).toHaveBeenCalledWith('/api/jobs/job');
  expect(getApiErrorMessage(new axios.CanceledError())).toBe('Request cancelled.');
});
