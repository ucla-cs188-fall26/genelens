import {createEvidenceBudgetedReader} from './evidence-budgeted-reader.js';
import {evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {EVIDENCE_PROGRESS_LIMITS,awaitEvidenceOwnership} from '../shared/evidence-progress-wire.js';
import {registerEvidencePayloadView} from './evidence-payload-ownership.js';
import {sameEvidenceDeliveryObservation} from './evidence-delivery-observation.js';
const abort=()=>new DOMException('Evidence dependency subscriber retired.','AbortError');
const immutable=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))immutable(child);Object.freeze(value);}return value;};
const currentOf=predicate=>{try{return predicate()===true;}catch{return false;}};

// One scientific task, independently accounted ordinary/contextual deliveries.
// The original reader remains each physical stream's decoder/ownership engine.
export function createEvidenceContextualReader(options){
 const {actorId,sessionToken,isCurrent,request,resourceLedger:ledger,resourcePolicy:policy,dependencyScope}=options;
 const workspaceId=dependencyScope?.workspaceId,readScope=dependencyScope?.isCurrent;
 if(typeof workspaceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(workspaceId)||typeof readScope!=='function'||!currentOf(readScope)||policy?.dependencyPriority!=='structure')throw TypeError('Captured current workspace context and structure policy required.');
 const scope={ledger,actorId,sessionToken},tasks=new Map(),leases=new Set();let disposed=false;
 const current=()=>!disposed&&ledger.owns(scope)&&currentOf(isCurrent);
 const physical={ordinary:createEvidenceBudgetedReader(options),selected:createEvidenceBudgetedReader({...options,isCurrent:()=>current()&&currentOf(readScope),resourcePolicy:{...policy,priority:'structure'},request:input=>request({...input,dependencyContext:Object.freeze({context:'selected-evidence',workspaceId})})})};
 const subCurrent=sub=>current()&&!sub.released&&!sub.signal?.aborted&&(!sub.readCurrent||currentOf(sub.readCurrent))&&(!sub.dependency||currentOf(readScope)&&currentOf(sub.dependency.isCurrent));
 const notify=sub=>{for(const listener of [...sub.listeners])try{Promise.resolve(listener(sub.delivery.lease.snapshot())).catch(()=>{});}catch{}};
 function retire(delivery){if(!delivery?.active)return;delivery.active=false;delivery.unsubscribe?.();delivery.controller.abort();delivery.lease?.release();delivery.rootOwner?.release();delivery.terminal?.ownership.release();delivery.rootOwner=null;delivery.terminal=null;}
 function drop(task){task.rootOwner?.release();task.rootOwner=null;for(const delivery of task.deliveries.values())retire(delivery);}
 function remove(task){if(tasks.get(task.key)===task)tasks.delete(task.key);}
 function release(sub){
  if(sub.released)return;sub.released=true;sub.callbackController.abort();sub.signal?.removeEventListener('abort',sub.abort);leases.delete(sub);sub.task.subscribers.delete(sub);sub.delivery?.members.delete(sub);sub.resultOwner?.release();sub.resultOwner=null;
  if(!sub.settled){sub.settled=true;sub.reject(abort());}if(sub.delivery)notify(sub);sub.listeners.clear();
  if(sub.delivery&&!sub.delivery.members.size)retire(sub.delivery);
  if(!sub.task.subscribers.size){remove(sub.task);drop(sub.task);}
 }
 function settle(sub,error,value,owner){
  if(sub.settled||sub.released)return;if(!subCurrent(sub)){release(sub);return;}
  let result;if(!error)try{result=immutable({...value,id:sub.id});registerEvidencePayloadView(owner,result,{kind:'alias',base:value,id:sub.id},scope);sub.resultOwner=owner.retain();}catch(failure){error=failure;}
  sub.settled=true;sub.task.subscribers.delete(sub);sub.delivery.members.delete(sub);
  if(error){sub.reject(error);release(sub);}else sub.resolve(result);
 }
 function fail(task,error){if(task.finished)return;task.finished=true;task.error=error;remove(task);for(const sub of [...task.subscribers])settle(sub,error);drop(task);}
 function conflict(task){const error=Object.assign(Error('Observed evidence deliveries conflict; no coherent result was adopted.'),{name:'EvidenceObservationConflictError'});fail(task,error);throw error;}
 function deliveryLive(delivery){for(const sub of [...delivery.members])if(!subCurrent(sub))release(sub);return current()&&delivery.active&&!delivery.task.finished&&delivery.members.size>0;}
 async function deliver(sub,task){
  if(!subCurrent(sub)){release(sub);return;}const owner=task.rootOwner.retain();
  try{const value=immutable({...task.root,id:sub.id});registerEvidencePayloadView(owner,value,{kind:'alias',base:task.root,id:sub.id},scope);await awaitEvidenceOwnership(sub.onRoot?.(value,owner),sub.callbackController.signal);if(!subCurrent(sub))release(sub);}catch(error){settle(sub,error);}finally{owner.release();}
 }
 async function observeRoot(delivery,data,ownership){
  if(!deliveryLive(delivery))throw abort();const task=delivery.task;delivery.rootOwner=ownership.retain();
  if(task.root){if(!sameEvidenceDeliveryObservation({left:{data:task.root,ownership:task.rootOwner},right:{data,ownership},scope,phase:'root'}))conflict(task);}
  else{task.root=data;task.rootOwner=ownership.retain();task.rootPromise=Promise.all([...task.subscribers].map(sub=>deliver(sub,task)));}
  await task.rootPromise;if(!deliveryLive(delivery))throw abort();
 }
 function observeTerminal(delivery,data,ownership){
  if(!deliveryLive(delivery))throw abort();
  for(const other of delivery.task.deliveries.values())if(other!==delivery&&other.terminal&&!sameEvidenceDeliveryObservation({left:other.terminal,right:{data,ownership},scope,phase:'terminal'}))conflict(delivery.task);
  delivery.terminal={data,ownership:ownership.retain()};
 }
 function start(task,kind){
  const delivery={task,kind,active:true,members:new Set(),controller:new AbortController(),lease:null};task.deliveries.set(kind,delivery);return delivery;
 }
 function attach(delivery){
  const task=delivery.task;
  try{
   delivery.lease=physical[delivery.kind].acquire({...task.input,signal:delivery.controller.signal,isCurrent:()=>deliveryLive(delivery),onRoot:(data,owner)=>observeRoot(delivery,data,owner),onValidatedObservation:(data,owner)=>observeTerminal(delivery,data,owner)});
   delivery.unsubscribe=delivery.lease.subscribeResource(()=>{for(const sub of [...delivery.members])notify(sub);});
   delivery.lease.ready.then(async value=>{
    const owner=delivery.lease.takeResultOwnership();if(!owner)throw abort();
    try{await task.rootPromise;if(!deliveryLive(delivery))return;task.finished=true;remove(task);for(const sub of [...task.subscribers])settle(sub,null,value,owner);drop(task);}finally{owner.release();}
   }).catch(error=>{
    if(task.finished)return;for(const sub of [...delivery.members])settle(sub,error);retire(delivery);if(!task.subscribers.size){task.finished=true;remove(task);drop(task);}
   });
  }catch(error){for(const sub of [...delivery.members])settle(sub,error);retire(delivery);if(!task.subscribers.size){task.finished=true;remove(task);drop(task);}}
 }
 function acquire(input={}){
  if(Object.hasOwn(input,'dependencyContext'))throw TypeError('Transport dependency context is factory-owned.');
  if(!current())throw abort();const {intent,assembly,chrom,tile,signal,isCurrent:readCurrent,onRoot,dependency}=input;
  const source=evidenceSourceIdentity({...intent,assembly});if(!source||typeof intent.id!=='string'||!intent.id||typeof chrom!=='string'||!chrom||!Number.isSafeInteger(tile?.start)||!Number.isSafeInteger(tile?.end)||tile.start<0||tile.end<=tile.start||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Exact evidence subscriber authority required.');
  if(Object.hasOwn(input,'dependency')&&(!dependency||dependency.context!=='selected-evidence'||!dependency.token||typeof dependency.token!=='object'||typeof dependency.isCurrent!=='function'||!currentOf(dependency.isCurrent)||!currentOf(readScope)))throw TypeError('Current captured selection context required.');
  const kind=dependency?'selected':'ordinary',version=intent.sourceVersion&&intent.sourceVersion!=='not supplied'?intent.sourceVersion:null,key=JSON.stringify([source,version,chrom,tile.start,tile.end,'biolens-evidence-progress/1',EVIDENCE_PROGRESS_LIMITS]);let task=tasks.get(key);const shared=!!task;
  if(!task){const {dependency:unused,onRoot:rootCallback,signal:outerSignal,isCurrent:outerCurrent,...native}=input;task={key,input:{...native,intent:{...intent,id:source.catalogId},tile:{...tile}},subscribers:new Set(),deliveries:new Map(),root:null,rootOwner:null,rootPromise:Promise.resolve(),finished:false};tasks.set(key,task);}
  let delivery=task.deliveries.get(kind);if(!delivery?.active)delivery=start(task,kind);
  let resolve,reject;const ready=new Promise((yes,no)=>{resolve=yes;reject=no;});ready.catch(()=>{});const sub={task,delivery,id:intent.id,signal,readCurrent,onRoot,callbackController:new AbortController(),dependency:dependency?{token:dependency.token,isCurrent:dependency.isCurrent}:null,resolve,reject,settled:false,released:false,resultOwner:null,listeners:new Set()};sub.abort=()=>release(sub);delivery.members.add(sub);task.subscribers.add(sub);leases.add(sub);signal?.addEventListener('abort',sub.abort,{once:true});
  if(!subCurrent(sub))release(sub);else{if(!delivery.lease)attach(delivery);if(task.root){task.rootPromise=Promise.all([task.rootPromise,deliver(sub,task)]);}}
  return {ready,shared,release:()=>release(sub),snapshot:()=>delivery.lease?.snapshot()??{status:'released',priority:kind==='selected'?'structure':policy.priority},subscribeResource(listener){if(typeof listener!=='function')throw TypeError('Resource listener required.');if(sub.released)return()=>{};sub.listeners.add(listener);notify(sub);return()=>sub.listeners.delete(listener);},takeResultOwnership(){if(!subCurrent(sub)){release(sub);return null;}const owner=sub.resultOwner;sub.resultOwner=null;return owner;}};
 }
 return {acquire,dispose(){if(disposed)return;disposed=true;for(const sub of [...leases])release(sub);for(const value of Object.values(physical))value.dispose();},diagnostics:()=>({resources:tasks.size,subscribers:leases.size,disposed})};
}
