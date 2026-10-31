import {readOwnedAutomaticWorkspaceBase} from './owned-automatic-workspace-base.js';
import {readOwnedRecordedDisplayState} from './owned-recorded-display-state.js';
import {readReferenceStreamPresentationRoot} from '../shared/reference-stream-presentation.js';
import {claimOwnedOriginalAutomaticFamily} from './owned-original-automatic-family.js';
import {automaticSource} from '../shared/automatic-analysis.js';
import {automaticAnalysisSourceManifest,automaticAnalysisStateFrame} from '../shared/automatic-input-state-frame.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {createRecordedRunPurpose} from '../shared/recorded-run-purpose.js';
const frames=new WeakMap(),freeze=Object.freeze,abort=()=>new DOMException('Automatic reference base retired.','AbortError');
const allocationCounts=freeze({objects:4,arrays:0,totalOwnKeys:23,borrowedParentGraph:true});
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
// Genuine source union LEG, not a full current Automatic input or a Native
// working-DNA certificate. The range/settings/models/variants/halo remain open.
export async function prepareOwnedAutomaticReferenceBase(workspaceBase,displayValue,pRoot,{family,scope,workspaceId,signal}={}){
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original reference-base cancellation signal required.');
 // Existing admitted family slot pays ONE pending producer's scaffolding before
 // callbacks/controllers/Symbols or source metadata descriptors are constructed.
 let claim=claimOwnedOriginalAutomaticFamily(family,scope,workspaceId);family=null;
 const controller=new AbortController();let retired=false,constructing=true,roots,results,failure,source,display,presentation,baseHeld,displayHeld,pHeld,ledger,ticket,pin,purpose,record,first,scientific,manifest,stateBase,payload,transferred=false;
 const stop=()=>{retired=true;controller.abort();purpose?.retire();};claim.setCleanup(stop);
 const current=()=>{if(retired||controller.signal.aborted||constructing&&!claim?.isCurrent()||!source?.isCurrent()||!display?.isCurrent()||!presentation?.isCurrent()||!baseHeld?.isCurrent()||!displayHeld?.isCurrent()||!pHeld?.isCurrent()){stop();return false;}if(retired||controller.signal.aborted){stop();return false;}return true;};
 const signals=[];const listen=value=>{if(value){signals.push(value);value.addEventListener('abort',stop,{once:true});if(value.aborted)stop();}};
 const clearSignals=()=>{for(const value of signals)value.removeEventListener('abort',stop);signals.length=0;};
 const dropParents=()=>{const parents=[baseHeld,displayHeld,pHeld];baseHeld=null;displayHeld=null;pHeld=null;source=null;display=null;presentation=null;ledger=null;scope=null;for(const value of parents)value?.release();};
 const requests=[];const begin=read=>{let request;try{request=read();}catch(error){stop();request=Promise.reject(error);}const observed=Promise.resolve(request).catch(error=>{stop();throw error;});requests.push(observed);};
 try{
  listen(claim.signal);listen(signal);if(controller.signal.aborted)throw abort();
  roots=[workspaceBase,displayValue,pRoot].map(value=>value&&(typeof value==='object'||typeof value==='function')?new WeakRef(value):null);workspaceBase=null;displayValue=null;pRoot=null;
  await claim.waitForAdmission();if(controller.signal.aborted||!claim.isCurrent())throw abort();
  workspaceBase=roots[0]?.deref();displayValue=roots[1]?.deref();pRoot=roots[2]?.deref();roots=null;
  source=readOwnedAutomaticWorkspaceBase(workspaceBase,scope);display=readOwnedRecordedDisplayState(displayValue,scope);presentation=readReferenceStreamPresentationRoot(pRoot);workspaceBase=null;displayValue=null;pRoot=null;
  if(!source||!display||display.kind==='historical-display'||!presentation||!source.isCurrent()||!display.isCurrent()||!presentation.isCurrent())throw abort();ledger=scope.ledger;listen(source.retirementSignal);listen(display.retirementSignal);listen(presentation.retirementSignal);
  // Each authentic producer captures its own backing synchronously, BEFORE
  // any of these three wrapper requests is awaited. First failure stops siblings.
  begin(()=>source.acquire({signal:controller.signal}));begin(()=>display.acquire({signal:controller.signal}));begin(()=>presentation.prepareCapture('child',Symbol('automatic-reference-base'),{signal:controller.signal}));
  results=await Promise.allSettled(requests);requests.length=0;
  baseHeld=results[0].status==='fulfilled'?results[0].value:null;displayHeld=results[1].status==='fulfilled'?results[1].value:null;pHeld=results[2].status==='fulfilled'?results[2].value:null;
  failure=results.find(result=>result.status==='rejected')?.reason;results=null;if(failure)throw failure;if(!current()||displayHeld.workspaceId!==workspaceId||displayHeld.historyIndex!==null||displayHeld.state?.browsingReference!==true)throw abort();
  if(!current())throw abort();
  const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:64});ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,controller.signal);if(!current())throw abort();
  // ORIGINAL scientific applicability/source guard performs private coverage
  // membership + actor/assembly/contig/interval checks. No raw reference DTO.
  scientific=automaticSource({state:baseHeld.stateBase,reference:pHeld.value,referenceLocation:displayHeld.state,browsingReference:true,owner:workspaceId,actorId:scope.actorId});
  if(scientific.status!=='ready'||scientific.domain!=='reference'||typeof scientific.isCurrent!=='function'||!scientific.isCurrent()||!current())throw abort();
  manifest=automaticAnalysisSourceManifest(scientific.state);stateBase=automaticAnalysisStateFrame(scientific.state,manifest,undefined,undefined);
  freeze(manifest);freeze(stateBase);freeze(scientific.coverage);payload=freeze({stateBase,coverage:scientific.coverage});scientific=null;manifest=null;stateBase=null;
  pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});purpose=createRecordedRunPurpose({ownerSignal:controller.signal,isOwnerCurrent:current,isCandidateCurrent:current});record={scope,payload,purpose,ledger,value:freeze({})};payload=null;
  first=purpose.commit(()=>{record.payload=null;record.scope=null;record.ledger=null;clearSignals();dropParents();const wrapper=pin;pin=null;wrapper.release();});if(!first)throw abort();
  frames.set(record.value,record);constructing=false;claim.complete();transferred=true;
  return freeze({value:record.value,origin:'AUTOMATIC-REFERENCE-BASE',sourceQualified:false,domain:'reference',allocationCounts,retirementSignal:purpose.signal,isCurrent:()=>first.isCurrent(),get base(){return first.isCurrent()?record.payload:null;},release:()=>first.release()});
 }finally{
  workspaceBase=null;displayValue=null;pRoot=null;roots=null;results=null;failure=null;workspaceId=null;scientific=null;manifest=null;stateBase=null;payload=null;
  if(!transferred){stop();if(first){first.release();first=null;}if(requests.length){const settled=await Promise.allSettled(requests);for(const result of settled)if(result.status==='fulfilled')result.value.release();requests.length=0;}if(record){record.payload=null;record.scope=null;record.ledger=null;}clearSignals();dropParents();pin?.release();pin=null;claim.cancel();claim.release();}
  finish(ticket);claim=null;
 }
}
export function readOwnedAutomaticReferenceBase(value,scope){const record=frames.get(value);value=null;if(!record||record.scope!==scope||!record.purpose.isCurrent())return null;scope=null;
 return freeze({sourceQualified:false,domain:'reference',allocationCounts,retirementSignal:record.purpose.signal,isCurrent:()=>record.purpose.isCurrent(),async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original cancellation signal required.');let held=record.purpose.retain();if(!held)throw abort();let ticket,pin,transferred=false;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=record.ledger.request({key:record.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.purpose.signal]):record.purpose.signal);if(!held.isCurrent()||signal?.aborted)throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});let live=true;const child=freeze({sourceQualified:false,isCurrent:()=>live&&held.isCurrent(),get base(){return live&&held.isCurrent()?record.payload:null;},release(){if(!live)return;live=false;const parent=held,wrapper=pin;held=null;pin=null;parent.release();wrapper.release();}});transferred=true;return child;}finally{if(!transferred){held?.release();pin?.release();}finish(ticket);}
 }});
}
