import {useCallback,useEffect,useRef,useState} from 'react';
import {checkBackendHealth,getApiErrorMessage} from './api';

export default function useBackendHealth() {
  const [health,setHealth]=useState({status:'connecting',message:'Connecting to FastAPI...'});
  const control=useRef({mounted:false,timer:null,controller:null,pending:null,failures:0,status:'connecting'});
  const probe=useCallback(()=>{
    const current=control.current;
    if(!current.mounted) return Promise.resolve(false);
    if(current.pending) return current.pending;
    clearTimeout(current.timer);
    const controller=new AbortController(); current.controller=controller;
    if(current.status==='offline') {
      current.status='reconnecting';
      setHealth(previous=>({...previous,status:'reconnecting'}));
    }
    current.pending=(async()=>{
      let ok=false;
      try {
        const data=await checkBackendHealth({signal:controller.signal});
        if(data?.project!=='RepoMind'||!['healthy','degraded'].includes(data.status)) throw new Error('Unexpected health response. Check the API URL/proxy.');
        if(!current.mounted||controller.signal.aborted) return false;
        current.status=data.status==='degraded'?'degraded':'online'; current.failures=0;
        setHealth({status:current.status,message:current.status==='online'?'RepoMind API connection verified.':'RepoMind API reachable with degraded service status.'});
        ok=true;
      } catch(error) {
        if(!current.mounted||controller.signal.aborted) return false;
        current.failures++; current.status='offline';
        setHealth({status:'offline',message:getApiErrorMessage(error,'Backend unavailable. Start RepoMind; connection will retry automatically.')});
      } finally {
        if(current.controller===controller) current.pending=null;
        if(current.controller===controller&&current.mounted&&!controller.signal.aborted) {
          const delay=ok||current.failures>3?30000:1000*2**(current.failures-1);
          current.timer=setTimeout(()=>probe(),delay);
        }
      }
      return ok;
    })();
    return current.pending;
  },[]);
  useEffect(()=>{
    const current=control.current; current.mounted=true; probe();
    return ()=>{current.mounted=false;clearTimeout(current.timer);current.controller?.abort();current.pending=null;};
  },[probe]);
  return [health,probe];
}
