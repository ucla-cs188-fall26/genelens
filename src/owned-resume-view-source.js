import {readOwnedCurrentWorkspaceDisplaySource,readOwnedNavigationActorPurpose} from './owned-workspace-publication.js';
import {readOwnedResumePresentation} from './owned-resume-presentation.js';
import {refineRunConstructionCounts} from './run-construction-bounds.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {releasablePayloadHandle} from '../shared/releasable-payload-handle.js';
const records=new WeakMap(),freeze=Object.freeze;
const abort=()=>new DOMException('Owned resume view retired.','AbortError');
const unavailable=()=>Object.assign(Error('Exact owned view sources required.'),{name:'UnpreparableInputError'});
const integer=n=>{if(!Number.isSafeInteger(n)||n<0)throw Object.assign(Error('Owned view accounting exceeds capacity.'),{name:'ResourceLimitError'});return n;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(value=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(value);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
function sumCounts(items){const out={};for(const counts of items)for(const [key,n] of Object.entries(counts))out[key]=key.startsWith('max')?Math.max(out[key]??0,n):integer((out[key]??0)+n);for(const key of ['objects','totalOwnKeys','maxOwnStringKeys'])out[key]=integer((out[key]??0)+4);out.maxDepth=integer(out.maxDepth+2);return freeze(out);}
// Actual immutable current body only; the accepted result is PRIVATE view
// metadata, never a renewed native/current-state certificate.
export function prepareOwnedWorkspaceViewBase(workspace,options={}){const descriptor=readOwnedCurrentWorkspaceDisplaySource(workspace,options.scope);workspace=null;return prepare(descriptor?[descriptor]:null,options,'workspace-view');}
export function prepareOwnedResumePresentationView(value,options={}){const descriptor=readOwnedResumePresentation(value,options.scope);value=null;return prepare(descriptor?[descriptor]:null,options,'resume-view');}
export function prepareOwnedResumeViewMerge(base,restored,options={}){const a=readOwnedResumeViewSource(base,options.scope),b=readOwnedResumeViewSource(restored,options.scope);base=null;restored=null;return prepare(a&&b&&['workspace-view','merged-view'].includes(a.kind)&&b.kind==='resume-view'?[a,b]:null,options,'merged-view');}
async function prepare(descriptors,{scope,signal,isCurrent,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={},kind){
 if(typeof isCurrent!=='function'||typeof schedule!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original view preparation owner required.');if(!descriptors)throw unavailable();
 const controller=new AbortController(),stop=()=>controller.abort();let sources=[],owner=null,ticket=null,pin=null,control=null,controlPin=null,view=null,transferred=false,pending=true,signals=[],bounds=null;
 signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
 const live=source=>source.isCurrent()===true||source.isPrepared?.()===true;
 const current=()=>{if(controller.signal.aborted)return false;let okay=false;try{okay=owner?.isCurrent()===true&&(!pending||isCurrent()===true)&&sources.every(source=>kind==='workspace-view'&&!pending||live(source));}catch{}if(!okay)stop();return okay&&!controller.signal.aborted;};
 const check=()=>{if(!current())throw abort();};
 const cleanup=()=>{view=null;descriptors=null;bounds=null;isCurrent=null;signal?.removeEventListener('abort',stop);for(const s of signals)s.removeEventListener('abort',stop);signals=[];const held=sources,heldOwner=owner,heldPin=pin,heldControl=controlPin;sources=[];owner=null;pin=null;controlPin=null;heldOwner?.retirementSignal.removeEventListener('abort',stop);heldPin?.release();for(const source of held)source.release();heldOwner?.release();heldControl?.release();};
 try{
  // Each typed acquire captures backing synchronously, before any wrapper or
  // payload grant waits. A failed sibling cancels the other queued captures.
  for(const d of descriptors)if(d.retirementSignal){d.retirementSignal.addEventListener('abort',stop,{once:true});signals.push(d.retirementSignal);if(d.retirementSignal.aborted)stop();}
  const captures=descriptors.map(d=>Promise.resolve(d.acquire({signal:controller.signal})).catch(error=>{stop();throw error;}));
  const settled=await Promise.allSettled(captures);sources=settled.filter(x=>x.status==='fulfilled').map(x=>x.value);const failed=settled.find(x=>x.status==='rejected');if(failed)throw failed.reason;
  const workspaceId=sources[0].workspaceId??sources[0].workspace?.id;if(typeof workspaceId!=='string'||sources.some(s=>(s.workspaceId??s.workspace?.id)!==workspaceId))throw unavailable();
  const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:8});control=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(control.ready,controller.signal);if(controller.signal.aborted||isCurrent()!==true||sources.some(s=>!live(s)))throw abort();controlPin=control.retainPhysical({token:freeze({}),cost:envelope.retainedCost});
  owner=readOwnedNavigationActorPurpose(scope,workspaceId);if(!owner)throw unavailable();owner.retirementSignal.addEventListener('abort',stop,{once:true});
  for(const s of sources){if(s.retirementSignal){s.retirementSignal.addEventListener('abort',stop,{once:true});signals.push(s.retirementSignal);}}check();
  // Current body identity is strict until the original view alias is captured.
  if(kind==='workspace-view'&&descriptors[0].isCurrent()!==true)throw abort();
  // Original object spread also enumerates character indices for JSON strings;
  // do not assume imported/legacy view values are plain objects.
  bounds=sumCounts(sources.map(s=>s.counts));if(kind==='merged-view'){const U=bounds.stringUnits;bounds=freeze({...bounds,bytes:integer(bounds.bytes+256*U),scalars:integer(bounds.scalars+U),stringUnits:integer(17*U),totalOwnKeys:integer(bounds.totalOwnKeys+U),totalOwnKeyUnits:integer(bounds.totalOwnKeyUnits+16*U),maxOwnStringKeys:integer(bounds.maxOwnStringKeys+U),maxOwnKeyUnits:integer(bounds.maxOwnKeyUnits+16*U)});}const K=bounds.totalOwnKeys,U=bounds.stringUnits,retainedBytes=integer(256*K+8*U+8192),retainedRows=integer(8*K+128);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(retainedBytes+128*K+4*U+4096),retainedBytes,rowSlots:retainedRows,keySlots:integer(K+64)}});await wait(ticket.ready,controller.signal);check();if(kind==='workspace-view'&&!descriptors[0].isCurrent())throw abort();
  if(kind==='workspace-view')view=sources[0].workspace.state.view;
  else if(kind==='resume-view'){const source=sources[0];if(!source.resumePolicy?.view||source.recovered?.status!=='resolved'||!source.saved?.view)throw unavailable();view=source.recovered.view;}
  else view=freeze({...sources[0].view,...sources[1].view});
  // The original shallow merge is unchanged, including all unknown children.
  // The first full-parent grant precedes spread and the accounting traversal.
  const counts=await refineRunConstructionCounts(view,bounds,{ledger:scope.ledger,signal:controller.signal,isCurrent:current,schedule,workQuantum});check();if(kind==='workspace-view'&&!descriptors[0].isCurrent())throw abort();
  pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});descriptors=null;pending=false;isCurrent=null;signal?.removeEventListener('abort',stop);
  if(kind==='workspace-view'){for(const s of signals)s.removeEventListener('abort',stop);signals=[];}
  const token=freeze({}),record={scope,kind,workspaceId,counts,controller,current,references:1,rootReleased:false,get view(){return view;},prepared:()=>kind!=='workspace-view'&&sources.some(s=>s.isPrepared?.()===true),drop(){if(--record.references)return;records.delete(token);cleanup();}};records.set(token,record);let released=false;
  const output=freeze({value:token,scope,kind,workspaceId,sourceQualified:false,origin:'PRIVATE-VIEW-METADATA',get view(){return released?null:view;},isCurrent:()=>!released&&current()&&!record.prepared(),isPrepared:()=>!released&&current()&&record.prepared(),retirementSignal:controller.signal,completePublication(){if(released||!current()||record.prepared())return false;released=true;record.drop();return true;},release(){if(released)return;released=true;record.rootReleased=true;stop();record.drop();}});transferred=true;return output;
 }finally{if(!transferred){stop();cleanup();}finish(ticket);finish(control);}
}
export function readOwnedResumeViewSource(value,scope){const record=value&&typeof value==='object'?records.get(value):null;value=null;if(!record||record.scope!==scope||record.rootReleased||!record.current())return null;
 return freeze({kind:record.kind,workspaceId:record.workspaceId,counts:record.counts,sourceQualified:false,retirementSignal:record.controller.signal,isCurrent:()=>record.current()&&!record.prepared(),isPrepared:()=>record.current()&&record.prepared(),async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('View consumer cancellation required.');if(signal?.aborted||!record.current())throw abort();record.references++;let ticket,pin;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:8});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(!record.current()||signal?.aborted)throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});let alive=true;return releasablePayloadHandle({view:record.view},{workspaceId:record.workspaceId,counts:record.counts,sourceQualified:false,retirementSignal:record.controller.signal,isPrepared:()=>alive&&record.current()&&record.prepared()},()=>record.current()&&!record.prepared(),()=>{alive=false;pin.release();record.drop();});}catch(error){pin?.release();record.drop();throw error;}finally{finish(ticket);}
 }});
}
