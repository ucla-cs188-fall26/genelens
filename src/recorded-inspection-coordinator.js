import {isOwnedRecordedInspectionPublisher} from './owned-recorded-inspection-publisher.js';
import {workspaceFieldStore as store} from './workspace-field-owner.js';

// Async intent/canonical publication only. The original panel renders the exact
// full output. This has no compute busy/cancel state and changes no UI layout.
export function createRecordedInspectionCoordinator({publisher,entry,owner,isCurrent,onStatus=()=>{},readOnly=false}={}){
 if(!isOwnedRecordedInspectionPublisher(publisher)||!entry||!owner||!Object.isFrozen(owner)||typeof isCurrent!=='function'||typeof onStatus!=='function')throw TypeError('Exact prepared publisher, panel entry and immutable dispatch owner required.');
 let closed=false,pending=null;
 const current=intent=>!closed&&pending===intent&&isCurrent()===true&&publisher.isCurrent();
 const notify=status=>{try{onStatus(Object.freeze(status));}catch{/* Status observers cannot acquire source or undo a coherent publication. */}};
 function cancelPending(){const previous=pending;pending=null;if(previous)publisher.cancelPending();}
 async function open(route,args,requestCurrent=()=>true){
  if(closed||typeof requestCurrent!=='function'||!isCurrent()||!publisher.isCurrent()||requestCurrent()!==true)return null;
  cancelPending();const intent=Object.freeze({}),receipt=store.receipt(entry);pending=intent;let prepared;
  try{
   // Start exact native/private source capture BEFORE any wait/status observer.
   // Every public route is a dedicated typed constructor, not a DTO callback.
   const preparation=publisher[route](...args,{owner,isCurrent:()=>current(intent)&&requestCurrent()===true,readOnly});args=null;preparation.catch(()=>{});
   notify({phase:'waiting'});prepared=await preparation;
   if(!current(intent)||requestCurrent()!==true){prepared.cancel();return null;}
   const committed=prepared.commit(entry,receipt);
   if(!committed){prepared.cancel();if(current(intent))notify({phase:'refused',reason:'The recorded output changed before it could be opened. The current draft and previous inspection are retained.'});return null;}
   if(current(intent))notify({phase:'idle'});
   return committed;
  }catch(error){prepared?.cancel();if(current(intent))notify({phase:error?.name==='AbortError'?'idle':'refused',reason:error?.name==='AbortError'?undefined:error.message});return null;
  }finally{requestCurrent=null;if(pending===intent)pending=null;}
 }
 return Object.freeze({
  openSaved:(row,source,requestCurrent)=>open('prepareSaved',[row,source],requestCurrent),
  openHistory:(source,historyIndex,index,requestCurrent)=>open('prepareHistory',[source,historyIndex,index],requestCurrent),
  openRecovered:(runId,requestCurrent)=>open('prepareRecovered',[runId],requestCurrent),
  openPrivate:kind=>open('preparePrivate',[kind]),
  openReadIndex:(value,index,requestCurrent)=>open('prepareReadIndex',[value,index],requestCurrent),
  cancelPending,
  returnToDraft(){if(closed)return;cancelPending();const value=store.value(entry);if(value?.owner===owner)store.releaseTransient(entry,value);notify({phase:'idle'});},
  release(){if(closed)return;closed=true;cancelPending();const value=store.value(entry);if(value?.owner===owner)store.releaseTransient(entry,value);publisher=null;entry=null;owner=null;isCurrent=null;onStatus=null;}
 });
}
