import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore as store} from './workspace-field-owner.js';
import {coordinateDraftFields,coordinateDraftRange} from '../shared/advanced-coordinate-draft.js';

// Always mounted by the owning parent. Only raw UI text is retained here; the
// original numeric range and original producer remain scientific authority.
export function useAdvancedCoordinateDraft({workspaceId,sourceKey,sourceIdentity,actorId,range,length,selectionIntent,scope,sourceScope,onCommitRange,onDraftIntent,convention='internal'}){
 const epoch=useSyncExternalStore(store.subscribeActor,store.actorVersion,store.actorVersion);
 const expectedActor=typeof actorId==='string'&&actorId.length>0;
 // Never acquire under whichever actor happens to be current while stale A
 // props are awaiting replacement by B. Source scope itself commits later;
 // this initial seed is actor-local UI data, never an eligibility grant.
 const entry=expectedActor&&store.actorAvailable(actorId)?store.acquire(workspaceId,'advanced-coordinate-ui:'+sourceKey+(convention==='human'?':human':''),'input',()=>coordinateDraftFields(range,convention)):null;
 const fieldReceipt=useSyncExternalStore(listener=>entry?store.subscribe(entry,listener):()=>{},()=>entry?store.receipt(entry):null);
 const record=entry?store.value(entry):null;
 const committed=useRef(null),intent=useRef({}),pending=useRef(null),admission=useRef(null),previous=useRef(null),request=useRef(null),[,publish]=useState(null);
 const target=selectionIntent.capture();
 const numericTarget=selectionIntent.captureTarget();
 const initial=()=>coordinateDraftFields(range,convention);
 const currentSource=()=>expectedActor&&!!sourceIdentity&&typeof sourceIdentity==='object'&&store.actorAvailable(actorId)&&store.actorVersion()===epoch&&sourceScope?.isCurrent(sourceScope.owner)===true;
 const live=()=>{
  const owner=committed.current;
  return !!entry&&!needsReset&&owner?.entry===entry&&owner.scopeOwner===scope?.owner&&owner.sourceOwner===sourceScope?.owner&&selectionIntent.isCurrent(target)&&currentSource()&&scope?.isCurrent(scope.owner)===true&&committed.current===owner&&selectionIntent.isCurrent(target)&&store.actorVersion()===epoch;
 };
 const writer=useMemo(()=>selectionIntent.wrapWithReceipt((next,receipt)=>{
  const owner=committed.current,accepted=admission.current;
  if(!owner||accepted?.owner!==owner||accepted.entry!==entry||!store.receiptCurrent(accepted.fieldReceipt)||!selectionIntent.isWriteReceiptCurrent(receipt,writer)||!owner.currentSource()||committed.current!==owner||!selectionIntent.isWriteReceiptCurrent(receipt,writer)||!store.receiptCurrent(accepted.fieldReceipt))return;
  pending.current={entry,receipt,writer,next,fieldReceipt:accepted.fieldReceipt,sourceIdentity:owner.sourceIdentity};
  if(accepted.review&&request.current===accepted.review)accepted.review.writeReceipt=receipt;
  // Receipt is already registered before this external setter can reenter.
  owner.onCommitRange(next,receipt);
 }),[selectionIntent,entry]);
 const prior=previous.current;
 const changed=!!prior&&(prior.entry!==entry||prior.sourceIdentity!==sourceIdentity||!selectionIntent.isTargetCurrent(prior.numericTarget));
 const own=pending.current;
 const ownPending=own?.entry===entry&&own.sourceIdentity===sourceIdentity&&selectionIntent.isTargetWriteReceiptCurrent(own.receipt,writer)&&store.receiptCurrent(own.fieldReceipt);
 const echoed=ownPending&&range.start===own.next.start&&range.end===own.next.end;
 const needsReset=changed&&!ownPending;
 const displayed=needsReset?initial():record??initial();
 useInsertionEffect(()=>{const owner={entry,scopeOwner:scope?.owner,sourceOwner:sourceScope?.owner,sourceIdentity,live,currentSource,onCommitRange,onDraftIntent};committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};});
 useLayoutEffect(()=>{
  if(needsReset){
   const owner=committed.current;
   if(!currentSource()||committed.current!==owner||!store.receiptCurrent(fieldReceipt))return;
   const reset=store.setWithReceipt(entry,initial());
   if(!store.receiptCurrent(reset)||!currentSource()||committed.current!==owner||!store.receiptCurrent(reset))return;
  }
  previous.current={entry,numericTarget,sourceIdentity};if(!ownPending||echoed)pending.current=null;
 });
 const invalidate=()=>{request.current=null;intent.current={};publish(intent.current);};
 const change=(field,text)=>{
  if(!['start','end'].includes(field)||typeof text!=='string'||!live())return false;
  const raw=store.value(entry)??initial(),fieldReceipt=store.receipt(entry);if(raw[field]===text)return true;
  invalidate();const owner=committed.current;owner.onDraftIntent?.();
  if(!live()||committed.current!==owner||!store.receiptCurrent(fieldReceipt))return false;
  store.set(entry,{...raw,[field]:text});return true;
 };
 const commit=(mode='range',review=null)=>{
  if(!live())return false;const raw=store.value(entry)??initial(),value=coordinateDraftRange({...raw,length,mode,convention});
  if(value.status!=='ready')return false;
  if(value.range.start===range.start&&value.range.end===range.end)return true;
  const accepted={owner:committed.current,entry,fieldReceipt:store.receipt(entry),review:review===request.current?review:null};admission.current=accepted;
  try{const receipt=writer(value.range);return pending.current?.receipt===receipt&&selectionIntent.isWriteReceiptCurrent(receipt,writer)&&currentSource()&&selectionIntent.isWriteReceiptCurrent(receipt,writer)&&store.receiptCurrent(accepted.fieldReceipt);}
  finally{if(admission.current===accepted)admission.current=null;}
 };
 const revert=field=>{
  if(!['start','end'].includes(field)||!live())return false;
  return change(field,initial()[field]);
 };
 const reviewIntent=intent.current;
 const reviewOwner=useMemo(()=>({}),[reviewIntent,scope?.owner,sourceScope?.owner,fieldReceipt]);
 const reviewScope={owner:reviewOwner,isCurrent:owner=>owner===reviewOwner&&intent.current===reviewIntent&&store.receiptCurrent(fieldReceipt)&&live()&&store.receiptCurrent(fieldReceipt)};
 const requestReview=mode=>{
  if(!['replace','insert','delete'].includes(mode)||!live())return null;
  const raw=store.value(entry),value=coordinateDraftRange({...raw,length,mode,convention});if(value.status!=='ready')return null;
  const ticket=Object.freeze({}),captured={ticket,mode,entry,fieldReceipt:store.receipt(entry),intent:intent.current,sourceOwner:sourceScope.owner,target,range:value.range,writeReceipt:null};request.current=captured;
  if(!commit(mode,captured)){if(request.current===captured)request.current=null;return null;}
  publish(ticket);return ticket;
 };
 const consumeReview=(ticket,invoke)=>{
  const captured=request.current;
  if(!captured||captured.ticket!==ticket||typeof invoke!=='function')return false;
  const passive=(consumed=false)=>(consumed?request.current===null:request.current===captured)&&captured.entry===entry&&captured.intent===intent.current&&captured.sourceOwner===sourceScope?.owner&&store.receiptCurrent(captured.fieldReceipt)&&(captured.writeReceipt?selectionIntent.isWriteReceiptCurrent(captured.writeReceipt,writer):selectionIntent.isCurrent(captured.target))&&range.start===captured.range.start&&range.end===captured.range.end;
  if(!passive()||!live()||!passive())return false;
  request.current=null; // Consume before external preparation; never issue DNA.
  invoke(captured.mode);return passive(true)&&live()&&passive(true);
 };
 const retireReview=()=>{
  const owner=committed.current;
  const targetCurrent=()=>selectionIntent.isCurrent(target)||(request.current?.entry===entry&&request.current.target===target&&request.current.writeReceipt&&selectionIntent.isWriteReceiptCurrent(request.current.writeReceipt,writer));
  if(owner?.entry!==entry||owner.sourceOwner!==sourceScope?.owner||!targetCurrent()||!currentSource()||committed.current!==owner||store.actorVersion()!==epoch||!targetCurrent())return false;
  invalidate();return true;
 };
 const canonical=initial();
 return {convention,dirty:displayed.start!==canonical.start||displayed.end!==canonical.end,start:displayed.start,end:displayed.end,change,commit,revert,reviewScope,requestReview,consumeReview,retireReview,reviewRequest:request.current?.ticket??null,targetOwner:scope?.owner,sourceOwner:sourceScope?.owner};
}
