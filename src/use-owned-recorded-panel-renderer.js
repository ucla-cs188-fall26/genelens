import {useEffect,useLayoutEffect,useSyncExternalStore} from 'react';
import {isOwnedRecordedInspectionRenderer,acknowledgeOwnedRecordedPanelPresentation} from './owned-recorded-inspection-publisher.js';

// For the original panel DOM result subtree only. App and scene consumers own
// separate holders; this hook cannot acknowledge their asynchronous cleanup.
// The existing full result JSX can consume this value without new visual chrome.
export function useOwnedRecordedPanelRenderer(lease){
 if(lease!==null&&!isOwnedRecordedInspectionRenderer(lease,'panel'))throw TypeError('Exact admitted original panel renderer holder required.');
 const active=useSyncExternalStore(listener=>{
  if(!lease)return()=>{};
  lease.retirementSignal.addEventListener('abort',listener);
  return()=>lease.retirementSignal.removeEventListener('abort',listener);
 },()=>lease?.isCurrent()===true,()=>false);
 // A layout commit proves this consumer really presented. Policy teardown may
 // acknowledge only never-presented consumers; it cannot release this lease.
 useLayoutEffect(()=>{if(lease)acknowledgeOwnedRecordedPanelPresentation(lease);},[lease]);
 // Passive cleanup follows the committed panel subtree's removal/replacement.
 // Aborted/uncommitted renders remain the publisher coordinator's responsibility.
 useEffect(()=>()=>lease?.release(),[lease]);
 return active?lease.value:null;
}
