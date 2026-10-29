import {releasablePayloadHandle} from '../shared/releasable-payload-handle.js';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {workspaceSourceReservation,readOwnedPrivateRunConsumerOwner} from './owned-workspace-publication.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {jsonStructureCounts} from '../shared/json-structure-counts.js';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';

const sources=new WeakMap(),appPurposes=new WeakMap(),freeze=Object.freeze,own=Object.getOwnPropertyDescriptor,keys=Reflect.ownKeys,proto=Object.getPrototypeOf,clone=structuredClone,stringify=JSON.stringify;
const objectPrototype=Object.prototype,arrayPrototype=Array.prototype,objectToJSON=own(objectPrototype,'toJSON'),arrayToJSON=own(arrayPrototype,'toJSON');
const abort=()=>new DOMException('Private original run purpose retired.','AbortError');
const unavailable=()=>Object.assign(Error('Original protected private run changed or is unavailable; current draft and inspection are retained.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Private run accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
function combinedShape(fields){const result={bytes:128,objects:1,arrays:0,scalars:0,stringUnits:64,totalOwnKeys:fields.length,totalOwnKeyUnits:64,maxOwnStringKeys:fields.length,maxOwnKeyUnits:64,maxDepth:1};for(const {counts} of fields){for(const key of ['bytes','objects','arrays','scalars','stringUnits','totalOwnKeys','totalOwnKeyUnits'])result[key]=integer(result[key]+counts[key]);result.maxOwnStringKeys=Math.max(result.maxOwnStringKeys,counts.maxOwnStringKeys);result.maxOwnKeyUnits=Math.max(result.maxOwnKeyUnits,counts.maxOwnKeyUnits);result.maxDepth=Math.max(result.maxDepth,counts.maxDepth+1);}return freeze(result);}

/** Dedicated singleton PRIVATE origin. Original protected fields remain soft,
 * untouched, unpersisted-by-this-path and never become native source authority.
 * Only the NEW immutable inspection copy and derivatives receive hard pins. */
export async function prepareOwnedPrivateRunSource({workspaceId,panel,kind,scope,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 if(!['optimization','research'].includes(panel)||typeof workspaceId!=='string'||typeof kind!=='string'||!kind||typeof isCurrent!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Exact private tool owner and bounded scheduler required.');
 if(!scope?.ledger?.owns(scope)||!workspaceFieldStore.actorAvailable(scope.actorId))throw unavailable();
 const actorEpoch=workspaceFieldStore.actorVersion();
 const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();let capture,ownerCurrent,unsubscribeOwner,unsubscribeData,control,ticket,metadata,pin,payload,accepted=false,transferred=false,steps=0;
 const current=()=>{if(controller.signal.aborted)return false;const ready=scope.ledger.owns(scope)&&workspaceFieldStore.actorAvailable(scope.actorId)&&(accepted?ownerCurrent?.()===true:capture?capture.isCurrent():true)&&isCurrent()===true&&!controller.signal.aborted&&scope.ledger.owns(scope);if(!ready)controller.abort();return ready&&!controller.signal.aborted;},check=()=>{if(!current())throw abort();};
 const step=async phase=>{if(++steps>=workQuantum){steps=0;check();await wait(schedule(freeze({phase})),controller.signal);check();}};
 async function validate(value,bounds){
  if(own(objectPrototype,'toJSON')!==objectToJSON||own(arrayPrototype,'toJSON')!==arrayToJSON)throw unavailable();
  let objects=0,arrays=0,scalars=0,stringUnits=0,totalOwnKeys=0,totalOwnKeyUnits=0;const frames=[],path=new WeakSet();
  const visit=(item,depth)=>{if(item===null||typeof item==='boolean'||typeof item==='number'){scalars++;return;}if(typeof item==='string'){scalars++;stringUnits+=item.length;return;}if(!item||typeof item!=='object')throw unavailable();if(path.has(item))throw unavailable();const array=Array.isArray(item),parent=proto(item);if(array?parent!==arrayPrototype:parent!==objectPrototype&&parent!==null)throw unavailable();if(array)arrays++;else objects++;const fields=keys(item);if(fields.length>bounds.maxOwnStringKeys||depth>bounds.maxDepth)throw unavailable();let units=0;for(const key of fields){if(typeof key!=='string')throw unavailable();units+=key.length;if(!array)stringUnits+=key.length;}if(units>bounds.maxOwnKeyUnits)throw unavailable();totalOwnKeys+=fields.length;totalOwnKeyUnits+=units;if(array){const length=own(item,'length')?.value;if(!Number.isSafeInteger(length)||length<0||fields.length!==length+1||fields.at(-1)!=='length')throw unavailable();}path.add(item);frames.push({value:item,fields,index:0,array,depth});};
  visit(value,1);for(;;){if(objects>bounds.objects||arrays>bounds.arrays||scalars>bounds.scalars||stringUnits>bounds.stringUnits||totalOwnKeys>bounds.totalOwnKeys||totalOwnKeyUnits>bounds.totalOwnKeyUnits)throw unavailable();if(!frames.length)break;await step('private-run-census');check();const frame=frames.at(-1);if(frame.index===frame.fields.length){path.delete(frame.value);frames.pop();continue;}const key=frame.fields[frame.index++],field=own(frame.value,key);if(!field||!Object.hasOwn(field,'value')||!field.enumerable&&!(frame.array&&key==='length'))throw unavailable();if(frame.array&&key==='length')continue;visit(field.value,frame.depth+1);}
 }
 try{
  const envelope=estimateEvidenceEnvelope({intentUnits:workspaceId.length+panel.length+kind.length,aliasCount:4});control=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});
  // Fixed receipt observers (like native request cancellation scaffolding) must
  // exist while initial capacity is queued. No census, clone, JSON or payload
  // construction occurs before BOTH grants below are actually admitted.
  capture=workspaceFieldStore.inspectPrivateRun(workspaceId,panel,kind);if(!capture||capture.actorId!==scope.actorId)throw unavailable();ownerCurrent=capture.isOwnerCurrent;unsubscribeOwner=capture.subscribeOwner(()=>{current();});unsubscribeData=capture.subscribeData(()=>{current();});await wait(control.ready,controller.signal);check();const shape=combinedShape(capture.fields),cost=workspaceSourceReservation(shape),retainedBytes=integer(2*cost.retained.retainedBytes+8192),rowSlots=integer(2*cost.retained.rowSlots+128);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(6*cost.reservation.transientBytes+8192),retainedBytes,rowSlots:integer(rowSlots+2*cost.reservation.rowSlots),keySlots:integer(2*cost.reservation.keySlots+128)}});await wait(ticket.ready,controller.signal);check();
  payload={};for(const field of capture.fields){await validate(field.value,field.counts);check();const copied=clone(field.value),text=stringify(copied),bytes=new TextEncoder().encode(text);if(bytesToHex(sha256(bytes))!==field.digest)throw unavailable();const observed=jsonStructureCounts(text,bytes.length);for(const key of keys(observed))if(observed[key]!==field.counts[key])throw unavailable();payload[field.name]=copied;}
  const frames=[payload];while(frames.length){await step('private-run-freeze');check();const value=frames.pop();if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const key of keys(value)){const item=own(value,key)?.value;if(item&&typeof item==='object')frames.push(item);}freeze(value);}}
  check();metadata=control.retainPhysical({token:freeze({}),cost:envelope.retainedCost});pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots,keySlots:0}});accepted=true;unsubscribeData();unsubscribeData=null;capture.releaseData();capture=null;
  const record={origin:'private-protected-fields',workspaceId,panel,kind,scope,actorEpoch,counts:shape,payload,current,controller,released:false,references:1,drop(){if(--record.references)return;record.released=true;if(record.payload.runManifest&&typeof record.payload.runManifest==='object')sources.delete(record.payload.runManifest);record.payload=null;payload=null;pin.release();metadata.release();unsubscribeOwner?.();signal?.removeEventListener('abort',stop);}};if(payload.runManifest&&typeof payload.runManifest==='object')sources.set(payload.runManifest,record);let rootReleased=false;
  transferred=true;return freeze({origin:record.origin,get manifest(){return rootReleased?null:record.payload.runManifest;},get result(){return rootReleased?null:record.payload.result;},counts:shape,retirementSignal:controller.signal,isCurrent:()=>!rootReleased&&!record.released&&current(),release(){if(rootReleased)return;rootReleased=true;record.drop();}});
 }finally{finish(ticket);finish(control);capture?.releaseData();if(!transferred){payload=null;pin?.release();metadata?.release();unsubscribeData?.();unsubscribeOwner?.();signal?.removeEventListener('abort',stop);}}
}

