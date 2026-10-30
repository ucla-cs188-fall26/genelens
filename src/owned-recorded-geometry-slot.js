import {prepareOwnedRecordedDisplayDerivatives,retainOwnedRecordedDisplayDerivative,readOwnedRecordedDisplayDerivative} from './owned-recorded-live-derivatives.js';
const freeze=Object.freeze;
const abort=()=>new DOMException('Recorded geometry owner retired.','AbortError');
const unavailable=()=>Object.assign(Error('Exact original recorded geometry required.'),{name:'UnpreparableInputError'});

// Success transfers the initial producer root. Failure leaves it caller-owned.
// Both renderer metadata holds exist before publish; capture never constructs a
// biological DTO or borrows an unfunded array. Actual cleanup ACKs are separate
// from permission retirement, including published-but-never-presented updates.
export async function prepareOwnedRecordedGeometrySlot(initial,session,display,{scope,isCurrent,signal}={}){
 if(typeof isCurrent!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original geometry owner required.');
 if(!readOwnedRecordedDisplayDerivative(initial,session,display,scope))throw unavailable();
 const controller=new AbortController(),records=new Map(),listeners=new Set();let active=null,pending=null,closed=false,published=false;
 const ownerCurrent=()=>!closed&&!controller.signal.aborted&&isCurrent?.()===true;
 function notify(){let failure;for(const listener of [...listeners])try{listener();}catch(error){failure??=error;}if(failure)throw failure;}
 function dropIfClear(record){if(record.root||record.slots.app.hold||record.slots.scene.hold||record.extra.app.size||record.extra.scene.size||record.preparing.app.size||record.preparing.scene.size)return;records.delete(record.receipt);record.display=null;}
 function consumerLease(record,slot,kind,extra=false){
  return freeze({get layers(){return slot.hold?.layers??null;},get proposal(){return slot.hold?.proposal??null;},retirementSignal:slot.hold.retirementSignal,isCurrent:()=>record.phase==='published'&&ownerCurrent()&&slot.hold?.isCurrent()===true,release(){if(slot.status==='cleared')return;slot.status='cleared';const held=slot.hold;slot.hold=null;if(extra&&record.extra[kind].get(slot.owner)===slot)record.extra[kind].delete(slot.owner);held?.release();dropIfClear(record);}});
 }
 function capture(receipt,kind,consumerOwner){
  if(!['app','scene'].includes(kind)||typeof consumerOwner!=='symbol')throw TypeError('Exact geometry surface and consumer identity required.');
  const record=records.get(receipt);if(record!==active||record?.phase!=='published'||!ownerCurrent()||!record.root?.isCurrent())return null;
  const extra=record.extra[kind].get(consumerOwner);if(extra?.hold?.isCurrent())return extra.lease;
  const slot=record.slots[kind];if(!slot.hold?.isCurrent())return null;if(slot.status==='presented')return slot.owner===consumerOwner?slot.lease:null;if(slot.status!=='unclaimed')return null;slot.owner=consumerOwner;slot.status='presented';return slot.lease;
 }
 function clear(record,kind){const slot=record.slots[kind];if(slot.status!=='unclaimed')return;slot.status='cleared';const held=slot.hold;slot.hold=null;held?.release();dropIfClear(record);}
 function retireRecord(record){
  if(record.phase==='retired')return;
  const wasPrepared=record.phase==='prepared';record.phase='retired';record.unsubscribe?.();record.unsubscribe=null;record.display=null;
  const root=record.root,producer=record.producer;record.root=null;record.producer=null;root?.release();producer?.release();
  // Prepared values have never been exposed by read/snapshot. Published queued
  // values need the same explicit surface ACK as presented values.
  if(wasPrepared){clear(record,'app');clear(record,'scene');}dropIfClear(record);
 }
 function close(){
  if(closed)return;closed=true;controller.abort();pending?.abort();pending=null;
  for(const record of records.values())retireRecord(record);active=null;session=null;isCurrent=null;
  signal?.removeEventListener('abort',close);signal=null;try{notify();}finally{listeners.clear();}
 }
 signal?.addEventListener('abort',close,{once:true});if(signal?.aborted)close();
 async function makeRecord(producer,token,requestSignal){
  const construction=new AbortController(),combined=AbortSignal.any([controller.signal,construction.signal,...(requestSignal?[requestSignal]:[])]);
  const captures=Array.from({length:3},()=>retainOwnedRecordedDisplayDerivative(producer,session,token,{scope,signal:combined}).catch(error=>{construction.abort();throw error;}));
  const settled=await Promise.allSettled(captures),holds=settled.map(result=>result.status==='fulfilled'?result.value:null);
  try{
   const failed=settled.find(result=>result.status==='rejected');if(failed)throw failed.reason;
   if(!ownerCurrent()||combined.aborted||holds.some(hold=>!hold.isCurrent()))throw abort();
   const record={receipt:freeze({}),display:token,root:holds[0],producer:null,phase:'prepared',slots:{app:{hold:holds[1],status:'unclaimed'},scene:{hold:holds[2],status:'unclaimed'}},extra:{app:new Map(),scene:new Map()},preparing:{app:new Map(),scene:new Map()},unsubscribe:null,view:null};
   for(const kind of ['app','scene']){
    const slot=record.slots[kind];slot.lease=consumerLease(record,slot,kind);
   }
   record.view=freeze({get layers(){return record.root?.layers??null;},get proposal(){return record.root?.proposal??null;}});
   const retired=()=>{retireRecord(record);notify();};producer.retirementSignal.addEventListener('abort',retired,{once:true});record.unsubscribe=()=>producer.retirementSignal.removeEventListener('abort',retired);
   records.set(record.receipt,record);return record;
  }catch(error){for(const hold of holds)hold?.release();throw error;}
 }
 let seed;
 try{
  if(!ownerCurrent())throw abort();seed=await makeRecord(initial,display);if(!ownerCurrent()||seed.phase!=='prepared'||!seed.root?.isCurrent())throw abort();
  const api=freeze({
   subscribe(listener){if(typeof listener!=='function')throw TypeError('Geometry subscriber required.');if(closed)return()=>{};listeners.add(listener);return()=>listeners.delete(listener);},
   snapshot(){return active?.phase==='published'&&ownerCurrent()&&active.root?.isCurrent()?active.receipt:null;},
   read(receipt){const record=records.get(receipt);return record===active&&record?.phase==='published'&&ownerCurrent()&&record.root?.isCurrent()?record.view:null;},
   publish(){if(published||!ownerCurrent()||seed.phase!=='prepared'||!seed.root?.isCurrent())return false;published=true;seed.phase='published';active=seed;notify();return true;},
   capture,
   prepareCapture(receipt,kind,consumerOwner,{signal:consumerSignal}={}){
    if(consumerSignal!==undefined&&!(consumerSignal instanceof AbortSignal))return Promise.reject(TypeError('Geometry consumer cancellation required.'));
    if(consumerSignal?.aborted)return Promise.reject(abort());
    let existing;try{existing=capture(receipt,kind,consumerOwner);}catch(error){return Promise.reject(error);}if(existing)return Promise.resolve(existing);
    const record=records.get(receipt);if(record!==active||record?.phase!=='published'||!ownerCurrent()||!record.producer?.isCurrent())return Promise.reject(abort());
    const preparing=record.preparing[kind],previous=preparing.get(consumerOwner);if(previous)return previous.promise;
    const entry={promise:null,resolve:null,reject:null};entry.promise=new Promise((resolve,reject)=>{entry.resolve=resolve;entry.reject=reject;});preparing.set(consumerOwner,entry);
    const combined=consumerSignal?AbortSignal.any([controller.signal,consumerSignal]):controller.signal;
    (async()=>{
     let hold=null;
     try{
      hold=await retainOwnedRecordedDisplayDerivative(record.producer,session,record.display,{scope,signal:combined});
      if(combined.aborted||record!==active||record.phase!=='published'||!ownerCurrent()||!hold.isCurrent())throw abort();
      const slot={owner:consumerOwner,hold,status:'presented',lease:null};slot.lease=consumerLease(record,slot,kind,true);record.extra[kind].set(consumerOwner,slot);hold=null;entry.resolve(slot.lease);
     }catch(error){hold?.release();entry.reject(error);}
     finally{if(preparing.get(consumerOwner)===entry)preparing.delete(consumerOwner);dropIfClear(record);entry.resolve=null;entry.reject=null;}
    })();
    return entry.promise;
   },
   acknowledge(receipt,kind){if(!['app','scene'].includes(kind))throw TypeError('Exact geometry surface required.');const latest=active?.phase==='published'&&ownerCurrent()&&active.root?.isCurrent()?active.receipt:null;if(receipt!==latest)return false;for(const record of records.values())if(record.receipt!==receipt&&record.phase!=='prepared')clear(record,kind);return true;},
   acknowledgeUnmount(kind){if(!['app','scene'].includes(kind))throw TypeError('Exact geometry surface required.');if(!closed)return false;for(const record of records.values())if(record.phase!=='prepared')clear(record,kind);return true;},
   async refresh(value,token,{signal:refreshSignal}={}){
    if(refreshSignal!==undefined&&!(refreshSignal instanceof AbortSignal))throw TypeError('Geometry refresh cancellation required.');
    if(!published||!ownerCurrent()||value!==session)throw unavailable();
    if(active?.display===token&&active.phase==='published'&&active.root?.isCurrent())return active.receipt;
    pending?.abort();const request=new AbortController();pending=request;const combined=AbortSignal.any([controller.signal,request.signal]);let producer=null,next=null,committed=false;
    const cancel=()=>{if(!committed)request.abort();};refreshSignal?.addEventListener('abort',cancel,{once:true});if(refreshSignal?.aborted)cancel();
    try{
     producer=await prepareOwnedRecordedDisplayDerivatives(value,token,{scope,signal:combined,isCurrent:()=>ownerCurrent()&&(committed||pending===request)});
     next=await makeRecord(producer,token,combined);if(!ownerCurrent()||pending!==request||combined.aborted||next.phase!=='prepared')throw abort();
     next.producer=producer;producer=null;const previous=active;next.phase='published';active=next;committed=true;pending=null;if(previous)retireRecord(previous);notify();return next.receipt;
    }finally{refreshSignal?.removeEventListener('abort',cancel);if(pending===request)pending=null;if(!committed&&next)retireRecord(next);producer?.release();}
   },retire:close,
  });
  seed.producer=initial;initial=null;display=null;return api;
 }catch(error){if(seed)retireRecord(seed);close();throw error;}
}
