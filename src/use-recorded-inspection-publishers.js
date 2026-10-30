import {useEffect,useInsertionEffect,useRef,useState} from 'react';
import {prepareOwnedRecordedInspectionPublisher} from './owned-recorded-inspection-publisher.js';

// App owner is actor/session/workspace, deliberately independent of tool kind,
// panel visibility, raw edits and native head. Constructors still independently
// validate the exact current native/private body supplied at preparation.
export function useRecordedInspectionPublishers({owner,readWorkspace,publicationOwner,onError,readDisplay,geometrySlots=false}){
 const callbacks=useRef(null),[prepared,setPrepared]=useState(null);
 useInsertionEffect(()=>{const current={owner,readWorkspace,publicationOwner,onError,readDisplay,geometrySlots};callbacks.current=current;return()=>{if(callbacks.current===current)callbacks.current=null;};},[owner,readWorkspace,publicationOwner,onError,readDisplay,geometrySlots]);
 useEffect(()=>{
  if(!owner)return;
  const controller=new AbortController();let publishers=null;
  const exact=()=>!controller.signal.aborted&&callbacks.current?.owner===owner&&callbacks.current.geometrySlots===geometrySlots;
  (async()=>{
   const current=callbacks.current,workspace=current.readWorkspace();
   const results=await Promise.allSettled(['optimization','research'].map(panel=>prepareOwnedRecordedInspectionPublisher({workspace,publicationOwner:current.publicationOwner,panel,signal:controller.signal,geometrySlots,readDisplay:current.readDisplay===undefined?undefined:options=>{if(!exact())throw new DOMException('Recorded App display owner retired.','AbortError');return callbacks.current.readDisplay(options);}})));
   const values=results.map(result=>result.status==='fulfilled'?result.value:null);
   if(!exact()||results.some(result=>result.status==='rejected')){
    for(const value of values)value?.release();
    if(exact()){const failed=results.find(result=>result.status==='rejected');callbacks.current?.onError?.(failed.reason);}
    return;
   }
   publishers=Object.freeze({optimization:values[0],research:values[1]});setPrepared({owner,geometrySlots,publishers});
  })().catch(error=>{if(exact())callbacks.current?.onError?.(error);});
  return ()=>{controller.abort();publishers?.optimization.release();publishers?.research.release();publishers=null;};
 },[owner,geometrySlots]);
 return prepared&&prepared.owner===owner&&prepared.geometrySlots===geometrySlots?prepared.publishers:null;
}
