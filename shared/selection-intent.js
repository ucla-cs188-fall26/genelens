import {retainExactSelectionState} from './selection-state.js';
const captures=new WeakMap();
export function readSelectionIntent(token){const captured=token&&captures.get(token);return !!captured&&captured.state.generation===captured.generation;}

/** Per-mounted owner. Every selection setter invalidates before React queues it.
 * Updaters are forwarded intact: no bookkeeping runs during React replay.
 */
export function createSelectionIntent(){
 let last=null;const owner={},targetOwner={},state={generation:0,targetGeneration:0},scopes=new WeakMap(),tickets=new WeakMap(),targetCaptures=new WeakMap(),empty=Object.freeze([]);
 const writes=new WeakMap(),selectionTargets=new WeakMap();
 const advance=(target=true)=>{state.generation++;if(target)state.targetGeneration++;};
 const entryFor=(scope,create=false)=>{if(!scope||!['object','function'].includes(typeof scope))return null;let entry=scopes.get(scope);if(!entry&&create){entry={records:new Map(),listeners:new Set(),snapshot:empty,serial:0};scopes.set(scope,entry);}return entry;};
 const publish=entry=>{entry.snapshot=Object.freeze([...entry.records.values()]);for(const listener of [...entry.listeners])try{listener();}catch{/* Observers cannot change admitted intent. */}};
 const beginSelection=(scope,kind,operationId)=>{
  if(!['interval-set','contiguous'].includes(kind))return null;const entry=entryFor(scope,true);if(!entry||[...entry.records.values()].some(record=>record.phase==='pending'))return null;
  advance();const ticket=Object.freeze({owner});selectionTargets.set(ticket,{generation:state.targetGeneration,outcome:'pending'});tickets.set(ticket,entry);entry.records.set(ticket,Object.freeze({ticket,kind,operationId,phase:'pending',serial:++entry.serial}));publish(entry);return ticket;
 };
 const settleSelection=(ticket,outcome='acknowledged')=>{
  const entry=tickets.get(ticket),record=entry?.records.get(ticket);if(!record)return false;const target=selectionTargets.get(ticket);
  if(outcome==='confirmed-contiguous'&&record.kind==='contiguous'){
   for(const previous of entry.records.values())if(previous.serial<record.serial&&previous.phase==='unconfirmed'){entry.records.delete(previous.ticket);tickets.delete(previous.ticket);}
   entry.records.delete(ticket);tickets.delete(ticket);
  }else if(outcome==='acknowledged'&&record.phase==='unconfirmed'&&record.count>1){entry.records.set(ticket,Object.freeze({...record,kind:'uncertainty',operationId:null,count:record.count-1}));}
  else if(outcome==='acknowledged'||outcome==='never-issued'){entry.records.delete(ticket);tickets.delete(ticket);}
  else if(outcome==='unconfirmed'){
   let count=1;
   for(const previous of entry.records.values())if(previous.ticket!==ticket&&previous.phase==='unconfirmed'){count+=previous.count??1;entry.records.delete(previous.ticket);tickets.delete(previous.ticket);}
   entry.records.set(ticket,Object.freeze({...record,phase:'unconfirmed',count}));
  }else return false;
  if(target)target.outcome=entry.records.get(ticket)?.phase==='unconfirmed'?'unconfirmed':outcome;
  publish(entry);return true;
 };
 const wrap=setter=>value=>{advance();return setter(value);};
 // Form input still retires every ORIGINAL full-intent consumer. Its separate
 // provenance says only that an unchanged numeric target need not lose raw text.
 const wrapForm=setter=>value=>{advance(false);return setter(value);};
 // Additive local-write provenance only. The supplied delegate receives the
 // receipt BEFORE it calls React/storage/updaters; existing wrap is unchanged.
 // Receipt currentness is not proof React adopted the requested range.
 const wrapWithReceipt=commit=>{
  if(typeof commit!=='function')throw TypeError('Original selection write delegate required.');
  const writer=value=>{advance();const receipt=Object.freeze({});writes.set(receipt,{writer,generation:state.generation,targetGeneration:state.targetGeneration});commit(value,receipt);return receipt;};
  return writer;
 };
 const isWriteReceiptCurrent=(receipt,writer)=>{const write=receipt&&writes.get(receipt);return !!write&&write.writer===writer&&write.generation===state.generation;};
 const isTargetWriteReceiptCurrent=(receipt,writer)=>{const write=receipt&&writes.get(receipt);return !!write&&write.writer===writer&&write.targetGeneration===state.targetGeneration;};
 const captureTarget=()=>{const token=Object.freeze({});targetCaptures.set(token,{owner:targetOwner,generation:state.targetGeneration});return token;};
 const isTargetCurrent=token=>{const capture=token&&targetCaptures.get(token);return !!capture&&capture.owner===targetOwner&&capture.generation===state.targetGeneration;};
 const submit=(request,context,apply)=>{
  if(last&&last.generation===state.generation&&retainExactSelectionState(last.request,request)===last.request&&retainExactSelectionState(last.context,context)===last.context)return false;
  apply();
  last={request:{...request},context:{...context},generation:state.generation};
  return true;
 };
 return {wrap,wrapForm,wrapWithReceipt,isTargetSelectionTicketCurrent:ticket=>{const target=selectionTargets.get(ticket);return !!target&&target.generation===state.targetGeneration&&['pending','acknowledged','confirmed-contiguous'].includes(target.outcome);},isWriteReceiptCurrent,isTargetWriteReceiptCurrent,captureTarget,isTargetCurrent,submit,beginSelection,settleSelection,subscribeSelections:(scope,listener)=>{const entry=entryFor(scope,true);if(!entry)return()=>{};entry.listeners.add(listener);return()=>entry.listeners.delete(listener);},getSelectionSnapshot:scope=>entryFor(scope)?.snapshot??empty,invalidate:()=>{advance();},capture:()=>{const token=Object.freeze({owner,generation:state.generation});captures.set(token,{state,generation:state.generation});return token;},isCurrent:token=>token?.owner===owner&&token.generation===state.generation};
}
