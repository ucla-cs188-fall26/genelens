import {analysisResultSource} from '../shared/analysis-run.js';
import {readOwnedWorkspaceRun,workspaceSourceReservation} from './owned-workspace-publication.js';
import {readOwnedRecoveredRunManifest} from './owned-recovered-run-manifest.js';
import {readOwnedHistoricalRun} from './owned-historical-workspace.js';
import {readOwnedPrivateRunManifest} from './owned-private-run-source.js';

const freeze=Object.freeze,sessions=new WeakMap();
const abort=()=>new DOMException('Original recorded inspection session retired.','AbortError');
const unavailable=()=>Object.assign(Error('Original native recorded session source is unavailable.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Recorded session accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

export async function prepareOwnedSavedRunSession(row,workspace,options={}){
 const descriptor=readOwnedWorkspaceRun(row,workspace,options.scope);if(!descriptor)throw unavailable();
 return prepareSession(descriptor,{...options,recovered:false});
}
export async function prepareOwnedRecoveredRunSession(manifest,result,options={}){
 const descriptor=readOwnedRecoveredRunManifest(manifest,result,options.scope);if(!descriptor||!descriptor.field)throw unavailable();
 return prepareSession(descriptor,{...options,recovered:true});
}
export async function prepareOwnedHistoricalRunSession(row,state,workspace,historyIndex,options={}){
 const descriptor=readOwnedHistoricalRun(row,state,workspace,historyIndex,options.scope);if(!descriptor)throw unavailable();
 return prepareSession(descriptor,{...options,readOnly:options.readOnly??true,recovered:false});
}
export async function prepareOwnedPrivateRunSession(manifest,result,options={}){
 const descriptor=readOwnedPrivateRunManifest(manifest,result,options.scope);if(!descriptor)throw unavailable();
 return prepareSession(descriptor,{...options,privateSource:true,recovered:false});
}

// Internal construction only: callers cannot register a DTO as a funded source.
async function prepareSession(descriptor,{scope,owner,isCurrent,signal,readOnly=false,recovered,privateSource=false}){
 if(typeof isCurrent!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original session owner and native signal required.');
 const controller=new AbortController();let source,ticket,pin,value,transferred=false;
 const stop=()=>{if(signal?.aborted||source?.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);stop();
 const current=()=>{if(controller.signal.aborted)return false;const ready=source?.isCurrent()===true&&isCurrent()===true&&!controller.signal.aborted&&source.isCurrent();if(!ready)controller.abort();return ready&&!controller.signal.aborted;},check=()=>{if(!current())throw abort();};
 try{
  source=await descriptor.acquire({signal:controller.signal});source.retirementSignal.addEventListener('abort',stop);stop();check();
  const shape=source.counts,original=workspaceSourceReservation(shape);
  // JSON escaping can expand a UTF-16 unit sixfold; pretty input adds indentation
  // at each original key/depth. Whole-session validation and store accounting
  // may stringify those strings again. All grants precede those allocations.
  const units=integer(6*shape.stringUnits+6*shape.totalOwnKeyUnits+64*shape.totalOwnKeys+128*(shape.objects+shape.arrays)+2*(shape.maxDepth+8)*shape.totalOwnKeys+4096),retainedBytes=integer(2*units+4096);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(16*units+6*original.reservation.transientBytes+8192),retainedBytes,rowSlots:integer(4*original.reservation.rowSlots+512),keySlots:integer(4*original.reservation.keySlots+128)}});await wait(ticket.ready,controller.signal);check();
  const detached=recovered||privateSource,row=detached?null:source.row,manifest=source.manifest,input=privateSource?source.resultInput??manifest?.inputs:recovered?manifest.inputs:row.input??manifest?.inputs,kind=privateSource?descriptor.kind:recovered?manifest.module:row.kind,resultInput=detached?input:descriptor.field==='researchRuns'&&readOnly?row.input??manifest?.inputs:manifest?.inputs??row.input;
  value={owner,recordId:detached?manifest?.id??null:row.id??manifest?.id??null,kind,input:JSON.stringify(input,null,recovered&&kind==='ancestry-classifier'?0:2),result:source.result,resultInput:resultInput??input,manifest:manifest??null,...(descriptor.field==='researchRuns'?{readIndex:0}:{source:analysisResultSource(manifest)})};
  JSON.stringify(value);if(value.source)freeze(value.source);freeze(value);check();
  pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:256,keySlots:0}});
  const record={value,scope,current,released:false};sessions.set(value,record);let publicationFinished=false;
  const completePublication=()=>{if(publicationFinished)return;publicationFinished=true;finish(ticket);};
  const release=()=>{if(record.released)return;record.released=true;sessions.delete(record.value);record.value=null;value=null;completePublication();pin.release();source.release();source.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);};
  // Keep construction scratch admitted until the ORIGINAL store publication
  // (including its soft-quota stringify/encode) has completed or was abandoned.
  transferred=true;return freeze({get value(){return record.released?null:record.value;},retirementSignal:controller.signal,isCurrent:()=>!record.released&&current(),completePublication,release});
 }finally{if(!transferred){value=null;pin?.release();finish(ticket);source?.release();source?.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);}}
}

export function isOwnedRecordedRunSession(value,scope){const record=value&&typeof value==='object'?sessions.get(value):null;return !!record&&!record.released&&record.scope.ledger===scope?.ledger&&record.scope.actorId===scope?.actorId&&record.scope.sessionToken===scope?.sessionToken&&record.current();}