export function readOwnedPrivateRunManifest(manifest,result,scope){
 const record=manifest&&typeof manifest==='object'?sources.get(manifest):null;if(!record||record.released||record.payload.result!==result||record.scope.ledger!==scope?.ledger||record.scope.actorId!==scope?.actorId||record.scope.sessionToken!==scope?.sessionToken||!record.current())return null;
 return freeze({origin:record.origin,workspaceId:record.workspaceId,kind:record.kind,field:record.panel==='research'?'researchRuns':'analyses',counts:record.counts,async acquire({signal}={}){if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Private source cancellation signal required.');record.references++;let ticket,pin,transferred=false;try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(record.released||!record.current()||signal?.aborted)throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});const output=releasablePayloadHandle({manifest:record.payload.runManifest,result:record.payload.result,resultInput:record.payload.resultInput},{counts:record.counts,retirementSignal:record.controller.signal},()=>!record.released&&record.current(),()=>{pin.release();record.drop();});transferred=true;return output;}finally{finish(ticket);if(!transferred){pin?.release();record.drop();}}}});
}

/** Typed pending -> committed PRIVATE App-purpose handoff. Only the exact
 * already-copied immutable private member may enter. No DTO/native promotion,
 * payload clone, persisted copy or caller currentness override is introduced. */
export async function prepareOwnedPrivateRunAppPurpose(manifest,result,options={}){
 const {scope,signal}=options;
 if(Object.hasOwn(options,'isCurrent')||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Private App purpose uses its actual owner scope, not a currentness override.');
 const parent=manifest&&typeof manifest==='object'?sources.get(manifest):null;
 if(!parent||parent.released||parent.payload.result!==result||parent.scope!==scope||!parent.current())throw unavailable();
 if(signal?.aborted)throw abort();
 // Preserve the SAME already-funded immutable backing while the small control
 // grant waits. This changes an existing refcount only; fork metadata, scope
 // gate, live reader and identity are constructed only AFTER that grant.
 parent.references++;let ticket,metadata,owner,controller,unsubscribeActor,stopSignal,stopParent,stopOwner,transferred=false;
 try{
  const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:4});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});
  await wait(ticket.ready,signal?AbortSignal.any([signal,parent.controller.signal]):parent.controller.signal);
  if(parent.released||!parent.current()||signal?.aborted)throw abort();
  metadata=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});owner=readOwnedPrivateRunConsumerOwner(scope,parent.workspaceId);if(!owner)throw unavailable();
  controller=new AbortController();const rootController=new AbortController();let pending=true,released=false,references=1,rootReleased=false;
  const stop=()=>controller.abort();stopSignal=stop;stopParent=stop;stopOwner=stop;signal?.addEventListener('abort',stopSignal,{once:true});parent.controller.signal.addEventListener('abort',stopParent,{once:true});owner.retirementSignal.addEventListener('abort',stopOwner,{once:true});
  const current=()=>{if(released||controller.signal.aborted)return false;const ready=scope.ledger.owns(scope)&&workspaceFieldStore.actorAvailable(scope.actorId)&&workspaceFieldStore.actorVersion()===parent.actorEpoch&&owner.isCurrent()&&(!pending||parent.current())&&!signal?.aborted;if(!ready)controller.abort();return ready&&!controller.signal.aborted;};
  unsubscribeActor=workspaceFieldStore.subscribeActor(()=>{current();});if(!current())throw abort();
  const record={parent,scope,controller,rootRetirementSignal:rootController.signal,current,get rootReleased(){return rootReleased;},retain(){references++;},drop(){if(--references)return;released=true;controller.abort();unsubscribeActor();owner.retirementSignal.removeEventListener('abort',stopOwner);owner.release();parent.controller.signal.removeEventListener('abort',stopParent);signal?.removeEventListener('abort',stopSignal);metadata.release();parent.drop();}};
  const handle=freeze({origin:parent.origin,get phase(){return released?'released':controller.signal.aborted?'retired':pending?'pending':'committed';},get manifest(){return rootReleased?null:parent.payload.runManifest;},get result(){return rootReleased?null:parent.payload.result;},retirementSignal:controller.signal,isCurrent:()=>!rootReleased&&current(),commit(){if(rootReleased||!pending||!current())return false;pending=false;parent.controller.signal.removeEventListener('abort',stopParent);return true;},release(){if(rootReleased)return;rootReleased=true;appPurposes.delete(handle);rootController.abort();if(pending)controller.abort();record.drop();}});
  appPurposes.set(handle,record);transferred=true;return handle;
 }finally{finish(ticket);if(!transferred){unsubscribeActor?.();controller?.abort();if(stopOwner)owner?.retirementSignal.removeEventListener('abort',stopOwner);owner?.release();if(stopParent)parent.controller.signal.removeEventListener('abort',stopParent);if(stopSignal)signal?.removeEventListener('abort',stopSignal);metadata?.release();parent.drop();}}
}

export function readOwnedPrivateRunAppPurpose(handle,scope){
 const record=handle&&typeof handle==='object'?appPurposes.get(handle):null;
 if(!record||record.rootReleased||record.scope!==scope||!record.current())return null;
 const parent=record.parent;
 return freeze({origin:parent.origin,workspaceId:parent.workspaceId,kind:parent.kind,field:parent.panel==='research'?'researchRuns':'analyses',counts:parent.counts,async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Private App-purpose cancellation signal required.');
  if(record.rootReleased||!record.current())throw abort();record.retain();let ticket,pin;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,AbortSignal.any([record.controller.signal,record.rootRetirementSignal,...(signal?[signal]:[])]));if(record.rootReleased||!record.current()||signal?.aborted)throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});return releasablePayloadHandle({manifest:parent.payload.runManifest,result:parent.payload.result,resultInput:parent.payload.resultInput},{counts:parent.counts,retirementSignal:record.controller.signal},()=>record.current(),()=>{pin.release();record.drop();});}catch(error){pin?.release();record.drop();throw error;}finally{finish(ticket);}
 }});
}
