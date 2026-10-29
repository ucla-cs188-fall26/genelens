import {readOwnedWorkspaceRunResult} from './owned-workspace-publication.js';
import {createRunSnapshotInspectionWork} from '../shared/run-snapshot-inspection.js';
import {readOwnedRecoveredRunManifest} from './owned-recovered-run-manifest.js';
import {readOwnedHistoricalRunResult} from './owned-historical-workspace.js';
import {readOwnedPrivateRunManifest} from './owned-private-run-source.js';
import {readOwnedRecordedSessionRun} from './owned-recorded-run-session.js';
import {readOwnedPrivateWorkingRunCopyResult} from './owned-private-working-run.js';

const freeze=Object.freeze,own=Object.getOwnPropertyDescriptor,keys=Reflect.ownKeys;
const abort=()=>new DOMException('Original run snapshot preparation retired.','AbortError');
const unavailable=()=>Object.assign(Error('Original native saved run source is unavailable. The existing inspection and draft are retained.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Original run geometry accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(status==='admitted'||status==='retiring')ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

/** Native source admission and cooperative original adapter row traversal.
 * Native clone/string primitives, whole panel-session, renderer/GPU allocations
 * and heap certification remain separate. No caller DTO can enter this producer. */
export async function prepareOwnedRunSnapshotInspection(manifest,result,workspace,options={}){
 const descriptor=readOwnedWorkspaceRunResult(manifest,result,workspace,options.scope);if(!descriptor)throw unavailable();
 return prepareSnapshot(descriptor,workspace.id,options);
}
export async function prepareOwnedRecoveredRunSnapshotInspection(manifest,result,workspaceId,options={}){
 const descriptor=readOwnedRecoveredRunManifest(manifest,result,options.scope);if(!descriptor||manifest.workspaceId!==workspaceId)throw unavailable();
 return prepareSnapshot(descriptor,workspaceId,options);
}
export async function prepareOwnedHistoricalRunSnapshotInspection(manifest,result,state,workspace,historyIndex,options={}){
 const descriptor=readOwnedHistoricalRunResult(manifest,result,state,workspace,historyIndex,options.scope);if(!descriptor)throw unavailable();
 return prepareSnapshot(descriptor,workspace.id,options);
}
export async function prepareOwnedPrivateRunSnapshotInspection(manifest,result,workspaceId,options={}){
 const descriptor=readOwnedPrivateRunManifest(manifest,result,options.scope);if(!descriptor||manifest.workspaceId!==workspaceId)throw unavailable();
 return prepareSnapshot(descriptor,workspaceId,options);
}
export async function prepareOwnedSessionRunSnapshotInspection(value,workspaceId,options={}){
 const descriptor=readOwnedRecordedSessionRun(value,options.scope);if(!descriptor||value.manifest?.workspaceId!==workspaceId)throw unavailable();
 return prepareSnapshot(descriptor,workspaceId,options);
}
export async function prepareOwnedPrivateWorkingRunSnapshotInspection(manifest,result,workspaceId,options={}){
 const descriptor=readOwnedPrivateWorkingRunCopyResult(manifest,result,options.scope);if(!descriptor||manifest.workspaceId!==workspaceId)throw unavailable();
 return prepareSnapshot(descriptor,workspaceId,options);
}
async function prepareSnapshot(descriptor,workspaceId,{scope,target,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 if(typeof isCurrent!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Original run owner and bounded census scheduler required.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native cancellation signal required.');
 const controller=new AbortController();let support,census,ticket,pin,inspection,work,transferred=false,steps=0;
 const stop=()=>{if(signal?.aborted||support?.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);stop();
 const current=()=>{if(controller.signal.aborted)return false;const ready=support?.isCurrent()===true&&isCurrent()===true&&!controller.signal.aborted&&support.isCurrent();if(!ready)controller.abort();return ready&&!controller.signal.aborted;};
 const check=()=>{if(!current()){controller.abort();throw abort();}};
 const step=async()=>{if(++steps>=workQuantum){steps=0;check();await wait(schedule(freeze({phase:'original-run-census'})),controller.signal);check();}};
 try{
  support=await descriptor.acquire({signal:controller.signal});support.retirementSignal.addEventListener('abort',stop);stop();check();
  // Selected native occurrence bounds pay for traversal stack and own-key arrays
  // BEFORE enumerating the exact row. No input stringify/copy precedes admission.
  const shape=support.counts;
  census=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(32*shape.totalOwnKeys+2*shape.totalOwnKeyUnits+256*shape.maxDepth+2048),retainedBytes:0,rowSlots:integer(4*shape.totalOwnKeys+8*shape.maxDepth+32),keySlots:integer(shape.totalOwnKeys+32)}});
  await wait(census.ready,controller.signal);check();
  let ownKeys=0,stringUnits=0,containers=0;const frames=[];for(const value of [support.manifest,support.result])if(value&&typeof value==='object'){containers++;frames.push({value,keys:keys(value),index:0});}
  while(frames.length){await step();check();const frame=frames.at(-1);if(frame.index===frame.keys.length){frames.pop();continue;}const key=frame.keys[frame.index++],field=own(frame.value,key);ownKeys=integer(ownKeys+1);if(typeof key==='string')stringUnits=integer(stringUnits+key.length);if(!field||!Object.hasOwn(field,'value'))throw unavailable();const value=field.value;if(typeof value==='string')stringUnits=integer(stringUnits+value.length);else if(value&&typeof value==='object'){containers=integer(containers+1);frames.push({value,keys:keys(value),index:0});}}
  check();
  // Existing adapters emit at most three feature wrappers per input occurrence
  // (primer amplicon + two sites), with shallow source aliases and fixed metadata.
  // Reserve their arrays/spreads, normalized/reversed strings and snapshot shell.
  const retainedBytes=integer(1024*ownKeys+16*stringUnits+16384),retainedRows=integer(64*ownKeys+8*containers+512);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(retainedBytes+32*stringUnits+256*ownKeys+8192),retainedBytes,rowSlots:integer(retainedRows+16*ownKeys+128),keySlots:integer(16*ownKeys+256)}});
  await wait(ticket.ready,controller.signal);check();
  work=createRunSnapshotInspectionWork({manifest:support.manifest,result:support.result},target,workspaceId,{workQuantum,isCurrent:current});
  for(;;){
   check();const next=work.next();
   if(next.done){inspection=next.value;work=null;break;}
   await wait(schedule(next.value),controller.signal);
  }
  check();
  if(inspection.status!=='available')throw Object.assign(Error(inspection.reason),{name:'UnpreparableInputError'});
  pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});check();
  let released=false;const output=freeze({get inspection(){return released?null:inspection;},isCurrent:()=>!released&&current(),release(){if(released)return;released=true;inspection=null;descriptor=null;target=null;const held=support;support=null;held.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);pin.release();held.release();}});
  transferred=true;return output;
 }finally{try{work?.return();}finally{work=null;finish(ticket);finish(census);if(!transferred){inspection=null;pin?.release();support?.release();support?.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);}}}
}


