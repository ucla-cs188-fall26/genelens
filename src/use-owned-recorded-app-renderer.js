import {useEffect,useLayoutEffect,useRef,useSyncExternalStore} from 'react';
import {workspaceFieldStore as store} from './workspace-field-owner.js';
import {isOwnedRecordedInspectionRenderer,acknowledgeOwnedRecordedAppPresentation,readOwnedRecordedInspectionRenderers} from './owned-recorded-inspection-publisher.js';

// This acknowledges the actual React result consumer. A scene worker/GPU which
// keeps its own copies still needs its own independently funded cleanup owner.
export function useOwnedRecordedAppRenderer(lease,surface='app'){
 if(!['app','scene'].includes(surface)||lease!==null&&!isOwnedRecordedInspectionRenderer(lease,surface))throw TypeError('Exact original App or scene renderer required.');
 const active=useSyncExternalStore(listener=>{
  if(!lease)return()=>{};lease.retirementSignal.addEventListener('abort',listener);return()=>lease.retirementSignal.removeEventListener('abort',listener);
 },()=>lease?.isCurrent()===true,()=>false),cohort=useRef(null);
 useLayoutEffect(()=>{if(lease)acknowledgeOwnedRecordedAppPresentation(lease,surface);},[lease,surface]);
 useEffect(()=>{
  if(!lease)return;
  const current=cohort.current?.lease===lease?cohort.current:{lease,generation:0};cohort.current=current;const generation=++current.generation;
  return()=>queueMicrotask(()=>{if(current.generation!==generation)return;current.lease.release();current.lease=null;if(cohort.current===current)cohort.current=null;});
 },[lease]);
 return active?lease.value:null;
}

export function useOwnedRecordedAppSelection(publishers,surface='app'){
 const selection=useSyncExternalStore(store.subscribeRecordedSelection,store.recordedSelection,()=>null);
 const consumers=readOwnedRecordedInspectionRenderers(selection?.value),lease=consumers?.[surface==='app'?'appRenderer':'sceneRenderer']??null;
 const value=useOwnedRecordedAppRenderer(lease,surface);
 useEffect(()=>{
  for(const publisher of [publishers?.optimization,publishers?.research])publisher?.acknowledgeAppRender(selection?.value??null,surface);
 },[publishers,selection,surface]);
 useEffect(()=>()=>{for(const publisher of [publishers?.optimization,publishers?.research])publisher?.acknowledgeAppUnmount(surface);},[publishers,surface]);
 return value;
}
