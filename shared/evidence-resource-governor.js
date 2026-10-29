import {createEvidenceResourceLedger} from './evidence-resource-ledger.js';

const governors=new WeakMap();
const fields=['readers','transientBytes','retainedBytes','rowSlots','keySlots'];
const abort=()=>new DOMException('Evidence aggregate owner retired.','AbortError');
function vector(value){
 if(!value||typeof value!=='object'||Reflect.ownKeys(value).length!==fields.length)throw TypeError('Exact resource vector required.');
 return Object.freeze(Object.fromEntries(fields.map(key=>{const d=Object.getOwnPropertyDescriptor(value,key);if(!d||!Object.hasOwn(d,'value')||!Number.isSafeInteger(d.value)||d.value<0)throw TypeError('Exact resource vector required.');return [key,d.value];})));
}

// App-lifetime capacity only. Parent keys/payload tokens are opaque objects:
// biological DTOs, source strings and actor/session authority stay in children.
export function createEvidenceResourceGovernor({capacity,foregroundReserve,structureReserve}={}){
 const sessionToken={};let disposed=false;
 const demands=new Set(),listeners=new Set();let snapshot=Object.freeze({blocked:false,epoch:0});
 const observe=listener=>{try{Promise.resolve(listener()).catch(()=>{});}catch{}};
 function publishDemand(){const blocked=!disposed&&demands.size>0;if(blocked===snapshot.blocked)return;snapshot=Object.freeze({blocked,epoch:Math.min(Number.MAX_SAFE_INTEGER,snapshot.epoch+1)});for(const listener of [...listeners])observe(listener);}
 const foregroundDemand=Object.freeze({getSnapshot:()=>snapshot,subscribe(listener){if(typeof listener!=='function')throw TypeError('Demand listener required.');if(!disposed)listeners.add(listener);observe(listener);return()=>listeners.delete(listener);}});
 const structureDemands=new Set(),structureListeners=new Set();let structureSnapshot=Object.freeze({blocked:false,epoch:0});
 function publishStructureDemand(){const blocked=!disposed&&structureDemands.size>0;if(blocked===structureSnapshot.blocked)return;structureSnapshot=Object.freeze({blocked,epoch:Math.min(Number.MAX_SAFE_INTEGER,structureSnapshot.epoch+1)});for(const listener of [...structureListeners])observe(listener);}
 const structureDemand=Object.freeze({getSnapshot:()=>structureSnapshot,subscribe(listener){if(typeof listener!=='function')throw TypeError('Demand listener required.');if(!disposed)structureListeners.add(listener);observe(listener);return()=>structureListeners.delete(listener);}});
 const ledger=createEvidenceResourceLedger({actorId:'internal-capacity',sessionToken,isCurrent:()=>!disposed,capacity,foregroundReserve,...(structureReserve===undefined?{}:{structureReserve})});
 const record={ledger,current:()=>!disposed,publishDemand,addDemand(){if(disposed)throw abort();const token={};demands.add(token);let released=false;return()=>{if(released)return;released=true;demands.delete(token);publishDemand();};}};
 record.publishStructureDemand=publishStructureDemand;record.addStructureDemand=()=>{if(disposed)throw abort();const token={};structureDemands.add(token);let released=false;return()=>{if(released)return;released=true;structureDemands.delete(token);publishStructureDemand();};};
 const governor=Object.freeze({foregroundDemand,structureDemand,diagnostics:()=>ledger.diagnostics(),dispose(){if(disposed)return;disposed=true;demands.clear();structureDemands.clear();publishDemand();publishStructureDemand();listeners.clear();structureListeners.clear();ledger.dispose();}});
 governors.set(governor,record);return governor;
}

