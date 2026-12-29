// @vitest-environment jsdom
import {renderHook,act,cleanup} from '@testing-library/react';
import {test,expect,vi,beforeEach,afterEach} from 'vitest';
import useBackendHealth from './useBackendHealth';
import {checkBackendHealth} from './api';
vi.mock('./api',()=>({checkBackendHealth:vi.fn(),getApiErrorMessage:e=>e.message}));
beforeEach(()=>{vi.useFakeTimers();vi.clearAllMocks();});
afterEach(()=>{cleanup();vi.useRealTimers();});
const healthy={project:'RepoMind',status:'healthy'};
async function mount(){let hook;await act(async()=>{hook=renderHook(()=>useBackendHealth());});return hook;}
test('online requires a valid real health result',async()=>{
 checkBackendHealth.mockResolvedValue(healthy);const {result}=await mount();expect(result.current[0].status).toBe('online');
});
test('offline recovers when backend starts later',async()=>{
 checkBackendHealth.mockRejectedValueOnce(new Error('connection refused')).mockResolvedValue(healthy);
 const {result}=await mount();expect(result.current[0].status).toBe('offline');
 await act(async()=>{vi.advanceTimersByTime(1000);});expect(result.current[0].status).toBe('online');
});
test('wrong proxy response never produces online',async()=>{
 checkBackendHealth.mockResolvedValue({status:'ok'});const {result}=await mount();expect(result.current[0].status).toBe('offline');
});
test('periodic probe detects backend stopping and then recovery',async()=>{
 checkBackendHealth.mockResolvedValueOnce(healthy).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(healthy);
 const {result}=await mount();await act(async()=>{vi.advanceTimersByTime(30000);});expect(result.current[0].status).toBe('offline');
 await act(async()=>{vi.advanceTimersByTime(1000);});expect(result.current[0].status).toBe('online');
});
test('unmount removes all timers and aborts its probe',async()=>{
 let signal;checkBackendHealth.mockImplementation(options=>{signal=options.signal;return new Promise(()=>{});});
 const {unmount}=await mount();unmount();expect(signal.aborted).toBe(true);expect(vi.getTimerCount()).toBe(0);
});
test('concurrent manual retries share one in-flight request',async()=>{
 checkBackendHealth.mockImplementation(()=>new Promise(()=>{}));const {result}=await mount();
 act(()=>{result.current[1]();result.current[1]();});expect(checkBackendHealth).toHaveBeenCalledTimes(1);
});
test('optional provider unavailability does not make liveness offline',async()=>{
 checkBackendHealth.mockResolvedValue({...healthy,gemini_configured:false,github_error:403,embedding_loaded:false});
 const {result}=await mount();expect(result.current[0].status).toBe('online');
});

test('explicit degraded liveness is shown separately from offline',async()=>{
 checkBackendHealth.mockResolvedValue({project:'RepoMind',status:'degraded'});
 const {result}=await mount();expect(result.current[0].status).toBe('degraded');
});
