import {readOwnedCurrentWorkspaceDisplaySource,readOwnedNavigationActorPurpose} from './owned-workspace-publication.js';
import {readOwnedRecordedDisplayState} from './owned-recorded-display-state.js';
import {readReferenceStreamPresentationRoot} from '../shared/reference-stream-presentation.js';
import {claimOwnedOriginalAutomaticFamily} from './owned-original-automatic-family.js';
import {automaticSource} from '../shared/automatic-analysis.js';
import {automaticAnalysisStateFrame} from '../shared/automatic-input-state-frame.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {createPrimitiveExecutionKeyReader} from '../shared/primitive-execution-key-reader.js';

const inputs=new WeakMap(),freeze=Object.freeze;
const abort=()=>new DOMException('Automatic P input retired.','AbortError');
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(promise,signal){return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});Promise.resolve(promise).then(value=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(value);},error=>{signal.removeEventListener('abort',stop);reject(error);});if(signal.aborted)stop();});}

// This producer owns ONLY the reference input's borrowed P fields. It neither
// admits nor authenticates caller settings/models/range/halo/variant payloads.
export async function prepareOwnedAutomaticReferenceInput({family,scope,workspaceId,root,readWorkspace,readDisplay,signal}={}){
 let claim=claimOwnedOriginalAutomaticFamily(family,scope,workspaceId),familySignal=family.retirementSignal;family=null;
 const controller=new AbortController(),signals=[],constructionSignals=[],requests=[];
 let roots,source,display,presentation,actor,bodyHeld,displayHeld,pHeld,ticket,pin,record,scientific,transferred=false,retired=false;
 const stop=()=>{retired=true;controller.abort();};claim.setCleanup(stop);
 const listen=(value,temporary=false)=>{if(value){(temporary?constructionSignals:signals).push(value);value.addEventListener('abort',stop,{once:true});if(value.aborted)stop();}};
 const detachConstruction=()=>{for(const value of constructionSignals)if(!signals.includes(value))value.removeEventListener('abort',stop);constructionSignals.length=0;};
 const detach=()=>{detachConstruction();for(const value of signals)value.removeEventListener('abort',stop);signals.length=0;};
 const current=()=>{if(retired||!actor?.isCurrent()||!presentation?.isCurrent()||!pHeld?.isCurrent()){stop();return false;}return true;};
 const capture=fn=>{let result;try{result=fn();}catch(error){stop();result=Promise.reject(error);}requests.push(Promise.resolve(result).catch(error=>{stop();throw error;}));};
 const drop=()=>{stop();detach();const held=[bodyHeld,displayHeld,pHeld,actor];bodyHeld=null;displayHeld=null;pHeld=null;actor=null;source=null;display=null;presentation=null;scope=null;for(const item of held)item?.release();const wrapper=pin;pin=null;wrapper?.release();};
 try{
  if(typeof readWorkspace!=='function'||typeof readDisplay!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original Automatic input ports required.');
  listen(claim.signal);listen(familySignal);familySignal=null;listen(signal);roots=[root,readWorkspace,readDisplay].map(value=>value&&(typeof value==='object'||typeof value==='function')?new WeakRef(value):null);root=null;readWorkspace=null;readDisplay=null;
  await claim.waitForAdmission();if(controller.signal.aborted||!claim.isCurrent())throw abort();
  root=roots[0]?.deref();readWorkspace=roots[1]?.deref();readDisplay=roots[2]?.deref();roots=null;
  if(!root||!readWorkspace||!readDisplay)throw abort();
  source=readOwnedCurrentWorkspaceDisplaySource(readWorkspace(),scope);presentation=readReferenceStreamPresentationRoot(root);
  root=null;readWorkspace=null;
  actor=readOwnedNavigationActorPurpose(scope,workspaceId);
  if(!source||!presentation||!actor)throw abort();
  listen(actor.retirementSignal);listen(presentation.retirementSignal);
  listen(source.retirementSignal,true);
  // Native and P capture their physical parents before the actual async display
  // cache is read. Its opaque result is validated and physically captured before
  // the display wrapper wait. No raw display DTO crosses either wait.
  capture(()=>source.acquire({signal:controller.signal}));capture(()=>presentation.prepareCapture('child',Symbol('automatic-input'),{signal:controller.signal}));
  capture(async()=>{
   let pendingDisplay,value;
   try{
    // Actual Main cache.read is asynchronous. Native and P physical captures
    // above already own the backing before this introduced display wait.
    pendingDisplay=readDisplay({signal:controller.signal});readDisplay=null;
    value=await wait(pendingDisplay,controller.signal);pendingDisplay=null;
    display=readOwnedRecordedDisplayState(value,scope);value=null;
    if(!display||display.kind==='historical-display'||!display.isCurrent())throw abort();
    listen(display.retirementSignal,true);return await display.acquire({signal:controller.signal});
   }finally{readDisplay=null;pendingDisplay=null;value=null;}
  });
  const settled=await Promise.allSettled(requests);requests.length=0;
  bodyHeld=settled[0].status==='fulfilled'?settled[0].value:null;pHeld=settled[1].status==='fulfilled'?settled[1].value:null;displayHeld=settled[2].status==='fulfilled'?settled[2].value:null;
  const failed=settled.find(value=>value.status==='rejected');if(failed)throw failed.reason;
  listen(bodyHeld.retirementSignal,true);listen(displayHeld.retirementSignal,true);
  if(!current()||!source.isCurrent()||!display.isCurrent()||!bodyHeld.isCurrent()||!displayHeld.isCurrent()||displayHeld.workspaceId!==workspaceId||displayHeld.historyIndex!==null||displayHeld.state?.browsingReference!==true)throw abort();
  // Named fixed controls: state-cell/getters, owner/App/Worker slots, source
  // proxies, signals and their private membership. Parent graphs stay borrowed.
  const controls=estimateEvidenceEnvelope({intentUnits:0,aliasCount:256}),length=pHeld.value?.sequence?.length;
  if(!Number.isSafeInteger(length)||length<0)throw abort();
  // Two ORIGINAL primitive slots each retain raw and double-escaped JSON.
  // For arbitrary UTF-16, 6*L raw and 12*L escaped units bound each slot.
  // Price these NEW strings, not the unchanged borrowed P/native graph.
  const cacheBytes=2*(36*length+256);if(!Number.isSafeInteger(cacheBytes))throw RangeError('Automatic primitive cache exceeds safe accounting.');
  const envelope={reservation:{...controls.reservation,retainedBytes:controls.reservation.retainedBytes+cacheBytes,transientBytes:controls.reservation.transientBytes+4*cacheBytes,rowSlots:controls.reservation.rowSlots+8},retainedCost:{...controls.retainedCost,retainedBytes:controls.retainedCost.retainedBytes+cacheBytes,rowSlots:controls.retainedCost.rowSlots+4}};
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,controller.signal);
  if(!current()||!source.isCurrent()||!display.isCurrent()||!bodyHeld.isCurrent()||!displayHeld.isCurrent())throw abort();
  scientific=automaticSource({state:bodyHeld.workspace.state,reference:pHeld.value,referenceLocation:displayHeld.state,browsingReference:true,owner:workspaceId,actorId:scope.actorId});
  if(scientific.status!=='ready'||scientific.domain!=='reference'||!scientific.isCurrent?.()||!current()||!source.isCurrent()||!display.isCurrent())throw abort();
  pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});
  record={scope,scientific,references:3,claimed:{app:false,worker:false},released:{owner:false,app:false,worker:false},current,stop,drop,state:null,descriptors:null,keyReader:freeze(createPrimitiveExecutionKeyReader({clearable:true}))};scientific=null;
  const descriptors={};for(const key of Object.keys(record.scientific.state))descriptors[key]={enumerable:true,get:()=>record.scientific?.state[key]??null};
  record.state=freeze(Object.defineProperties({},descriptors));record.descriptors=descriptors;
  const release=kind=>{if(record.released[kind])return;record.released[kind]=true;if(--record.references)return;record.scientific=null;record.state=null;record.descriptors=null;record.scope=null;record.keyReader.clear();record.keyReader=null;drop();};
  const sourceCurrent=()=>current();
  const acquire=(...args)=>{if(!current()||!record.scientific?.acquireReference)throw abort();return record.scientific.acquireReference(...args);};
  const authority=freeze({get actorId(){return record.scientific?.referenceAuthority.actorId??null;},get source(){return record.scientific?.referenceAuthority.source??null;},isCurrent:sourceCurrent});
  const value=freeze({});inputs.set(value,record);
  const output=freeze({value,sourceQualified:false,retirementSignal:controller.signal,isCurrent:sourceCurrent,
   get executionKeyReader(){return current()?record.keyReader:null;},
   project({state,referenceLocation,range,owner,actorId}){
    if(!current()||!record.scientific)return null;
    // Preserve the ORIGINAL applicability and selection calculation using fresh
    // post-wait UI inputs. They are not registered as owned by this constructor.
    const projected=automaticSource({state,reference:pHeld.value,referenceLocation,browsingReference:true,owner,actorId,range});
    if(projected.status!=='ready'||!projected.isCurrent?.()||!current())return null;
    projected.state=record.state;projected.isCurrent=sourceCurrent;projected.acquireReference=acquire;projected.referenceAuthority=authority;return projected;
   },
   frameState(sourceManifest,segments,halo){
    if(!current()||!record.state)return null;
    const frame=automaticAnalysisStateFrame(record.state,sourceManifest,segments,halo);
    // Existing fixed input-frame fields become shared clearable accessors.
    // Original Worker results and public paused snapshots are never modified.
    for(const key of Object.keys(record.descriptors))if(key!=='sourceManifest'&&Object.hasOwn(frame,key))Object.defineProperty(frame,key,record.descriptors[key]);
    return frame;
   },
   // Physical-only transfer of a preheld slot remains legal after retirement;
   // an actual late commit still owes cleanup. This grants no payload access.
   claim(kind){if(!['app','worker'].includes(kind)||record.claimed[kind]||record.released[kind])return null;record.claimed[kind]=true;let held=true;return freeze({release(){if(!held)return;held=false;release(kind);}});},
   completePublication(){release('owner');},
   abandon(){stop();release('owner');for(const kind of ['app','worker'])if(!record.claimed[kind])release(kind);}
  });
  // Native/display proof is checked at publication. It is not ongoing Worker
  // identity: neutral same-actor VIEW heads must not restart the scientific job.
  // The ORIGINAL ready reference branch retained no Native/display payload.
  // Clear those validation aliases before their physical ACK, rather than pin
  // an unrelated giant Native history for the entire Worker/cache lifetime.
  detachConstruction();source=null;display=null;const validation=[bodyHeld,displayHeld];bodyHeld=null;displayHeld=null;for(const held of validation)held.release();
  if(!current())throw abort();claim.complete();transferred=true;return output;
 }finally{
  family=null;familySignal=null;root=null;readWorkspace=null;readDisplay=null;roots=null;scientific=null;
  if(!transferred){stop();if(requests.length){const settled=await Promise.allSettled(requests);for(const item of settled)if(item.status==='fulfilled')item.value.release();requests.length=0;}if(record){record.scientific=null;record.state=null;record.descriptors=null;record.scope=null;record.keyReader?.clear();record.keyReader=null;}drop();claim.cancel();claim.release();}
  finish(ticket);claim=null;
 }
}

export function isOwnedAutomaticReferenceInput(value,scope){const record=inputs.get(value);return !!record&&record.scope===scope&&record.current();}
