import {fetchEvidenceProgress} from './evidence-progress-client.js';
import {evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {EVIDENCE_PROGRESS_LIMITS} from '../shared/evidence-progress-wire.js';
import {createEvidenceBudgetedReader} from './evidence-budgeted-reader.js';
import {createEvidenceContextualReader} from './evidence-contextual-reader.js';
const abort=()=>new DOMException('Evidence subscriber retired.','AbortError');
const immutable=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))immutable(child);Object.freeze(value);}return value;};
const protocol=JSON.stringify(['biolens-evidence-progress/1',EVIDENCE_PROGRESS_LIMITS]);

// Explicit actor/session lifetime; no account-private process/module singleton.
// This shares acquisition only, NOT an aggregate payload/reader budget.
export function createEvidenceSharedReader({actorId,sessionToken,isCurrent=()=>true,request=fetchEvidenceProgress,resourceLedger,resourcePolicy,dependencyScope}={}){
 if(typeof actorId!=='string'||!actorId||!sessionToken||typeof sessionToken!=='object'||typeof request!=='function'||typeof isCurrent!=='function')throw Error('Explicit evidence actor/session authority required.');
 if(dependencyScope!==undefined||resourcePolicy?.dependencyPriority!==undefined)return createEvidenceContextualReader({actorId,sessionToken,isCurrent,request,resourceLedger,resourcePolicy,dependencyScope});
 if(resourceLedger!==undefined||resourcePolicy!==undefined)return createEvidenceBudgetedReader({actorId,sessionToken,isCurrent,request,resourceLedger,resourcePolicy});
 const resources=new Map();let disposed=false;
 const current=()=>{try{return !disposed&&isCurrent()===true;}catch{return false;}};
 const subCurrent=sub=>{try{return current()&&!sub.done&&!sub.signal?.aborted&&(!sub.isCurrent||sub.isCurrent()===true);}catch{return false;}};
 function remove(sub,error,value){
  if(sub.done)return;sub.done=true;sub.signal?.removeEventListener('abort',sub.abort);sub.task.subscribers.delete(sub);
  if(error)sub.reject(error);else sub.resolve({...value,id:sub.id});
  if(!sub.task.subscribers.size){if(resources.get(sub.task.key)===sub.task)resources.delete(sub.task.key);sub.task.controller.abort();}
 }
 const release=sub=>remove(sub,abort());
 async function deliver(sub,page){
  if(!subCurrent(sub)){release(sub);return;}
  try{await sub.onRoot?.({...page,id:sub.id});if(!subCurrent(sub))release(sub);}
  catch(error){remove(sub,error);}
 }
 function acquire(input={}){
  if(Object.hasOwn(input,'dependencyContext'))throw TypeError('Transport dependency context is factory-owned.');
  if(Object.hasOwn(input,'dependency'))throw TypeError('Captured governed workspace context required.');
  const {intent,assembly,chrom,tile,signal,isCurrent:subscriberCurrent,onRoot}=input;
  if(!current())throw Error('Evidence factory is retired or disposed.');
  const source=evidenceSourceIdentity({...intent,assembly});
  if(!source||typeof chrom!=='string'||!chrom||!Number.isSafeInteger(tile?.start)||!Number.isSafeInteger(tile?.end)||tile.start<0||tile.end<=tile.start||typeof intent.id!=='string'||!intent.id||signal!==undefined&&!(signal instanceof AbortSignal))throw Error('Exact evidence subscriber source/tile authority required.');
  const version=intent.sourceVersion&&intent.sourceVersion!=='not supplied'?intent.sourceVersion:null;
  const key=JSON.stringify([source,version,chrom,tile.start,tile.end,protocol]);
  let task=resources.get(key);const shared=!!task;
  if(!task){task={key,controller:new AbortController(),subscribers:new Set(),root:null};resources.set(key,task);}
  let resolve,reject;const ready=new Promise((yes,no)=>{resolve=yes;reject=no;});ready.catch(()=>{});
  const sub={task,id:intent.id,signal,isCurrent:subscriberCurrent,onRoot,resolve,reject,done:false};sub.abort=()=>release(sub);task.subscribers.add(sub);signal?.addEventListener('abort',sub.abort,{once:true});
  if(!subCurrent(sub))release(sub);
  if(shared&&task.root&&!sub.done)void deliver(sub,task.root);
  if(!shared&&task.subscribers.size){
   const live=()=>{for(const member of [...task.subscribers])if(!subCurrent(member))release(member);return current()&&resources.get(key)===task&&task.subscribers.size>0;};
   let pending;
   try{pending=request({intent:{...intent,id:source.catalogId},assembly,chrom,tile:{...tile},signal:task.controller.signal,isCurrent:live,onRoot:async page=>{if(!live())throw abort();task.root=immutable(page);await Promise.all([...task.subscribers].map(member=>deliver(member,task.root)));if(!live())throw abort();}});}catch(error){pending=Promise.reject(error);}
   Promise.resolve(pending).then(value=>{for(const member of [...task.subscribers])remove(member,subCurrent(member)?null:abort(),value);},error=>{for(const member of [...task.subscribers])remove(member,subCurrent(member)?error:abort());});
  }
  return {ready,shared,release:()=>release(sub)};
 }
 return {acquire,dispose(){if(disposed)return;disposed=true;for(const task of [...resources.values()])for(const sub of [...task.subscribers])release(sub);},diagnostics:()=>({resources:resources.size,subscribers:[...resources.values()].reduce((n,task)=>n+task.subscribers.size,0),disposed})};
}
