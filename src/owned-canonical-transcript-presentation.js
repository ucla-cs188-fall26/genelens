import {transcriptSpanSegments} from '../shared/transcript-presentation.js';
import {createRecordedRunPurpose} from '../shared/recorded-run-purpose.js';
import {readOwnedCanonicalCatalogue,assertCanonicalConstructionEnvironment} from './owned-workspace-canonical-catalogue.js';
import {prepareOwnedCanonicalTranscriptParts} from './owned-canonical-transcript-parts.js';
import {prepareOwnedCanonicalTranscriptGeometry} from './owned-canonical-transcript-geometry.js';
import {createEvidencePayloadOwnership,isEvidencePayloadOwnership} from './evidence-payload-ownership.js';
import {projectTranscriptContextModelsWork} from '../shared/transcript-context.js';
import {projectGeneStructureModelsWork} from './gene-structure-model-work.js';
import {transcriptSourceIdentity} from '../shared/transcript-display.js';
import {createProjectionWorkScope} from '../shared/projection-work.js';
import {automaticGateCurrent,AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';

const empty=Object.freeze([]),abort=()=>new DOMException('Canonical transcript presentation retired.','AbortError');
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Transcript presentation accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(status==='admitted'||status==='retiring')ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
async function run(work,{check,signal,schedule}){try{for(;;){check();const next=work.next();check();if(next.done)return next.value;await wait(schedule(next.value),signal);}}finally{work.return();}}

const spanCapsules=new WeakMap(),spanPresenters=new WeakMap(),spanVisualEntries=new WeakMap();
function spanEnvelope(count,input,modelCount){const retainedBytes=integer(4096+2048*count+(input.visualSupported?4096*modelCount:0)),rowSlots=integer(128+64*count+(input.visualSupported?128*modelCount:0));return {reservation:{readers:0,transientBytes:integer(retainedBytes+16*input.counts.sourceBytes+8*input.counts.coercionUnits),retainedBytes,rowSlots:integer(rowSlots+32*count),keySlots:integer(32+16*count+(input.visualSupported?64*modelCount:0))},retained:{readers:0,transientBytes:0,retainedBytes,rowSlots,keySlots:0}};}
function shareSpanSource(source){const cell={source,references:1};source=null;let primary=true;const drop=()=>{if(--cell.references)return;const held=cell.source;cell.source=null;held.release();};return {release(){if(!primary)return;primary=false;drop();},retain(){cell.references++;let held=true;return {release(){if(!held)return;held=false;drop();}};}};}
function spanOwnerCurrent(record){return !!record.scope&&(record.visualSource?record.visualSource.isCurrent()&&(record.entries.length?record.entries.some(entry=>entry.visualGate.isCurrent()):record.catalogue?.isCurrent()===true):record.catalogue?.isCurrent()===true)&&(!record.presenter||!record.presenter.closed&&record.presenter.scope===record.scopeToken);}
// Private constructor, called only after original gene display selection and
// BOTH source/metadata admission. It retains no viewport parts or count closure.
// One named independent Html caption slot per displayed model, prepaid by
// spanEnvelope. No payload accessor or scientific/currentPart permission.
function createSpanVisualEntry(record,entry){
 const sourceGate=record.visualSource.modelGate(entry.model),state={allowed:true,retirement:new AbortController(),dom:null};
 const current=()=>state.allowed&&!state.retirement.signal.aborted&&!record.purpose?.signal.aborted&&sourceGate?.isCurrent()===true;
 const subscribe=listener=>{state.retirement.signal.addEventListener('abort',listener);record.purpose.signal.addEventListener('abort',listener);const unbind=sourceGate?.subscribe(listener);return()=>{state.retirement.signal.removeEventListener('abort',listener);record.purpose.signal.removeEventListener('abort',listener);unbind?.();};};
 const visualGate=Object.freeze({isCurrent:current,subscribe,captureDOM(){
  if(state.dom||!current()||record.purpose?.isCurrent()!==true)return null;
  if(sourceGate?.observePresentation&&!sourceGate.observePresentation())return null;
  let hold=record.purpose.retain();if(!hold)return null;
  const token=Object.freeze({});state.dom=token;let gate=visualGate,released=false;
  return Object.freeze({isCurrent:()=>!released&&gate?.isCurrent()===true,subscribe(listener){return !released&&gate?gate.subscribe(listener):()=>{};},release(){if(released)return;released=true;const captured=hold;hold=null;gate=null;if(state.dom===token)state.dom=null;captured.release();}});
 }});
 const output=Object.freeze({...entry,visualGate});spanVisualEntries.set(output,{state,sourceGate});return output;
}
function createSpanCapsule(record){
 const value=Object.freeze({});record.value=value;record.structural=[];record.taken=false;record.presenter=null;record.sceneHold=null;record.sceneRoot=null;
 if(record.visualSource)record.entries=Object.freeze(record.entries.map(entry=>createSpanVisualEntry(record,entry)));
 record.purpose=createRecordedRunPurpose({ownerSignal:record.visualSource?.retirementSignal??record.catalogue.retirementSignal,isOwnerCurrent:()=>spanOwnerCurrent(record),isCandidateCurrent:()=>record.candidate?.()===true});
 record.gate=Object.freeze({isCurrent:()=>record.purpose.isCurrent(),subscribe(listener){record.purpose.signal.addEventListener('abort',listener);return()=>record.purpose.signal.removeEventListener('abort',listener);}});
 record.root=record.purpose.commit(()=>{
  const pin=record.pin,source=record.source,visual=record.visualSource,presenter=record.presenter;for(const entry of record.entries)spanVisualEntries.get(entry)?.sourceGate.releasePresentation?.();for(const parts of record.structural)parts.release();record.structural=null;record.displayed=null;record.entries=null;record.catalogue=null;record.scope=null;record.source=null;record.pin=null;record.candidate=null;record.sceneRoot=null;record.presenter=null;presenter?.entries.delete(record);record.visualSource=null;visual?.release();pin.release();source.release();
 });record.candidate=null;
 if(!record.root){record.displayed=null;record.pin.release();record.source.release();record.visualSource?.release();throw abort();}
 spanCapsules.set(value,record);return value;
}
function releaseUntakenSpan(value){const record=spanCapsules.get(value);if(record&&!record.taken){const root=record.root;record.root=null;root?.release();}}
export function setCanonicalSpanScope(presenter,scope){const record=spanPresenters.get(presenter);if(record&&!record.closed&&record.scope!==scope){record.scope=scope;for(const entry of record.entries)if(entry.scopeToken!==scope)entry.purpose.retire();}}
export function sameCanonicalSpanMembers(left,right){const a=spanCapsules.get(left),b=spanCapsules.get(right);if(!a?.purpose.isCurrent()||!b?.purpose.isCurrent()||a.catalogue!==b.catalogue||a.displayed.length!==b.displayed.length)return false;for(let index=0;index<a.displayed.length;index++)if(a.displayed[index]!==b.displayed[index])return false;return true;}
export function takeCanonicalSpanCapsule(value,presenter,scope){
 const record=spanCapsules.get(value);if(!record||record.taken||!record.purpose.isCurrent())return null;
 let owner=spanPresenters.get(presenter);if(!owner){presenter=Object.freeze({});owner={scope,sequence:0,entries:new Set(),closed:false};spanPresenters.set(presenter,owner);}
 if(owner.closed||owner.scope!==scope)return null;
 const sceneHold=record.purpose.retain();if(!sceneHold)return null;
 record.taken=true;record.presenter=owner;record.scopeToken=scope;record.sequence=++owner.sequence;record.sceneHold=sceneHold;owner.entries.add(record);
 let root=record.root;record.root=null;
 return Object.freeze({value,presenter,release(){if(!root)return;const held=root;root=null;held.release();if(!record.sceneRoot&&!record.purpose.isCurrent())releaseSceneSpan(record,null);}});
}
export function canonicalSpanMatchesSource(value,catalogue){const record=spanCapsules.get(value);return !!record&&(record.catalogue===catalogue||record.visualSource)&&record.purpose.isCurrent();}
export function canonicalSpanGeometry(value,model){const record=spanCapsules.get(value);return record?.purpose.isCurrent()?record.entries.find(entry=>entry.model===model)??null:null;}
export function canonicalSpanStructuralGeometry(value,model){const record=spanCapsules.get(value);if(!record?.purpose.isCurrent())return null;const parts=record.structural.find(parts=>parts.model===model);const entry=record.entries.find(entry=>entry.model===model);return parts&&(entry?.visualGate?entry.visualGate.isCurrent():parts.isCurrent())?Object.freeze({model,geometryParts:parts.segments,visualGate:entry?.visualGate??record.gate,status:'ready'}):null;}
function keepStructuralParts(value,parts){const record=spanCapsules.get(value);if(!record?.purpose.isCurrent()||record.structural.some(old=>old.model===parts.model)){parts.release();return;}record.structural.push(parts);}
export function canonicalSpanGate(value){return spanCapsules.get(value)?.gate;}
export function canonicalSpanCurrent(value){return spanCapsules.get(value)?.purpose.isCurrent()===true;}
export function canonicalSpanRecords(value,sceneRoot){
 const record=spanCapsules.get(value);if(!record||!sceneRoot||!record.purpose.isCurrent())return null;
 if(!record.sceneHold){record.sceneHold=record.purpose.retain();if(!record.sceneHold)return null;record.sceneRoot=null;}
 const actual=record.sceneRoot?.deref();if(actual&&actual!==sceneRoot)return null;
 if(sceneRoot&&!record.sceneRoot)record.sceneRoot=new WeakRef(sceneRoot);return record.displayed;
}
function releaseSceneSpan(record,root){if(!record?.sceneHold)return;const actual=record.sceneRoot?.deref();if(actual&&actual!==root)return;const hold=record.sceneHold;record.sceneHold=null;record.sceneRoot=null;hold.release();}
export function acknowledgeCanonicalSpanCommit(value,root,empty=false){
 const current=spanCapsules.get(value),owner=current?.presenter;if(!owner)return;
 if(!empty)for(const entry of current.entries)spanVisualEntries.get(entry)?.sourceGate.observePresentation?.();
 for(const record of [...owner.entries])if(record.sequence<current.sequence||record===current&&empty)releaseSceneSpan(record,root);
}
export function acknowledgeCanonicalSpanRelease(value,root){releaseSceneSpan(spanCapsules.get(value),root);}
export function closeCanonicalSpanPresenter(presenter){const owner=spanPresenters.get(presenter);if(!owner||owner.closed)return;owner.closed=true;for(const record of [...owner.entries]){const root=record.root;record.root=null;root?.release();if(!record.sceneRoot)releaseSceneSpan(record,null);}}
export function acknowledgeCanonicalSpanUnmount(presenter,root){const owner=spanPresenters.get(presenter);if(!owner)return;for(const record of [...owner.entries])if(owner.closed||record.sceneRoot?.deref()===root||record.scopeToken!==owner.scope)releaseSceneSpan(record,root);}

/** Real complete part/count coordinator. Only the original 2/6 scene display
 * limits apply; the source chooser, counts and selected full parts stay whole. */
export async function prepareOwnedCanonicalTranscriptPresentation(catalogue,{scope,min,max,center=(min+max)/2,geneView=false,selected,isCurrent,signal,onProgress=()=>{},prepareSourceParts,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 if(!Number.isFinite(min)||!Number.isFinite(max)||!Number.isFinite(center)||typeof isCurrent!=='function'||typeof onProgress!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Captured canonical presentation viewport required.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native presentation cancellation signal required.');
 const input=readOwnedCanonicalCatalogue(catalogue,scope);if(!input)throw Object.assign(Error('Original owned canonical catalogue unavailable.'),{name:'UnpreparableInputError'});
 const controller=new AbortController();let support,sharedSource,spanSource,spanTicket,spanPin,spanCapsule,ticket,pin,ownership,transferred=false,steps=0,released=false,models=empty,displayed=empty,counts=null;
 let members,keys,cache,geometries,heldParts,heldGeometry;
 const stop=()=>{if(signal?.aborted||support?.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);if(signal?.aborted)stop();
 const current=()=>{assertCanonicalConstructionEnvironment();if(released||controller.signal.aborted||!support?.isCurrent())return false;const ready=isCurrent()===true;assertCanonicalConstructionEnvironment();return ready&&!controller.signal.aborted&&support.isCurrent();},check=()=>{if(!current()){controller.abort();throw abort();}};
 const step=async phase=>{if(++steps>=workQuantum){steps=0;check();await wait(schedule(Object.freeze({phase})),controller.signal);check();}};
 const ready=()=>{let value=false;try{value=current()&&isEvidencePayloadOwnership(ownership,scope);}catch{}if(!value)controller.abort();return value;};
 const modelFor=record=>{if(!ready()||!record)return null;const candidate=members.has(record)?record:keys.get(transcriptSourceIdentity(record));return candidate&&automaticGateCurrent(candidate[AUTOMATIC_PRESENTATION_GATE])?candidate:null;};
 const sectionFor=model=>{const canonical=modelFor(model),geometry=canonical&&geometries.get(canonical);return geometry?.isCurrent()?Object.freeze({model:canonical,status:'ready',parts:geometry.parts,geometryParts:geometry.geometryParts,visibleExons:geometry.visibleExons}):Object.freeze({model:canonical??model,status:'pending',parts:empty,geometryParts:empty,visibleExons:null});};
 const fullPartsFor=record=>{const model=modelFor(record),parts=model&&cache.get(model);return parts?.isCurrent()?Object.freeze({model,status:'ready',parts:parts.parts}):Object.freeze({model,status:'pending',parts:empty});};
 let token,membership;
 const snapshot=()=>Object.freeze({token,status:counts?'ready':'pending',models,sourceModels:input.models,displayed,counts,sectionFor,fullPartsFor,currentModel:modelFor,currentPart(record){const model=modelFor(record),parts=model&&cache.get(model);return parts?.isCurrent()?parts.parts.find(part=>part===record||part.id===record.id&&part.start===record.start&&part.end===record.end&&part.sourceRecordKey===record.sourceRecordKey)??null:null;},isCurrent:ready,
  membership,spanCapsule,
  release(){if(released)return;released=true;controller.abort();signal?.removeEventListener('abort',stop);support?.retirementSignal.removeEventListener('abort',stop);geometries.clear();cache.clear();for(const geometry of heldGeometry)geometry.release();heldGeometry.clear();for(const parts of heldParts)parts.release();heldParts.clear();releaseUntakenSpan(spanCapsule);ownership.release();if(sharedSource)sharedSource.release();else support.release();}
 });
 const publish=()=>{check();onProgress(snapshot());check();};
 try{support=await input.acquire({signal:controller.signal});support.retirementSignal.addEventListener('abort',stop);stop();check();const N=input.models.length,I=input.counts.identityUnits,retainedBytes=integer(2048*N+8*I+2048),retainedRows=integer(64*N+64);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(retainedBytes+16*I+16*input.counts.sourceBytes+8*input.counts.coercionUnits),retainedBytes,rowSlots:integer(retainedRows+64*N),keySlots:integer(32*N+64)}});await wait(ticket.ready,controller.signal);check();
  token=Object.freeze({});members=new Set();keys=new Map();cache=new Map();geometries=new Map();heldParts=new Set();heldGeometry=new Set();
  const localGates=new WeakMap(),unavailableGate=Object.freeze({isCurrent:()=>false,subscribe:()=>()=>{}});
  membership=Object.freeze({gateFor(model,localGate){const canonical=modelFor(model);if(!canonical||!localGate||typeof localGate!=='object')return unavailableGate;let gates=localGates.get(localGate);if(!gates){gates=new WeakMap();localGates.set(localGate,gates);}let gate=gates.get(model);if(!gate){gate=Object.freeze({isCurrent:()=>modelFor(model)===canonical&&localGate.isCurrent()===true,subscribe(listener){const notify=()=>listener();controller.signal.addEventListener('abort',notify,{once:true});const unsubscribe=localGate.subscribe?.(notify);return()=>{controller.signal.removeEventListener('abort',notify);if(typeof unsubscribe==='function')unsubscribe();};}});gates.set(model,gate);}return gate;}});
  for(const model of input.models){await step('transcript-presentation-membership');members.add(model);keys.set(transcriptSourceIdentity(model),model);}
  const options=createProjectionWorkScope({workQuantum,isCurrent:()=>!controller.signal.aborted});
  if(geneView){const projected=await run(projectGeneStructureModelsWork(input.models,{min,max,center,selected},options),{check,signal:controller.signal,schedule});models=Object.freeze(projected.genes);displayed=Object.freeze(projected.displayed);}
  else{models=Object.freeze(await run(projectTranscriptContextModelsWork(input.models,{min,max},options),{check,signal:controller.signal,schedule}));const identity=selected&&transcriptSourceIdentity(selected);let selectedIndex=-1;for(let index=0;index<models.length;index++){await step('transcript-presentation-selection');if(identity!=null&&transcriptSourceIdentity(models[index])===identity){selectedIndex=index;break;}}// The window is padded beyond the view; rank transcripts near its centre first.
  const mid=(min+max)/2,half=(max-min)/4,central=model=>transcriptSpanSegments(model).some(segment=>segment.end>mid-half&&segment.start<mid+half),ranked=[...models.filter(central),...models.filter(model=>!central(model))],rankedSelected=selectedIndex<0?-1:ranked.indexOf(models[selectedIndex]);
  displayed=Object.freeze(rankedSelected>=6?[ranked[rankedSelected],...ranked.slice(0,5)]:ranked.slice(0,6));}
  if(input.spanSupported){
   let segmentCount=0;for(const model of displayed){check();segmentCount=integer(segmentCount+(Array.isArray(model.mappedSegments)?model.mappedSegments.length:1));}
   const envelope=spanEnvelope(segmentCount,input,displayed.length);spanTicket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(spanTicket.ready,controller.signal);check();
   const entries=[];let compatible=true;
   for(const model of displayed){check();const originals=transcriptSpanSegments(model),segments=[];
    for(const original of originals){check();await step('source-span-descriptor');check();let start,end;try{start=Number(original.start);end=Number(original.end);}catch{compatible=false;break;}
     segments.push(Object.freeze({start,end,points:Object.freeze([Object.freeze([0,0,0]),Object.freeze([0,0,0])])}));
    }if(!compatible)break;entries.push(Object.freeze({model,segments:Object.freeze(segments)}));
   }
   if(compatible){sharedSource=shareSpanSource(support);spanSource=sharedSource.retain();spanPin=spanTicket.retainPhysical({token:Object.freeze({}),cost:envelope.retained});spanCapsule=createSpanCapsule({catalogue,scope,displayed:Object.freeze([...displayed]),entries:Object.freeze(entries),source:spanSource,pin:spanPin,visualSource:input.acquireVisual?.(),candidate:current});spanSource=null;spanPin=null;}
   finish(spanTicket);spanTicket=null;
  }
  pin=ticket.retainPhysical({token,cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});ownership=createEvidencePayloadOwnership({...scope,pin});pin=null;finish(ticket);ticket=null;publish();
  const inspect=modelFor(selected);let total=0,boxes=0;
  // An inspected tail outside the viewport is a separate complete source demand.
  if(inspect&&!models.includes(inspect)){const parts=await prepareOwnedCanonicalTranscriptParts(catalogue,inspect,{scope,isCurrent:current,signal:controller.signal,schedule,workQuantum});heldParts.add(parts);cache.set(inspect,parts);publish();}
  for(const model of models){check();const parts=prepareSourceParts?await prepareSourceParts(model,{signal:controller.signal}):await prepareOwnedCanonicalTranscriptParts(catalogue,model,{scope,isCurrent:current,signal:controller.signal,schedule,workQuantum});heldParts.add(parts);
   if(prepareSourceParts&&spanCapsule&&displayed.includes(model)){const visual=await prepareSourceParts(model);if(!current()){visual.release();throw abort();}keepStructuralParts(spanCapsule,visual);}
   let intersecting=0;
   for(const part of parts.parts){await step('transcript-presentation-count');if(part.end>min&&part.start<max)intersecting++;}total=integer(total+intersecting);
   if(displayed.includes(model)){cache.set(model,parts);const geometry=await prepareOwnedCanonicalTranscriptGeometry(parts.original??parts,{scope,min,max,includeGeneExonCounts:geneView,isCurrent:current,signal:controller.signal,schedule,workQuantum});heldGeometry.add(geometry);geometries.set(model,geometry);boxes=integer(boxes+Math.min(128,geometry.parts.length));publish();}
   else if(model===inspect){cache.set(model,parts);publish();}else{heldParts.delete(parts);parts.release();}
  }
  counts=Object.freeze({models:models.length,displayedModels:displayed.length,parts:total,geometryParts:boxes});check();const result=snapshot();transferred=true;return result;
 }finally{finish(spanTicket);spanPin?.release();spanSource?.release();pin?.release();finish(ticket);if(!transferred){released=true;controller.abort();signal?.removeEventListener('abort',stop);support?.retirementSignal.removeEventListener('abort',stop);for(const geometry of heldGeometry??[])geometry.release();for(const parts of heldParts??[])parts.release();releaseUntakenSpan(spanCapsule);ownership?.release();if(sharedSource)sharedSource.release();else support?.release();}}
}

export function setCanonicalSpanVisualContext(presenter,context){const owner=spanPresenters.get(presenter);if(!owner)return;for(const record of owner.entries)if(record.visualSource){for(const entry of record.entries){const visual=spanVisualEntries.get(entry);if(context?.allows(visual.sourceGate)!==true){visual.state.allowed=false;visual.state.retirement.abort();}}if(!record.entries.some(entry=>entry.visualGate.isCurrent()))record.purpose.retire();}}
export function canonicalSpanStructuralComplete(value){const record=spanCapsules.get(value);return !!record&&record.displayed.every(model=>record.structural.some(parts=>parts.model===model));}
