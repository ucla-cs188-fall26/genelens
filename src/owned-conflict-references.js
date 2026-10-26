import {CONFLICT_REFERENCE_PANEL,makeConflictResolutionReference,makeConflictResolutionReferences,readConflictResolutionReferences,conflictReferenceAcknowledged} from '../shared/conflict-resolution-reference.js';
const unavailable=reason=>Object.freeze({phase:'unconfirmed',reason});
/** Private strict-field adapter. No send/retry function or request body exists. */
export function createOwnedConflictReferences({store,workspaceId,userId,isCurrent,storage=()=>globalThis.localStorage}){
 if(typeof workspaceId!=='string'||!workspaceId||typeof userId!=='string'||!userId||typeof isCurrent!=='function'||!store.actorAvailable(userId))return null;
 const epoch=store.actorVersion(),owner=JSON.stringify([userId,workspaceId]),identity=Object.freeze({workspaceId,userId}),entry=store.acquire(owner,CONFLICT_REFERENCE_PANEL,'input',null);
 const owned=()=>store.actorAvailable(userId)&&store.actorVersion()===epoch&&entry.actor===userId&&entry.epoch===epoch;
 if(!owned())return null;
 const claims=new WeakMap();let parsedCache=null,initialFault=null,initialRaw=null,lastReceipt=store.receipt(entry),version=0;let inspectedRaw=null;
 try{const text=storage().getItem(entry.storageKey);inspectedRaw=typeof text==='string'&&text.length<=262144?text:null;if(text!==null){if(typeof text!=='string'||text.length>262144)initialFault='Original reference storage exceeds the existing field limit.';else{const wrapper=JSON.parse(text);if(wrapper?.version!==2||!Object.hasOwn(wrapper,'value')||JSON.stringify(wrapper.value)!==JSON.stringify(store.value(entry))){initialFault='Original reference storage is unrecognized and was not replaced.';initialRaw=text;}}}}catch{initialFault='Original reference storage cannot be read; no new resolution can be issued.';initialRaw=inspectedRaw;}
 if(!owned())return null;
 const current=()=>{try{return owned()&&isCurrent()===true&&owned();}catch{return false;}};
 function readAll(){if(!owned())return {status:'unavailable',reason:'This original-reference owner is no longer current.'};if(initialFault||entry.storageError)return {status:'unknown',reason:initialFault||'Original reference storage is unavailable.',raw:initialRaw};const receipt=store.receipt(entry),value=store.value(entry);if(parsedCache?.receipt===receipt&&parsedCache.value===value)return parsedCache.parsed;const parsed=readConflictResolutionReferences(value,identity);if(owned()&&store.receiptCurrent(receipt))parsedCache={receipt,value,parsed};return parsed;}
 function read(conflict){const parsed=readAll();if(parsed.status==='absent')return null;if(parsed.status!=='known')return unavailable(parsed.reason||'Original references are unrecognized; inspect or export them before another choice.');return parsed.record.originals.some(value=>value.conflictId===conflict?.id)?unavailable('The original resolution is retained with an unconfirmed outcome. Read saved status before another choice.'):null;}
 function storedExactly(record,receipt){
  if(!owned()||!store.receiptCurrent(receipt)||store.value(entry)!==record||!entry.saved||entry.storageError)return false;
  try{const text=storage().getItem(entry.storageKey);if(typeof text!=='string'||text.length>262144)return false;const wrapper=JSON.parse(text);return wrapper.version===2&&JSON.stringify(wrapper.value)===JSON.stringify(record)&&owned()&&store.receiptCurrent(receipt)&&store.value(entry)===record;}catch{return false;}
 }
 function retain(input){
  if(!current())return null;const parsed=readAll();if(!['absent','known'].includes(parsed.status))return null;
  let reference,record;try{reference=makeConflictResolutionReference(input);if(input.workspaceId!==workspaceId||input.actor!==userId)return null;const originals=parsed.record?.originals||[];if(originals.some(value=>value.conflictId===reference.conflictId))return null;record=makeConflictResolutionReferences(identity,[...originals,reference]);}catch{return null;}
  const before=store.value(entry),beforeReceipt=store.receipt(entry);if(!current()||!store.receiptCurrent(beforeReceipt)||store.value(entry)!==before)return null;
  let wrote=false,receipt;try{receipt=store.setWithReceipt(entry,value=>{if(!owned()||value!==before)return value;wrote=true;return record;});}catch{return null;}
  if(!wrote||!receipt)return null;const token=Object.freeze({});claims.set(token,{record,receipt,reference});
  if(!storedExactly(record,receipt)||!current()||!storedExactly(record,receipt)){abandon(token);return null;}return token;
 }
 function claimCurrent(token){const claim=claims.get(token);return !!claim&&storedExactly(claim.record,claim.receipt)&&current()&&storedExactly(claim.record,claim.receipt);}
 function abandon(token){
  const claim=claims.get(token);if(!claim||!owned()||!store.receiptCurrent(claim.receipt)||store.value(entry)!==claim.record)return false;
  const record=makeConflictResolutionReferences(identity,claim.record.originals.filter(value=>value.conflictId!==claim.reference.conflictId));let wrote=false;
  try{const receipt=store.setWithReceipt(entry,value=>{if(!owned()||value!==claim.record)return value;wrote=true;return record;});claims.delete(token);return wrote&&storedExactly(record,receipt);}catch{return false;}
 }
 function reconcile(work){
  if(!current())return false;const parsed=readAll();if(parsed.status!=='known')return false;const originals=parsed.record.originals.filter(reference=>!conflictReferenceAcknowledged(reference,identity,work));if(originals.length===parsed.record.originals.length)return false;
  const before=store.value(entry),beforeReceipt=store.receipt(entry),record=makeConflictResolutionReferences(identity,originals);if(!current()||!store.receiptCurrent(beforeReceipt)||store.value(entry)!==before)return false;let wrote=false;
  try{const receipt=store.setWithReceipt(entry,value=>{if(!owned()||value!==before)return value;wrote=true;return record;});return wrote&&storedExactly(record,receipt)&&current()&&storedExactly(record,receipt);}catch{return false;}
 }
 function exportOriginal(){
  if(!current())return {status:'unavailable'};const receipt=store.receipt(entry);
  try{const text=storage().getItem(entry.storageKey);if(typeof text!=='string'||text.length>262144)return {status:'unavailable'};if(initialRaw!==null?text!==initialRaw:JSON.stringify(JSON.parse(text).value)!==JSON.stringify(store.value(entry)))return {status:'stale'};if(!current()||!store.receiptCurrent(receipt))return {status:'stale'};return {status:'ready',text};}catch{return {status:'unavailable'};}
 }
 return Object.freeze({read,readAll,retain,claimCurrent,claimOwned(token){const claim=claims.get(token);return !!claim&&owned()&&store.receiptCurrent(claim.receipt)&&store.value(entry)===claim.record&&entry.saved&&!entry.storageError;},abandon,reconcile,exportOriginal,isCurrent:current,subscribe(listener){if(!owned())return()=>{};const stop=store.subscribe(entry,listener),actorStop=store.subscribeActor(listener);return()=>{stop();actorStop();};},getSnapshot(){const next=owned()?store.receipt(entry):null;if(next!==lastReceipt){lastReceipt=next;version++;}return version;}});
}
