import {releasablePayloadHandle} from '../shared/releasable-payload-handle.js';
import {runConstructionFrame,runConstructionField,finishRunConstructionFrame,refineRunConstructionCounts} from './run-construction-bounds.js';
import {applyAction} from '../shared/model.js';
import {readOwnedWorkspaceHistorySource,readOwnedPrivateWorkspaceHistorySource,readOwnedCurrentNavigationBodySource,workspaceSourceReservation} from './owned-workspace-publication.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';

const histories=new WeakMap(),freeze=Object.freeze,own=Object.getOwnPropertyDescriptor,keys=Reflect.ownKeys;
const abort=()=>new DOMException('Original historical source retired.','AbortError');
const unavailable=origin=>Object.assign(Error(origin==='private-working-history'?'Original private working-view historical source is unavailable.':'Original native historical source is unavailable.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Historical source accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

/** Typed original history constructor, NOT a registrar for caller replay DTOs.
 * Scheduling bounds event traversal/freezing, not one huge original reducer
 * clone, renderer/GPU allocation or the current App's separate history display. */
export async function prepareOwnedHistoricalWorkspace(workspace,historyIndex,options={}){
 return prepareHistoricalWorkspace(workspace,historyIndex,options,readOwnedWorkspaceHistorySource,'native-history');
}
export async function prepareOwnedPrivateHistoricalWorkspace(workspace,historyIndex,options={}){
 return prepareHistoricalWorkspace(workspace,historyIndex,options,readOwnedPrivateWorkspaceHistorySource,'private-working-history');
}
export async function prepareOwnedPrivateCurrentHistoricalWorkspace(workspace,historyIndex,options={}){
 return prepareHistoricalWorkspace(workspace,historyIndex,options,readOwnedCurrentNavigationBodySource,'private-current-history');
}
// Both typed origins run the SAME original reducer/freezer and policy vector.
// Only the actual native or PRIVATE input constructor supplies provenance.
async function prepareHistoricalWorkspace(workspace,historyIndex,{scope,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={},readSource,origin){
 if(!Number.isSafeInteger(historyIndex)||historyIndex<0||typeof isCurrent!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Exact original historical prefix and bounded owner required.');
 const descriptor=readSource(workspace,scope);if(!descriptor)throw unavailable(origin);
 const events=workspace&&own(workspace,'events')?.value,initial=workspace&&own(workspace,'initial')?.value;
 if(!Array.isArray(events)||historyIndex>events.length||!initial||typeof initial!=='object')throw unavailable(origin);
 const controller=new AbortController();let source,ticket,pin,state,transferred=false,steps=0;
 const stop=()=>{if(signal?.aborted||source?.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);stop();
 const current=()=>{if(controller.signal.aborted)return false;const ready=source?.isCurrent()===true&&isCurrent()===true&&!controller.signal.aborted&&source.isCurrent();if(!ready)controller.abort();return ready&&!controller.signal.aborted;},check=()=>{if(!current())throw abort();};
 const step=async phase=>{if(++steps>=workQuantum){steps=0;check();await wait(schedule(freeze({phase})),controller.signal);check();}};
 try{
  source=await descriptor.acquire({signal:controller.signal});source.retirementSignal.addEventListener('abort',stop);stop();check();
  const original=workspaceSourceReservation(source.counts),retainedBytes=integer(4*original.retained.retainedBytes+8192),rowSlots=integer(4*original.retained.rowSlots+128);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(6*original.reservation.transientBytes+8192),retainedBytes,rowSlots:integer(rowSlots+4*original.reservation.rowSlots),keySlots:integer(4*original.reservation.keySlots+128)}});await wait(ticket.ready,controller.signal);check();
  // Exact original replay semantics and event order; no ID-based reconstruction,
  // live-DNA substitution, event omission or alternate scientific reducer.
  state=structuredClone(initial);
  for(let index=0;index<historyIndex;index++){await step('original-history-replay');check();state=applyAction(state,events[index]);check();}
  const runs=new WeakMap(),manifests=new WeakMap(),analyses=own(state,'analyses')?.value,research=own(state,'researchRuns')?.value,frames=[runConstructionFrame(state,keys(state))];
  while(frames.length){await step('original-history-freeze');check();const frame=frames.at(-1);if(frame.index===frame.keys.length){const counts=finishRunConstructionFrame(frame);if(frame.member){runs.set(frame.value,freeze({...frame.member,counts}));const manifest=frame.member.manifest;if(manifest&&typeof manifest==='object')manifests.set(manifest,manifests.has(manifest)?null:frame.value);}freeze(frame.value);frames.pop();continue;}const key=frame.keys[frame.index++],value=own(frame.value,key)?.value;runConstructionField(frame,key,value);if(value&&typeof value==='object'){let member;if(Array.isArray(frame.value)&&(frame.value===analyses||frame.value===research)&&typeof key==='string'&&Number.isSafeInteger(Number(key))&&String(Number(key))===key&&Number(key)>=0&&Number(key)<frame.value.length)member={field:frame.value===analyses?'analyses':'researchRuns',index:Number(key),manifest:own(value,'manifest')?.value,result:own(value,'result')?.value};frames.push(runConstructionFrame(value,keys(value),frame,member));}}
  check();pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots,keySlots:0}});
  const counts=freeze({...source.counts,bytes:integer(4*source.counts.bytes+8192),objects:integer(4*source.counts.objects+128),arrays:integer(4*source.counts.arrays+128),scalars:integer(4*source.counts.scalars+128),stringUnits:integer(4*source.counts.stringUnits+4096),totalOwnKeys:integer(4*source.counts.totalOwnKeys+128),totalOwnKeyUnits:integer(4*source.counts.totalOwnKeyUnits+4096),maxOwnStringKeys:integer(4*source.counts.maxOwnStringKeys+128),maxOwnKeyUnits:integer(4*source.counts.maxOwnKeyUnits+4096),maxDepth:integer(source.counts.maxDepth+8)});
  const record={origin,workspace,historyIndex,scope,state,source,counts,runs,manifests,current,controller,schedule,workQuantum,released:false,references:1,drop(){if(--record.references)return;record.released=true;histories.delete(record.state);record.state=null;record.workspace=null;record.source=null;state=null;workspace=null;const held=source;source=null;held.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);pin.release();held.release();}};histories.set(state,record);let rootReleased=false;
  transferred=true;return freeze({origin,get state(){return rootReleased?null:record.state;},historyIndex,counts,retirementSignal:controller.signal,isCurrent:()=>!rootReleased&&!record.released&&current(),release(){if(rootReleased)return;rootReleased=true;record.drop();}});
 }finally{finish(ticket);if(!transferred){state=null;pin?.release();source?.release();source?.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);}}
}

