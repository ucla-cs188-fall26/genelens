import {readOwnedOriginalNavigationIntent} from './workspace-navigation.js';
import {applyAction} from '../shared/model.js';
import {browsingState} from '../shared/browsing.js';
import {createProjectionWorkScope,projectionWorkControl} from '../shared/projection-work.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {releasablePayloadHandle} from '../shared/releasable-payload-handle.js';
import {readOwnedWorkspaceNavigationContinuation} from './owned-workspace-publication.js';
const intents=new WeakMap(),freeze=Object.freeze;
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
 try{nextGeneration=integer(generation+1);}catch(error){descriptor.release();descriptor=null;throw error;}
 let ownerCurrent=descriptor.isCurrent,generationCurrent=descriptor.isGenerationCurrent,commitIntent=descriptor.commit,releaseIntent=descriptor.release,intentSignal=descriptor.retirementSignal,request=descriptor.request,source=null,ticket=null,pin=null,payload=null,state=null,previewState=null,active=false,transferred=false;
 const stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});intentSignal.addEventListener('abort',stop,{once:true});if(signal?.aborted||intentSignal.aborted)stop();
 const current=()=>{if(controller.signal.aborted)return false;let ready=false;try{ready=(active||ownerCurrent())&&source?.isCurrent()===true&&generationCurrent(active?nextGeneration:generation)&&(active||ownerCurrent());}catch{}if(!ready)stop();return ready&&!controller.signal.aborted;};
 const check=()=>{if(!current())throw abort();};
 const cleanup=()=>{state=null;previewState=null;payload=null;request=null;descriptor=null;ownerCurrent=null;generationCurrent=null;commitIntent=null;signal?.removeEventListener('abort',stop);intentSignal?.removeEventListener('abort',stop);intentSignal=null;const releaseControl=releaseIntent;releaseIntent=null;releaseControl?.();const heldSource=source,heldPin=pin;source=null;pin=null;heldSource?.retirementSignal.removeEventListener('abort',stop);heldPin?.release();heldSource?.release();};
 try{
  // Original parent ref is captured synchronously inside acquire before its
  // wrapper grant waits. Only the actual owner supplies generation authority.
  source=await descriptor.acquire({signal:controller.signal});descriptor=null;source.retirementSignal.addEventListener('abort',stop,{once:true});check();
  const counts=source.counts,K=counts.totalOwnKeys,U=counts.stringUnits,N=integer([request.genome,request.chrom,request.start,request.end].reduce((sum,item)=>sum+(typeof item==='string'?item.length:0),0)),retainedBytes=integer(512*K+16*U+32*N+16384),retainedRows=integer(32*K+512);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(retainedBytes+256*K+16*N+8192),retainedBytes,rowSlots:integer(retainedRows+16*K+128),keySlots:integer(K+128)}});await wait(ticket.ready,controller.signal);check();
  // Exact original navigate normalization/default view. FrameGene uses only
  // its ORIGINAL fixed literal; no arbitrary viewPatch metadata is whitelisted.
  payload={genome:request.genome,chrom:request.chrom,start:Math.max(0,Math.floor(request.start)),end:Math.max(Math.floor(request.start)+1,Math.ceil(request.end)),view:{center:(request.start+request.end)/2,span:Math.max(72,request.end-request.start),sceneLevel:request.end-request.start>=5e6?'chromosome':'sequence',camera:null}};
  if(kind==='frame-gene-browse')payload.view={center:(request.start+request.end)/2,span:Math.max(72,(request.end-request.start)*1.2),sceneLevel:'sequence',camera:null,geneView:true};
  previewState=applyAction(source.workspace.state,{type:'browse',payload});state=browsingState(previewState);check();
  let pending=[state,previewState,payload];const control=projectionWorkControl(createProjectionWorkScope({workQuantum,isCurrent:current}));try{while(pending.length){check();const item=pending.pop();if(!item||typeof item!=='object'||Object.isFrozen(item))continue;const marker=control.step('navigation-display-freeze');if(marker)await wait(schedule(marker),controller.signal);for(const key of Object.keys(item)){pending.push(item[key]);const next=control.step('navigation-display-freeze');if(next)await wait(schedule(next),controller.signal);}freeze(item);}}finally{pending=null;}
  check();pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});
  const bounds=freeze({...counts,bytes:integer(counts.bytes+16*N+16384),objects:integer(counts.objects+16),arrays:integer(counts.arrays+16),scalars:integer(counts.scalars+128),stringUnits:integer(counts.stringUnits+4*N+2048),totalOwnKeys:integer(counts.totalOwnKeys+256),totalOwnKeyUnits:integer(counts.totalOwnKeyUnits+2048),maxOwnStringKeys:integer(counts.maxOwnStringKeys+128),maxOwnKeyUnits:integer(counts.maxOwnKeyUnits+2048),maxDepth:integer(counts.maxDepth+4)}),token=freeze({});
  const record={scope,kind,origin,parentOrigin,workspaceId,counts:bounds,controller,current,get source(){return source;},get state(){return state;},get active(){return active;},references:1,rootReleased:false,drop(){if(--record.references)return;intents.delete(token);cleanup();}};intents.set(token,record);let released=false;
  const output=freeze({value:token,kind,origin,parentOrigin,sourceQualified:false,generation,nextGeneration,get payload(){return released?null:payload;},get state(){return released?null:state;},get previewState(){return released?null:previewState;},retire:stop,retirementSignal:controller.signal,isPrepared:()=>!released&&!active&&current(),isCurrent:()=>!released&&active&&current(),activate(actualGeneration){if(released||active||controller.signal.aborted||actualGeneration!==nextGeneration)return false;let ready=false;try{ready=ownerCurrent()&&source?.isCurrent()===true&&generationCurrent(nextGeneration)&&ownerCurrent();}catch{}if(!ready)return false;if(!commitIntent(token)){stop();return false;}intentSignal?.removeEventListener('abort',stop);intentSignal=null;ownerCurrent=null;commitIntent=null;active=true;return current();},release(){if(released)return;released=true;record.rootReleased=true;stop();record.drop();}});transferred=true;return output;
 }finally{descriptor=null;if(!transferred){stop();cleanup();}finish(ticket);}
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
