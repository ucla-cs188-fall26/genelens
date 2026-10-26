import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore as store} from './workspace-field-owner.js';
import {coordinateDraftRange} from '../shared/advanced-coordinate-draft.js';

// Always mounted by the owning parent. Only raw UI text is retained here; the
// original numeric range and original producer remain scientific authority.
export function useAdvancedCoordinateDraft({workspaceId,sourceKey,actorId,range,length,selectionIntent,scope,sourceScope,onCommitRange,onDraftIntent}){
 const epoch=useSyncExternalStore(store.subscribeActor,store.actorVersion,store.actorVersion);
 // Never acquire under whichever actor happens to be current while stale A
 // props are awaiting replacement by B. Source scope itself commits later;
 // this initial seed is actor-local UI data, never an eligibility grant.
 const entry=store.actorAvailable(actorId)?store.acquire(workspaceId,'advanced-coordinate-ui:'+sourceKey,'input',()=>({start:String(range.start),end:String(range.end)})):null;
 const record=useSyncExternalStore(listener=>entry?store.subscribe(entry,listener):()=>{},()=>entry?store.value(entry):null);
 const committed=useRef(null),intent=useRef({}),pending=useRef(null),admission=useRef(null),previous=useRef(null),[,publish]=useState(null);
 const target=selectionIntent.capture();
 const initial=()=>({start:String(range.start),end:String(range.end)});
 const currentSource=()=>store.actorAvailable(actorId)&&store.actorVersion()===epoch&&sourceScope?.isCurrent(sourceScope.owner)===true;
 const live=()=>{
  const owner=committed.current;
  return !!entry&&owner?.entry===entry&&owner.scopeOwner===scope?.owner&&owner.sourceOwner===sourceScope?.owner&&selectionIntent.isCurrent(target)&&currentSource()&&scope?.isCurrent(scope.owner)===true&&committed.current===owner&&selectionIntent.isCurrent(target)&&store.actorVersion()===epoch;
 };
 const writer=useMemo(()=>selectionIntent.wrapWithReceipt((next,receipt)=>{
  const owner=committed.current,accepted=admission.current;
  if(!owner||accepted?.owner!==owner||accepted.entry!==entry||!store.receiptCurrent(accepted.fieldReceipt)||!selectionIntent.isWriteReceiptCurrent(receipt,writer)||!owner.currentSource()||committed.current!==owner||!selectionIntent.isWriteReceiptCurrent(receipt,writer)||!store.receiptCurrent(accepted.fieldReceipt))return;
  pending.current={entry,receipt,writer,next,fieldReceipt:accepted.fieldReceipt};
  // Receipt is already registered before this external setter can reenter.
  owner.onCommitRange(next,receipt);
 }),[selectionIntent,entry]);
 const prior=previous.current;
 const changed=!!prior&&(prior.entry!==entry||!selectionIntent.isCurrent(prior.target));
 const own=pending.current;
 const carry=changed&&own?.entry===entry&&selectionIntent.isWriteReceiptCurrent(own.receipt,writer)&&store.receiptCurrent(own.fieldReceipt)&&range.start===own.next.start&&range.end===own.next.end;
 const displayed=changed&&!carry?initial():record??initial();
 useInsertionEffect(()=>{const owner={entry,scopeOwner:scope?.owner,sourceOwner:sourceScope?.owner,live,currentSource,onCommitRange,onDraftIntent};committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};});
 useLayoutEffect(()=>{
  if(changed&&!carry&&currentSource())store.set(entry,initial());
  previous.current={entry,target};pending.current=null;
 });
 const invalidate=()=>{intent.current={};publish(intent.current);};
 const change=(field,text)=>{
  if(!['start','end'].includes(field)||typeof text!=='string'||!live())return false;
  const raw=store.value(entry)??initial(),fieldReceipt=store.receipt(entry);if(raw[field]===text)return true;
  invalidate();const owner=committed.current;owner.onDraftIntent?.();
  if(!live()||committed.current!==owner||!store.receiptCurrent(fieldReceipt))return false;
  store.set(entry,{...raw,[field]:text});return true;
 };
 const commit=(mode='range')=>{
  if(!live())return false;const raw=store.value(entry)??initial(),value=coordinateDraftRange({...raw,length,mode});
  if(value.status!=='ready')return false;
  if(value.range.start===range.start&&value.range.end===range.end)return true;
  const accepted={owner:committed.current,entry,fieldReceipt:store.receipt(entry)};admission.current=accepted;
  try{const receipt=writer(value.range);return pending.current?.receipt===receipt&&selectionIntent.isWriteReceiptCurrent(receipt,writer)&&currentSource()&&selectionIntent.isWriteReceiptCurrent(receipt,writer)&&store.receiptCurrent(accepted.fieldReceipt);}
  finally{if(admission.current===accepted)admission.current=null;}
 };
 const revert=field=>{
  if(!['start','end'].includes(field)||!live())return false;
  return change(field,String(range[field]));
 };
 const reviewIntent=intent.current;
 const reviewOwner=useMemo(()=>({}),[reviewIntent,scope?.owner,sourceScope?.owner]);
 const reviewScope={owner:reviewOwner,isCurrent:owner=>owner===reviewOwner&&intent.current===reviewIntent&&live()};
 return {start:displayed.start,end:displayed.end,change,commit,revert,reviewScope};
}
