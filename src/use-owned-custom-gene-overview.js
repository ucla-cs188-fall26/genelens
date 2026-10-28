import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {prepareOwnedCustomGeneOverview} from './owned-custom-gene-overview.js';

/** Overview input is the exact native workspace, independent of camera/view and
 * analysis presentation changes. Unsupported origins retain their staged caller
 * path; an admitted source never falls back to synchronous construction. */
export function useOwnedCustomGeneOverview({workspace,publicationOwner,enabled=false,scheduler,workQuantum=2048}){
 const source=useMemo(()=>enabled?Object.freeze({workspace,publicationOwner}):null,[enabled,enabled?workspace:null,enabled?publicationOwner:null]),committed=useRef(null),runtime=useRef(null),[result,setResult]=useState(null);
 useInsertionEffect(()=>{committed.current=source;return()=>{if(committed.current===source)committed.current=null;};},[source]);
 useLayoutEffect(()=>{
  if(!source){runtime.current=null;return;}
  const controller=new AbortController(),captured={source,handle:null};runtime.current=captured;
  const current=()=>committed.current===source&&runtime.current===captured&&!controller.signal.aborted;
  const support=publicationOwner?.readSupport(workspace);let admitted=false;
  if(!support){setResult({source,status:'unavailable',admitted});return()=>{controller.abort();if(runtime.current===captured)runtime.current=null;};}
  setResult({source,status:'pending',admitted});
  prepareOwnedCustomGeneOverview(workspace,{scope:support.scope,isCurrent:current,signal:controller.signal,onSourceAdmitted(){if(current()){admitted=true;setResult({source,status:'pending',admitted});}},...(scheduler?{schedule:scheduler}:{}),workQuantum}).then(handle=>{if(!current()){handle.release();return;}captured.handle=handle;setResult({source,status:'ready',admitted,handle});},error=>{if(current())setResult({source,status:'unavailable',admitted,error});});
  return()=>{controller.abort();if(runtime.current===captured)runtime.current=null;captured.handle?.release();};
 },[source,scheduler,workQuantum]);
 const actual=result?.source===source?result:null;
 return useMemo(()=>Object.freeze({status:actual?.status??(enabled?'pending':'unavailable'),sourceAdmitted:actual?.admitted===true,overview:actual?.handle?.isCurrent()?actual.handle.overview:null,completeGenes:actual?.handle?.isCurrent()?actual.handle.completeGenes:null,isCurrent:()=>committed.current===source&&actual?.handle?.isCurrent()===true}),[actual,enabled,source]);
}

const overviewFields=['genome','chrom','start','sequence','reference','sequenceRevision','tracks','overlays'];
// Exact source-field bridge only: it does not certify a caller-owned graph.
// Analysis/view wrappers do not change overview scientific inputs.
export function matchesNativeWorkingOverviewState(workspace,state){return !!workspace?.state&&overviewFields.every(key=>state?.[key]===workspace.state[key])&&!!state?.browsingReference===!!workspace.state.browsingReference;}