export function readOwnedHistoricalRun(row,state,workspace,historyIndex,scope){
 const record=state&&typeof state==='object'?histories.get(state):null,proof=row&&typeof row==='object'?record?.runs.get(row):null;
 if(!record||!proof||record.released||record.workspace!==workspace||record.historyIndex!==historyIndex||record.scope.ledger!==scope?.ledger||record.scope.actorId!==scope?.actorId||record.scope.sessionToken!==scope?.sessionToken||!record.current())return null;
 const rows=own(state,proof.field)?.value,current=()=>!record.released&&record.current()&&Array.isArray(rows)&&own(state,proof.field)?.value===rows&&own(rows,String(proof.index))?.value===row&&own(row,'manifest')?.value===proof.manifest&&own(row,'result')?.value===proof.result;
 if(!current())return null;
 return freeze({origin:record.origin,field:proof.field,counts:proof.counts,async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native historical cancellation signal required.');if(!current())throw abort();record.references++;let ticket,pin;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(!current()||signal?.aborted)throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});const counts=await refineRunConstructionCounts(row,proof.counts,{ledger:scope.ledger,signal:signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal,isCurrent:current,schedule:record.schedule,workQuantum:record.workQuantum});return releasablePayloadHandle({row,manifest:proof.manifest,result:proof.result},{counts,retirementSignal:record.controller.signal},current,()=>{pin.release();record.drop();});}catch(error){pin?.release();record.drop();throw error;}finally{finish(ticket);}
 }});
}
export function readOwnedHistoricalRunResult(manifest,result,state,workspace,historyIndex,scope){const record=state&&typeof state==='object'?histories.get(state):null,row=manifest&&typeof manifest==='object'?record?.manifests.get(manifest):null;if(!row||own(row,'result')?.value!==result)return null;return readOwnedHistoricalRun(row,state,workspace,historyIndex,scope);}

// Historical display state is the actual admitted original replay. Its original
// purpose survives same-workspace head appends; it is never canonical live DNA.
export function readOwnedHistoricalWorkspaceStateSource(state,workspace,historyIndex,scope){
 const record=state&&typeof state==='object'?histories.get(state):null;
 if(!record||record.released||record.state!==state||record.workspace!==workspace||record.historyIndex!==historyIndex||record.scope!==scope||!record.current())return null;
 state=null;workspace=null;
 const current=()=>!record.released&&record.state!==null&&record.historyIndex===historyIndex&&record.current();
 return freeze({origin:record.origin,kind:'historical-display-state',sourceQualified:false,counts:record.counts,retirementSignal:record.controller.signal,isCurrent:current,async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Historical display cancellation signal required.');if(signal?.aborted||!current())throw abort();record.references++;let ticket,pin;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(signal?.aborted||!current())throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});return releasablePayloadHandle({state:record.state},{workspaceId:record.workspace.id,historyIndex,counts:record.counts,retirementSignal:record.controller.signal},current,()=>{pin.release();record.drop();});}catch(error){pin?.release();record.drop();throw error;}finally{finish(ticket);}
 }});
}

