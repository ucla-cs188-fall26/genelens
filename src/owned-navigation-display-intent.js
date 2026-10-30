import {estimateTranscriptEnumeration} from './owned-transcript-catalogue-preparation.js';
import {readOwnedOriginalNavigationIntent} from './workspace-navigation.js';
import {applyAction} from '../shared/model.js';
import {browsingState} from '../shared/browsing.js';
import {createProjectionWorkScope,projectionWorkControl} from '../shared/projection-work.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {releasablePayloadHandle} from '../shared/releasable-payload-handle.js';
import {readOwnedWorkspaceNavigationContinuation,readOwnedNavigationActorPurpose,readOwnedCurrentNavigationBodySource} from './owned-workspace-publication.js';
const intents=new WeakMap(),locations=new WeakMap(),displayOrigins=new WeakMap(),freeze=Object.freeze;
// Historical constructor identity only: no body, census, read or currentness
// grant survives retirement through this data-free provenance lookup.
export function hasOwnedNavigationDisplayOrigin(value,scope){return !!scope&&displayOrigins.get(value)===scope;}
const abort=()=>new DOMException('Original navigation display retired.','AbortError');
const unavailable=()=>Object.assign(Error('Actual original navigation controller intent required.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Navigation display accounting exceeds capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

/** Internal original-controller constructor, not a request/state DTO registrar.
 * No generation advance, POST or React publication occurs here. A consumer must
 * hold its own ACK reference BEFORE eventual actual preview publication. */
export async function prepareOwnedNavigationDisplayIntent(value,{scope,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 if(signal!==undefined&&!(signal instanceof AbortSignal)||typeof schedule!=='function')throw TypeError('Navigation display cancellation/scheduler required.');
 let descriptor=readOwnedOriginalNavigationIntent(value,scope);value=null;if(!descriptor)throw unavailable();
 const controller=new AbortController(),kind=descriptor.kind,origin='NAVIGATION-DISPLAY',parentOrigin=descriptor.origin,generation=descriptor.generation,workspaceId=descriptor.workspaceId;let nextGeneration;
 try{nextGeneration=integer(kind==='load-preview'?generation:generation+1);}catch(error){descriptor.release();descriptor=null;throw error;}
 let ownerCurrent=descriptor.isCurrent,generationCurrent=descriptor.isGenerationCurrent,commitIntent=descriptor.commit,releaseIntent=descriptor.release,intentSignal=descriptor.retirementSignal,request=descriptor.request,source=null,ticket=null,censusTicket=null,pin=null,payload=null,state=null,previewState=null,active=false,transferred=false;
 const stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});intentSignal.addEventListener('abort',stop,{once:true});if(signal?.aborted||intentSignal.aborted)stop();
 const current=()=>{if(controller.signal.aborted)return false;let ready=false;try{ready=(active||ownerCurrent())&&source?.isCurrent()===true&&generationCurrent(active?nextGeneration:generation)&&(active||ownerCurrent());}catch{}if(!ready)stop();return ready&&!controller.signal.aborted;};
 const check=()=>{if(!current())throw abort();};
 const cleanup=()=>{state=null;previewState=null;payload=null;request=null;descriptor=null;ownerCurrent=null;generationCurrent=null;commitIntent=null;signal?.removeEventListener('abort',stop);intentSignal?.removeEventListener('abort',stop);intentSignal=null;const releaseControl=releaseIntent;releaseIntent=null;releaseControl?.();const heldSource=source,heldPin=pin;source=null;pin=null;heldSource?.retirementSignal.removeEventListener('abort',stop);heldPin?.release();heldSource?.release();};
 try{
  // Original parent ref is captured synchronously inside acquire before its
  // wrapper grant waits. Only the actual owner supplies generation authority.
  source=await descriptor.acquire({signal:controller.signal});descriptor=null;source.retirementSignal.addEventListener('abort',stop,{once:true});check();
  const counts=source.counts,K=counts.totalOwnKeys,U=counts.stringUnits,N=integer([request.genome,request.chrom,request.start,request.end].reduce((sum,item)=>sum+(typeof item==='string'?item.length:0),0));
  let retainedBytes=integer(512*K+16*U+32*N+16384),retainedRows=integer(32*K+512),scratchKeys=K;
  // browse/view and working-clear copy headers; the immutable scientific graph
  // remains physically held by source. load-preview still runs the original
  // full structuredClone reducer and deliberately keeps its full-graph price.
  if(kind!=='load-preview'){
   const view=source.workspace.state.view,textKeys=typeof view==='string'?view.length:0,bound=integer(Math.max(counts.maxOwnStringKeys,textKeys)+128),units=integer(Math.max(counts.maxOwnKeyUnits,textKeys*String(textKeys).length)+2048);
   censusTicket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:estimateTranscriptEnumeration({maxOwnStringKeys:bound,maxOwnKeyUnits:units,maxOwnSymbols:0})});await wait(censusTicket.ready,controller.signal);check();
   const censusControl=projectionWorkControl(createProjectionWorkScope({workQuantum,isCurrent:current}));
   const own=async value=>{let keys=Reflect.ownKeys(Object(value)),keyUnits=0;try{for(const key of keys){keyUnits=integer(keyUnits+(typeof key==='string'?key.length:0));const marker=censusControl.step('navigation-header-census');if(marker)await wait(schedule(marker),controller.signal);}return {keys:keys.length,units:keyUnits};}finally{keys=null;}};
   const header=await own(source.workspace.state),viewHeader=kind==='working-clear'?{keys:0,units:0}:await own(view),annotations=Array.isArray(source.workspace.state.annotations)?source.workspace.state.annotations.length:0;
   // Three state spreads (including the temporary view reducer), two view
   // shells, reference-annotation filtering, and fixed payload/location/control.
   scratchKeys=integer(3*header.keys+2*viewHeader.keys+2*annotations+128);
   const copiedKeyUnits=integer(3*header.units+2*viewHeader.units);
   retainedBytes=integer(512*scratchKeys+16*copiedKeyUnits+32*N+16384);retainedRows=integer(4*scratchKeys+512);
   finish(censusTicket);censusTicket=null;check();
  }
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(retainedBytes+256*scratchKeys+16*N+8192),retainedBytes,rowSlots:integer(retainedRows+(kind==='load-preview'?16:4)*scratchKeys+128),keySlots:integer(scratchKeys+128)}});await wait(ticket.ready,controller.signal);check();
  // Exact original navigate normalization/default view. FrameGene uses only
  // its ORIGINAL fixed literal; no arbitrary viewPatch metadata is whitelisted.
  payload={genome:request.genome,chrom:request.chrom,start:Math.max(0,Math.floor(request.start)),end:Math.max(Math.floor(request.start)+1,Math.ceil(request.end)),view:{center:(request.start+request.end)/2,span:Math.max(72,request.end-request.start),sceneLevel:request.end-request.start>=5e6?'chromosome':'sequence',camera:null}};
  if(kind==='frame-gene-browse')payload.view={center:(request.start+request.end)/2,span:Math.max(72,(request.end-request.start)*1.2),sceneLevel:'sequence',camera:null,geneView:true};
  if(kind==='working-clear'){payload=null;previewState={...source.workspace.state,browseLocation:null};}else if(kind==='load-preview'){payload={genome:request.genome,chrom:request.chrom,start:Math.max(0,Math.round(request.start)),sequence:'',tracks:[],source:'UCSC',view:{center:(request.start+request.end)/2,span:request.span,sceneLevel:request.span>=5e6?'chromosome':'sequence',camera:null}};previewState=applyAction(source.workspace.state,{type:'load',payload});}else previewState=applyAction(source.workspace.state,{type:'browse',payload});state=browsingState(previewState);check();
  let pending=[state,previewState,payload];const control=projectionWorkControl(createProjectionWorkScope({workQuantum,isCurrent:current}));try{while(pending.length){check();const item=pending.pop();if(!item||typeof item!=='object'||Object.isFrozen(item))continue;const marker=control.step('navigation-display-freeze');if(marker)await wait(schedule(marker),controller.signal);for(const key of Object.keys(item)){pending.push(item[key]);const next=control.step('navigation-display-freeze');if(next)await wait(schedule(next),controller.signal);}freeze(item);}}finally{pending=null;}
  check();pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});
  const bounds=freeze({...counts,bytes:integer(counts.bytes+16*N+16384),objects:integer(counts.objects+16),arrays:integer(counts.arrays+16),scalars:integer(counts.scalars+128),stringUnits:integer(counts.stringUnits+4*N+2048),totalOwnKeys:integer(counts.totalOwnKeys+256),totalOwnKeyUnits:integer(counts.totalOwnKeyUnits+2048),maxOwnStringKeys:integer(counts.maxOwnStringKeys+128),maxOwnKeyUnits:integer(counts.maxOwnKeyUnits+2048),maxDepth:integer(counts.maxDepth+4)}),token=freeze({});
  const record={scope,kind,origin,parentOrigin,workspaceId,counts:bounds,controller,current,get source(){return source;},get state(){return state;},get location(){return previewState?.browseLocation;},get active(){return active;},references:1,locationValue:null,locationHold:null,rootReleased:false,drop(){if(--record.references)return;intents.delete(token);const locationHold=record.locationHold;record.locationHold=null;record.locationValue=null;locationHold?.drop();cleanup();}};intents.set(token,record);displayOrigins.set(token,scope);let released=false;
  const output=freeze({value:token,scope,kind,origin,parentOrigin,sourceQualified:false,generation,nextGeneration,get payload(){return released?null:payload;},get state(){return released?null:state;},get previewState(){return released?null:previewState;},retire:stop,retirementSignal:controller.signal,isPrepared:()=>!released&&!active&&current(),isCurrent:()=>!released&&active&&current(),activate(actualGeneration){if(released||active||controller.signal.aborted||actualGeneration!==nextGeneration)return false;let ready=false;try{ready=ownerCurrent()&&source?.isCurrent()===true&&generationCurrent(nextGeneration)&&ownerCurrent();}catch{}if(!ready)return false;if(!commitIntent(token)){stop();return false;}intentSignal?.removeEventListener('abort',stop);intentSignal=null;ownerCurrent=null;commitIntent=null;active=true;return current();},completePublication(){if(released||!active||!current())return false;released=true;record.drop();return true;},release(){if(released)return;released=true;record.rootReleased=true;stop();record.drop();}});transferred=true;return output;
 }finally{descriptor=null;if(!transferred){stop();cleanup();}finish(censusTicket);finish(ticket);}
}
export function readOwnedNavigationDisplayIntent(value,scope){
 return readDisplay(value,scope,false);
}
export function readOwnedPreparedNavigationDisplay(value,scope){return readDisplay(value,scope,true);}
function readDisplay(value,scope,prepared){
 const record=value&&typeof value==='object'?intents.get(value):null;value=null;if(!record||record.scope!==scope||record.rootReleased||!record.current()||(!prepared&&!record.active))return null;
 const admissible=()=>!record.rootReleased&&record.current(),current=()=>record.active&&admissible(),pending=()=>!record.active&&admissible();
 return freeze({origin:record.origin,kind:record.kind,sourceQualified:false,counts:record.counts,retirementSignal:record.controller.signal,isCurrent:current,isPrepared:pending,async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Navigation consumer cancellation signal required.');if(signal?.aborted||!(prepared?admissible():current()))throw abort();record.references++;let ticket,pin;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(signal?.aborted||!(prepared?admissible():current()))throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});let childLive=true;return releasablePayloadHandle({state:record.state},{workspaceId:record.workspaceId,historyIndex:null,counts:record.counts,retirementSignal:record.controller.signal,isPrepared:()=>childLive&&pending()},current,()=>{childLive=false;pin.release();record.drop();});}catch(error){pin?.release();record.drop();throw error;}finally{finish(ticket);}
 }});
}
export function readOwnedNavigationParent(value,workspace,scope){
 const record=value&&typeof value==='object'?intents.get(value):null;value=null;if(!record||record.scope!==scope||record.rootReleased||!record.active||!record.current())return null;
 return readOwnedWorkspaceNavigationContinuation(workspace,scope,record.source);
}
// Exact normalized location from the ORIGINAL browse reducer. Its independent
// actor/workspace purpose survives later generations, as original localBrowse
// intent does. It never certifies a captured whole state as the latest state.
export async function prepareOwnedNavigationLocation(value,{scope,signal}={}){
 const parent=value&&typeof value==='object'?intents.get(value):null;value=null;
 if(!parent||parent.scope!==scope||parent.rootReleased||!parent.current())throw unavailable();
 parent.references++;let ticket,pin,authority,input=null,location=null,transferred=false;
 try{
  input=parent.location;const N=integer((typeof input?.genome==='string'?input.genome.length:0)+(typeof input?.chrom==='string'?input.chrom.length:0)),envelope=estimateEvidenceEnvelope({intentUnits:N,aliasCount:8});
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,parent.controller.signal]):parent.controller.signal);
  if(!parent.current()||signal?.aborted)throw abort();authority=readOwnedNavigationActorPurpose(scope,parent.workspaceId);if(!authority?.isCurrent())throw abort();
  // Existing frozen four-field object, independently charged BEFORE its old
  // containing family's debit can be released. No clone or dropped metadata.
  location=input;pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});const token=freeze({}),controller=new AbortController();let released=false;
  const current=()=>{if(controller.signal.aborted)return false;if(authority?.isCurrent()!==true)controller.abort();return !controller.signal.aborted;};
  const counts=freeze(input===null?{bytes:4,objects:0,arrays:0,scalars:1,stringUnits:0,totalOwnKeys:0,totalOwnKeyUnits:0,maxOwnStringKeys:0,maxOwnKeyUnits:0,maxDepth:0}:{bytes:integer(6*N+256),objects:1,arrays:0,scalars:4,stringUnits:integer(N+19),totalOwnKeys:4,totalOwnKeyUnits:19,maxOwnStringKeys:4,maxOwnKeyUnits:19,maxDepth:1});
  const record={scope,workspaceId:parent.workspaceId,controller,current,counts,references:1,get location(){return location;},drop(){if(--record.references)return;locations.delete(token);location=null;const heldPin=pin,heldAuthority=authority;pin=null;authority=null;heldPin.release();heldAuthority.release();}};locations.set(token,record);if(!parent.locationHold){record.references++;parent.locationHold=record;parent.locationValue=token;}
  const output=freeze({value:token,scope,workspaceId:record.workspaceId,get location(){return released?null:location;},retirementSignal:controller.signal,isCurrent:()=>!released&&current(),release(){if(released)return;released=true;record.drop();}});transferred=true;return output;
 }finally{input=null;if(!transferred){location=null;pin?.release();authority?.release();}parent.drop();finish(ticket);}
}
export function readOwnedNavigationLocation(value,scope){
 const token=value,record=value&&typeof value==='object'?locations.get(value):null;value=null;if(!record||record.scope!==scope||!record.current())return null;
 return freeze({value:token,counts:record.counts,workspaceId:record.workspaceId,retirementSignal:record.controller.signal,isCurrent:record.current,async acquire({signal}={}){
  if(signal?.aborted||!record.current())throw abort();record.references++;let ticket,pin;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(!record.current()||signal?.aborted)throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});return releasablePayloadHandle({location:record.location},{workspaceId:record.workspaceId,counts:record.counts,retirementSignal:record.controller.signal},record.current,()=>{pin.release();record.drop();});}catch(error){pin?.release();record.drop();throw error;}finally{finish(ticket);}
 }});
}