export function createGovernedEvidenceResourceLedger({governor,actorId,sessionToken,isCurrent,capacity,foregroundReserve,structureReserve}={}){
 const parent=governors.get(governor);if(!parent)throw TypeError('Private evidence resource governor required.');
 if(!parent.current())throw abort();
 const local=createEvidenceResourceLedger({actorId,sessionToken,isCurrent,capacity,foregroundReserve,...(structureReserve===undefined?{}:{structureReserve})});
 const groups=new Map(),all=new Set(),pins=new Set(),payloadTokens=new WeakMap();let disposed=false;
 const current=()=>{try{return !disposed&&parent.current()&&isCurrent()===true;}catch{return false;}};
 function remove(group){if(groups.get(group.key)===group)groups.delete(group.key);}
 function finishUnspent(group){
  if(group.combined||group.unspentFinished)return;
  group.unspentFinished=true;remove(group);
  // No combined ready escaped, so no decoder could have started. Local may
  // already be admitted while the aggregate reservation was still queued.
  for(const sub of group.subscribers)sub.parent?.release();
  group.localHead?.finish();
  const parentStatus=group.parentHead?.snapshot().status;
  if(['admitted','retiring','released','finished'].includes(parentStatus))group.parentHead.finish();
 }
 function lastLocal(group){
  if(group.combined){remove(group);group.onLastRelease?.();}
  else finishUnspent(group);
 }
 function dispose(){
  if(disposed)return;disposed=true;let failure;
  for(const group of [...all])for(const sub of [...group.subscribers])try{release(sub);}catch(error){failure??=error;}
  for(const pin of [...pins])if(!physicalPins.has(pin))pin.release();
  local.dispose();groups.clear();if(failure)throw failure;
 }
 function assertCurrent(){if(!current()){dispose();throw abort();}}
 function release(sub){
  if(!sub.live)return;sub.live=false;const group=sub.group;group.subscribers.delete(sub);
  sub.releaseDemand?.();
  sub.reject(abort());
  // Retire local authority before parent release can synchronously wake another
  // session. The parent still owns any admitted balance until captured finish.
  try{sub.local.release();}finally{sub.parent?.release();}
  if(!group.subscribers.size){remove(group);if(!group.combined)finishUnspent(group);if(group.finished||group.unspentFinished)all.delete(group);}
 }
 function attachParent(sub){
  if(sub.parent||!sub.live||sub.local.snapshot().status!=='admitted')return;
  assertCurrent();const group=sub.group;
  sub.parent=parent.ledger.request({key:group.parentKey,subscriber:sub.parentSubscriber,priority:sub.priority,reservation:group.reservation,
   onLastRelease:()=>{if(!parent.current())dispose();}});
  group.parentHead??=sub.parent;
 }
 // Paired local/aggregate cleanup pins survive both child and parent disposal;
 // the captured consumer alone acknowledges physical cleanup by releasing.
 const physicalPins=new WeakSet();
 function retain(sub,{token,cost}={},physical=false){
  assertCurrent();const group=sub.group;
  if(!sub.live||!sub.granted||group.finished)throw Error('Combined admitted resource required for payload transfer.');
  const amount=vector(cost),localPin=physical?sub.local.retainPhysical({token,cost:amount}):sub.local.retain({token,cost:amount});let parentPin;
  try{
   let opaque=payloadTokens.get(token);if(!opaque){opaque=Object.freeze({});payloadTokens.set(token,opaque);}
   parentPin=physical?sub.parent.retainPhysical({token:opaque,cost:amount}):sub.parent.retain({token:opaque,cost:amount});
  }catch(error){localPin.release();throw error;}
  let released=false;const pin=Object.freeze({release(){if(released)return;released=true;pins.delete(pin);try{localPin.release();}finally{parentPin.release();}}});pins.add(pin);if(physical)physicalPins.add(pin);return pin;
 }
 function request({key,subscriber,priority,reservation,onLastRelease}={}){
  assertCurrent();if(onLastRelease!==undefined&&typeof onLastRelease!=='function')throw TypeError('Explicit cancellation callback required.');const amount=vector(reservation);let group=groups.get(key),fresh=false;
  if(!group){group={key,parentKey:parent.ledger.allocateResourceKey(),reservation:amount,onLastRelease,subscribers:new Set(),combined:false,finished:false,unspentFinished:false};fresh=true;}
  // Native local validation is still authoritative for issued keys, duplicate
  // subscribers, priority, vector conflicts and callback validation.
  const localTicket=local.request({key,subscriber,priority,reservation:amount,onLastRelease:()=>lastLocal(group)});
  if(fresh){groups.set(key,group);all.add(group);}
  group.localHead??=localTicket;
  let resolve,reject;const ready=new Promise((yes,no)=>{resolve=yes;reject=no;});ready.catch(()=>{});
  const sub={group,local:localTicket,parent:null,parentSubscriber:Object.freeze({}),priority,live:true,granted:false,resolve,reject,error:null};group.subscribers.add(sub);
  // Include local waiters before parent attachment. Retained-only envelopes and
  // refused requests are not live native foreground demand. Assign the captured
  // release before notification so synchronous owner disposal cannot leak it.
  if(priority==='foreground'&&amount.readers>0&&localTicket.snapshot().status!=='refused'){sub.releaseDemand=parent.addDemand();parent.publishDemand();}
  if(priority==='structure'&&amount.readers>0&&localTicket.snapshot().status!=='refused'){sub.releaseDemand=parent.addStructureDemand();parent.publishStructureDemand();}
  try{attachParent(sub);}catch(error){sub.error=error;reject(error);release(sub);}
  localTicket.ready.then(async()=>{
   if(!sub.live)throw abort();attachParent(sub);await sub.parent.ready;
   if(!sub.live||!current())throw abort();
   sub.granted=true;group.combined=true;resolve();
  }).catch(error=>{
   sub.error=error;reject(error);
   sub.releaseDemand?.();
   // Parent refusal/cancellation cannot leave an unspent local debit behind.
   // Keep the finite refused snapshot until the caller explicitly releases.
   if(!sub.granted){sub.local.release();if(!group.combined&&!group.subscribers.size)finishUnspent(group);}
  });
  return Object.freeze({ready,
   snapshot(){
    const own=sub.local.snapshot(),aggregate=sub.parent?.snapshot();
    if(!sub.live)return {...own,status:'released'};
    if(sub.error?.name==='ResourceLimitError'||own.status==='refused'||aggregate?.status==='refused')return {status:'refused',priority:aggregate?.priority??own.priority,reason:'Reservation exceeds explicit local or aggregate capacity.'};
    if(!sub.granted&&own.status!=='released')return {status:'waiting',priority:aggregate?.priority??own.priority,waitingFor:own.status==='waiting'?'local-capacity':aggregate?.status==='waiting'?'aggregate-capacity':'confirmation',reason:'Waiting for local and aggregate resource capacity.'};
    return own;
   },
   release:()=>release(sub),retain:options=>retain(sub,options),retainPhysical:options=>retain(sub,options,true),
   finish(){
    if(group.finished||group.unspentFinished)return;
    if(!group.combined)throw Error('Native finish requires combined ready admission.');
    group.finished=true;remove(group);
    for(const subscriber of group.subscribers)subscriber.releaseDemand?.();
    try{group.localHead.finish();}finally{group.parentHead.finish();}
    if(!group.subscribers.size)all.delete(group);
   }
  });
 }
 return Object.freeze({request,dispose,allocateResourceKey(){assertCurrent();return local.allocateResourceKey();},
  owns(scope){try{if(scope?.actorId!==actorId||scope?.sessionToken!==sessionToken)return false;if(!current()){dispose();return false;}return local.owns(scope);}catch{return false;}},
  diagnostics:()=>local.diagnostics()
 });
}
