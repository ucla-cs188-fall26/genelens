import {evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {EVIDENCE_PROGRESS_LIMITS,acquireEvidenceConstructionSupport} from '../shared/evidence-progress-wire.js';
import {createEvidencePayloadOwnership,createEvidenceCompositeOwnership,registerEvidencePayloadView} from './evidence-payload-ownership.js';
const abort=()=>new DOMException('Evidence subscriber retired.','AbortError');
const fields=['readers','transientBytes','retainedBytes','rowSlots','keySlots'];
const ownDescriptor=Object.getOwnPropertyDescriptor;
const immutable=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))immutable(child);Object.freeze(value);}return value;};

// Explicit opt-in only. No runtime capacity defaults, hook/cache activation or
// scientific DTO ownership fields. Each native task gets a ledger-issued key.
export function createEvidenceBudgetedReader({actorId,sessionToken,isCurrent,request,resourceLedger:ledger,resourcePolicy:policy}){
 const scope=Object.freeze({ledger,actorId,sessionToken});
 if(typeof ledger?.owns!=='function'||!ledger.owns(scope)||typeof ledger.allocateResourceKey!=='function'||!policy||!['foreground','structure','evidence'].includes(policy.priority))throw TypeError('Current captured ledger and explicit resource policy required.');
 const reservation={};
 if(!policy.reservation||Reflect.ownKeys(policy.reservation).length!==fields.length)throw TypeError('Exact resource reservation required.');
 for(const key of fields){const d=Object.getOwnPropertyDescriptor(policy.reservation,key);if(!d||!Object.hasOwn(d,'value')||!Number.isSafeInteger(d.value)||d.value<0)throw TypeError('Exact resource reservation required.');reservation[key]=d.value;}
 if(reservation.readers!==1)throw TypeError('One native stream requires one reader reservation.');
 Object.freeze(reservation);const priority=policy.priority;
 const resources=new Map(),leases=new Set();let disposed=false;
 const current=()=>{try{return !disposed&&ledger.owns(scope)&&isCurrent()===true;}catch{return false;}};
 const subCurrent=sub=>{try{return current()&&!sub.released&&!sub.signal?.aborted&&(!sub.isCurrent||sub.isCurrent()===true);}catch{return false;}};
 function notify(sub){for(const listener of [...sub.listeners])try{Promise.resolve(listener(sub.ticket.snapshot())).catch(()=>{});}catch{}}
 function dropBases(task){for(const owner of new Set([task.rootOwner,task.terminalOwner,task.incompleteOwner,task.qualifiedOwner]))owner?.release();task.rootOwner=null;task.terminalOwner=null;task.incompleteOwner=null;task.qualifiedOwner=null;task.qualifiedValue=null;task.incompleteError=null;task.root=null;}
 function removeTask(task){if(resources.get(task.key)===task)resources.delete(task.key);}
 function release(sub){
  if(sub.released)return;sub.released=true;sub.signal?.removeEventListener('abort',sub.abort);sub.task.subscribers.delete(sub);leases.delete(sub);
  sub.resultOwner?.release();sub.resultOwner=null;if(!sub.settled){sub.settled=true;sub.reject(abort());}notify(sub);sub.listeners.clear();
  if(!sub.task.subscribers.size){removeTask(sub.task);sub.ticket.release();dropBases(sub.task);}
 }
 function live(task){for(const sub of [...task.subscribers])if(!subCurrent(sub))release(sub);return current()&&resources.get(task.key)===task&&task.subscribers.size>0;}
 async function deliver(sub,task){
  if(!subCurrent(sub)){release(sub);return;}
  if(!task.rootOwner)throw Error('Validated evidence root has no payload ownership.');
  const observation=task.rootOwner.retain();
  try{const value=immutable({...task.root,id:sub.id});registerEvidencePayloadView(observation,value,{kind:'alias',base:task.root,id:sub.id},scope);await sub.onRoot?.(value,observation);if(!subCurrent(sub))release(sub);}
  catch(error){settle(sub,error);}finally{observation.release();}
 }
 function settle(sub,error,value,owner){
  if(sub.settled||sub.released)return;
  if(!subCurrent(sub)){release(sub);return;}
  let result;
  if(!error){try{result=immutable({...value,id:sub.id});registerEvidencePayloadView(owner,result,{kind:'alias',base:value,id:sub.id},scope);sub.resultOwner=owner.retain();}catch(failure){error=failure;}}
  sub.settled=true;sub.task.subscribers.delete(sub);
  if(error){sub.reject(error);release(sub);}else sub.resolve(result);
 }
 function retain(task,value,allocation,role){
  if(!Number.isSafeInteger(allocation?.frameBytes)||allocation.frameBytes<1||!Number.isSafeInteger(allocation.rows)||allocation.rows<0)throw Error('Validated evidence allocation required.');
  const pin=task.ticket.retain({token:value,cost:{readers:0,transientBytes:0,retainedBytes:2*allocation.frameBytes,rowSlots:allocation.rows,keySlots:0}});
  try{return createEvidencePayloadOwnership({pin,ledger,actorId,sessionToken,payload:value,allocation:{...allocation,kind:'wire',role}});}catch(error){pin.release();throw error;}
 }
 async function start(task,input,source){
  if(!live(task)){task.ticket.release();task.ticket.finish();return;}
  task.started=true;let pending,constructionSupport;
  if(ownDescriptor(policy,'preparationSupport')?.value===true)constructionSupport=await acquireEvidenceConstructionSupport({...scope,isCurrent:()=>live(task),priority,signal:task.controller.signal});
  if(!live(task)){constructionSupport?.release();task.ticket.release();task.ticket.finish();return;}
  try{pending=request({...input,intent:{...input.intent,id:source.catalogId},tile:{...input.tile},signal:task.controller.signal,isCurrent:()=>live(task),...(constructionSupport?{constructionSupport}:{}),
   onPage:async(page,allocation)=>{if(!live(task))throw abort();const owner=retain(task,immutable(page),allocation,'page');if(!task.rootOwner)task.rootOwner=owner;else owner.release();},
   onRoot:async page=>{if(!live(task))throw abort();task.root=immutable(page);registerEvidencePayloadView(task.rootOwner,task.root,{kind:'root',id:source.catalogId},scope);await Promise.all([...task.subscribers].map(sub=>deliver(sub,task)));if(!live(task))throw abort();},
   onValidatedTerminal:async(value,allocation)=>{if(!live(task))throw abort();task.terminalOwner?.release();task.terminalOwner=retain(task,immutable(value),allocation,'terminal');if(input.onValidatedObservation){const observation=task.terminalOwner.retain();try{await input.onValidatedObservation(value,observation);}finally{observation.release();}}},
   onValidatedIncomplete:async(error,allocation)=>{if(!live(task))throw abort();task.incompleteError=error;task.incompleteOwner?.release();task.incompleteOwner=retain(task,error,allocation,'incomplete');},
   onQualifiedResult:async(value,origin)=>{
    if(!live(task))throw abort();immutable(value);
    if(origin.kind==='complete'&&task.terminalOwner){registerEvidencePayloadView(task.terminalOwner,value,{kind:'terminal',id:source.catalogId},scope);task.qualifiedOwner=task.terminalOwner;}
    else if(origin.kind==='validated-incomplete'&&origin.error===task.incompleteError&&task.rootOwner&&task.incompleteOwner){
     const owner=createEvidenceCompositeOwnership([task.rootOwner,task.incompleteOwner],scope);
     try{registerEvidencePayloadView(owner,value,{kind:'incomplete',base:task.root,error:origin.error,id:source.catalogId},scope);task.qualifiedOwner=owner;}catch(error){owner.release();throw error;}
    }else throw Error('Evidence result lacks exact validated supporting producers.');
    task.qualifiedValue=value;
   },
   onReaderCleanup:receipt=>{task.cleanup=receipt;if(receipt.status==='confirmed')task.ticket.finish();for(const sub of task.subscribers)notify(sub);}
  });}catch(error){pending=Promise.reject(error);}
  Promise.resolve(pending).then(value=>{
   const owner=task.qualifiedValue===value?task.qualifiedOwner:null;
   const error=owner?null:Object.assign(Error('Evidence stream has no exact validated result; loaded observations remain partial.'),{name:'EvidenceResultQualificationError'});
   for(const sub of [...task.subscribers])settle(sub,error,value,owner);
  },error=>{for(const sub of [...task.subscribers])settle(sub,error);}).finally(()=>{constructionSupport?.release();removeTask(task);dropBases(task);task.ticket.release();}).catch(()=>{});
 }
 function acquire(input={}){
  if(Object.hasOwn(input,'dependencyContext'))throw TypeError('Transport dependency context is factory-owned.');
  if(Object.hasOwn(input,'dependency'))throw TypeError('Captured workspace context factory required.');
  if(!current())throw Error('Evidence factory is retired or disposed.');
  const {intent,assembly,chrom,tile,signal,isCurrent:subscriberCurrent,onRoot}=input,source=evidenceSourceIdentity({...intent,assembly});
  if(!source||typeof chrom!=='string'||!chrom||!Number.isSafeInteger(tile?.start)||!Number.isSafeInteger(tile?.end)||tile.start<0||tile.end<=tile.start||typeof intent.id!=='string'||!intent.id||signal!==undefined&&!(signal instanceof AbortSignal))throw Error('Exact evidence subscriber source/tile authority required.');
  const version=intent.sourceVersion&&intent.sourceVersion!=='not supplied'?intent.sourceVersion:null;
  const key=JSON.stringify([source,version,chrom,tile.start,tile.end,'biolens-evidence-progress/1',EVIDENCE_PROGRESS_LIMITS]);
  let task=resources.get(key);const shared=!!task;
  if(!task){task={key,controller:new AbortController(),subscribers:new Set(),root:null,rootOwner:null,terminalOwner:null,started:false};task.ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:task,priority,reservation,onLastRelease:()=>task.controller.abort()});resources.set(key,task);}
  let resolve,reject;const ready=new Promise((yes,no)=>{resolve=yes;reject=no;});ready.catch(()=>{});
  const sub={task,ticket:task.ticket,id:intent.id,signal,isCurrent:subscriberCurrent,onRoot,resolve,reject,listeners:new Set(),released:false,settled:false,resultOwner:null};sub.abort=()=>release(sub);task.subscribers.add(sub);leases.add(sub);signal?.addEventListener('abort',sub.abort,{once:true});
  if(!subCurrent(sub))release(sub);
  if(shared&&task.root&&!sub.released)void deliver(sub,task);
  const capturedInput={...input,intent:{...intent},tile:{...tile}};
  if(!shared)task.ticket.ready.then(()=>{for(const member of task.subscribers)notify(member);start(task,capturedInput,source);},error=>{for(const member of [...task.subscribers]){notify(member);settle(member,error);}removeTask(task);});
  return {ready,shared,release:()=>release(sub),snapshot:()=>sub.ticket.snapshot(),subscribeResource(listener){if(typeof listener!=='function')throw TypeError('Resource listener required.');if(sub.released)return ()=>{};sub.listeners.add(listener);notify(sub);return ()=>sub.listeners.delete(listener);},takeResultOwnership(){if(!subCurrent(sub)){release(sub);return null;}const owner=sub.resultOwner;sub.resultOwner=null;return owner;}};
 }
 return {acquire,dispose(){if(disposed)return;disposed=true;for(const sub of [...leases])release(sub);},diagnostics:()=>({resources:resources.size,subscribers:leases.size,disposed})};
}