// The original owner ACK stores its actual native browseLocation (which can be
// null or contain unknown fields), rather than reusing request coordinates.
// Keep its whole original physical parent until the selected location ACK.
export async function prepareOwnedCurrentWorkspaceNavigationLocation(workspace,{scope,signal}={}){
 let descriptor=readOwnedCurrentNavigationBodySource(workspace,scope);workspace=null;if(!descriptor)throw unavailable();let source=null,ticket,pin,location=null,transferred=false;
 try{source=await descriptor.acquire({signal});descriptor=null;const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:8});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,source.retirementSignal]):source.retirementSignal);if(!source.isCurrent()||signal?.aborted)throw abort();location=source.workspace.state.browseLocation||null;pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});const token=freeze({}),controller=new AbortController(),workspaceId=source.workspace.id;let released=false;
 const current=()=>{if(controller.signal.aborted)return false;if(source?.isCurrent()!==true)controller.abort();return !controller.signal.aborted;};
 const record={scope,workspaceId,controller,current,counts:source.counts,references:1,get location(){return location;},drop(){if(--record.references)return;locations.delete(token);location=null;const held=source,heldPin=pin;source=null;pin=null;heldPin.release();held.release();}};locations.set(token,record);
 const output=freeze({value:token,scope,workspaceId,get location(){return released?null:location;},retirementSignal:controller.signal,isCurrent:()=>!released&&current(),release(){if(released)return;released=true;record.drop();}});transferred=true;return output;
 }finally{descriptor=null;if(!transferred){location=null;pin?.release();source?.release();}finish(ticket);}
}

export function readOwnedNavigationDisplayLocation(value,scope){
 const record=value&&typeof value==='object'?intents.get(value):null;value=null;if(!record||record.scope!==scope||record.rootReleased||!record.active||!record.current()||!record.locationValue)return null;
 const descriptor=readOwnedNavigationLocation(record.locationValue,scope);return descriptor?freeze({value:record.locationValue,descriptor}):null;
}
