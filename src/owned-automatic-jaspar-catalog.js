import {JASPAR_PINNED_CONSTRUCTION as inventory,constructOwnedPinnedJasparCatalog,verifiedJasparCatalog} from '../shared/jaspar-library.js';
import {automaticOutputConstructionWork} from '../shared/automatic-output-construction.js';
import {claimOwnedOriginalAutomaticFamily} from './owned-original-automatic-family.js';
import {readOwnedNavigationActorPurpose,readOwnedWorkspaceActorControlGovernor} from './owned-workspace-publication.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';

const catalogs=new WeakMap(),appCaches=new WeakMap(),freeze=Object.freeze,abort=()=>new DOMException('Original pinned JASPAR catalog retired.','AbortError');
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw RangeError('Pinned JASPAR construction exceeds safe accounting.');return value;};
const M=inventory.count,C=inventory.columns;
// Analytic bounds for the ORIGINAL parser output and its ORIGINAL UI provenance
// rows. No legacy parsed cache or caller profile DTO supplies these counts.
const urlUnits=inventory.idUnits+M*('https://jaspar.elixir.no/matrix/'.length+1);
const valueUnits=4*inventory.idUnits+2*inventory.nameUnits+urlUnits+4096;
const shape={objects:3*M+C+32,arrays:5*M+16,scalars:13*M+8*C+128,stringUnits:valueUnits+109*M+4*C+512,totalOwnKeys:27*M+9*C+128,totalOwnKeyUnits:147*M+14*C+512,maxOwnStringKeys:M+64,maxOwnKeyUnits:4*M+64,maxDepth:12};
shape.bytes=integer(6*(shape.stringUnits+shape.totalOwnKeyUnits)+32*shape.scalars+2*(shape.objects+shape.arrays+shape.totalOwnKeys)+32);
export const AUTOMATIC_JASPAR_CONSTRUCTION_BOUNDS=freeze(shape);
function cost(counts){
 const D=counts.bytes,K=counts.totalOwnKeys,N=counts.objects+counts.arrays,V=counts.scalars,S=counts.stringUnits,U=counts.totalOwnKeyUnits,control=estimateEvidenceEnvelope({intentUnits:0,aliasCount:128});
 const retainedBytes=integer(2*D+2*S+64*K+256*N+32*V+4096+control.retainedCost.retainedBytes),rows=integer(16*N+2*K+V+32+control.retainedCost.rowSlots);
 return {reservation:{readers:0,retainedBytes,transientBytes:integer(4*D+2*U+retainedBytes+12*inventory.byteLength+8*inventory.gzipBytes+8192+control.reservation.transientBytes),rowSlots:integer(rows+2*K+4*N+64+control.reservation.rowSlots),keySlots:integer(K+32+control.reservation.keySlots)},retained:{readers:0,transientBytes:0,retainedBytes,rowSlots:rows,keySlots:0}};
}
function finish(ticket){if(!ticket)return;const state=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(state))ticket.finish();}
function wait(promise,signal){return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});Promise.resolve(promise).then(value=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(value);},error=>{signal.removeEventListener('abort',stop);reject(error);});if(signal.aborted)stop();});}

// Separate lexical cell: no Native actor/family/scope/body can remain captured
// in the long-lived App backing after the original public parser is proven.
function appBacking(delivery,pin,counts,budget){
 const controller=new AbortController(),value=freeze({});let references=1,ownerLive=true;
 const drop=()=>{if(--references)return;const data=delivery,physical=pin;delivery=null;pin=null;budget=null;data.clear();physical.release();};
 const record={counts,budget,signal:controller.signal,borrow(){if(!ownerLive||controller.signal.aborted||!delivery)throw abort();references++;let live=true;return freeze({get library(){return live?delivery?.library:null;},release(){if(!live)return;live=false;drop();}});}};
 appCaches.set(value,record);
 return freeze({value,origin:'APP-PINNED-JASPAR-CACHE',sourceQualified:false,counts,retirementSignal:controller.signal,isCurrent:()=>ownerLive&&!controller.signal.aborted,
  release(){if(!ownerLive)return;ownerLive=false;controller.abort();record.budget=null;drop();},abandon(){this.release();}});
}

// Use a DEDICATED actual family: the P intake family's one-pending slot must not
// be canceled by independent catalog loading. No source/data arguments exist.
export async function prepareOwnedAutomaticJasparCatalog({family,scope,workspaceId,signal}={}){
 let claim=claimOwnedOriginalAutomaticFamily(family,scope,workspaceId),familySignal=family.retirementSignal;family=null;
 const controller=new AbortController();let actor,ticket,pin,delivery,graph,work,counts,record,budget,transferred=false,constructing=true,retired=false;
 const stop=()=>{retired=true;controller.abort();};claim.setCleanup(stop);
 const current=()=>{if(retired||controller.signal.aborted||!actor?.isCurrent()||constructing&&!claim?.isCurrent()){stop();return false;}return true;};
 const signals=[claim.signal,familySignal,signal];familySignal=null;
 const drop=()=>{stop();for(const value of signals)value?.removeEventListener('abort',stop);signals.length=0;const data=delivery,owner=actor,physical=pin;delivery=null;actor=null;pin=null;scope=null;data?.clear();owner?.release();physical?.release();};
 try{
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Pinned catalog cancellation signal required.');
  for(const value of signals){value?.addEventListener('abort',stop,{once:true});if(value?.aborted)stop();}
  await claim.waitForAdmission();if(controller.signal.aborted||!claim.isCurrent())throw abort();
  actor=readOwnedNavigationActorPurpose(scope,workspaceId);if(!actor)throw abort();actor.retirementSignal.addEventListener('abort',stop,{once:true});signals.push(actor.retirementSignal);
  const bound=cost(AUTOMATIC_JASPAR_CONSTRUCTION_BOUNDS);ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:bound.reservation});await wait(ticket.ready,controller.signal);if(!current())throw abort();
  // Grant BEFORE base64 decode, decompression, ORIGINAL parse and all profiles.
  // Do not race this promise against abort and refund running decoder buffers:
  // the finite pinned stream must actually finish/throw before cleanup ACK.
  delivery=await constructOwnedPinnedJasparCatalog({signal:controller.signal});if(!current())throw abort();
  graph={library:delivery.library,verification:delivery.verification};
  // This private graph came only from the pinned ORIGINAL parser: no getters,
  // user callbacks or borrowed mutable containers can reenter during a chunk.
  // The genuine owner is revalidated before EVERY quantum and publication;
  // lifecycle cancellation still checks the latched signal on every field.
  work=automaticOutputConstructionWork(graph,{workQuantum:2048,isCurrent:()=>!retired&&!controller.signal.aborted,freeze:true});
  for(;;){if(!current())throw abort();const step=work.next();if(step.done){counts=step.value;break;}await wait(new Promise(resolve=>setTimeout(resolve,0)),controller.signal);}
  work=null;graph=null;
  for(const key of Object.keys(AUTOMATIC_JASPAR_CONSTRUCTION_BOUNDS))if(!Number.isSafeInteger(counts[key])||counts[key]>AUTOMATIC_JASPAR_CONSTRUCTION_BOUNDS[key])throw Error('Pinned JASPAR output exceeded its original construction inventory.');
  if(!current()||verifiedJasparCatalog(delivery.library)!==delivery.verification)throw abort();
  pin=ticket.retainPhysical({token:freeze({}),cost:cost(counts).retained});
  budget=readOwnedWorkspaceActorControlGovernor(scope,workspaceId);if(!budget||!current())throw abort();
  record={scope,counts,references:3,current,delivery,budget:new WeakRef(budget),claimed:{app:false,worker:false},released:{cache:false,app:false,worker:false},promote:null};budget=null;
  const release=kind=>{if(record.released[kind])return;record.released[kind]=true;if(--record.references)return;record.scope=null;record.delivery=null;drop();};
  const claimRole=kind=>{if(!['app','worker'].includes(kind)||record.claimed[kind]||record.released[kind])return null;record.claimed[kind]=true;let live=true;return freeze({release(){if(!live)return;live=false;release(kind);}});};
  record.promote=()=>{
   if(!delivery||!pin||record.claimed.app||record.claimed.worker||record.references!==3||record.released.cache||!record.budget?.deref())throw abort();
   // Only immutable public codeasset output can take this path. It cannot be
   // used for Native DNA, imported profiles or a legacy/caller catalog object.
   stop();for(const signal of signals)signal?.removeEventListener('abort',stop);signals.length=0;
   const oldActor=actor;actor=null;scope=null;record.scope=null;oldActor.release();
   const data=delivery,physical=pin,budget=record.budget;delivery=null;pin=null;record.delivery=null;record.budget=null;record.promote=null;record.references=0;for(const kind of ['cache','app','worker'])record.released[kind]=true;
   return appBacking(data,physical,record.counts,budget);
  };
  const value=freeze({});catalogs.set(value,record);constructing=false;claim.complete();transferred=true;
  return freeze({value,origin:'ORIGINAL-PINNED-JASPAR-CATALOG',sourceQualified:false,counts,retirementSignal:controller.signal,isCurrent:current,get library(){return current()?delivery?.library:null;},claim:claimRole,
   retire:stop,release(){stop();release('cache');},abandon(){stop();release('cache');for(const kind of ['app','worker'])if(!record.claimed[kind])release(kind);}});
 }finally{
  family=null;familySignal=null;workspaceId=null;signal=null;budget=null;graph=null;work?.return();work=null;counts=null;
  if(!transferred){stop();if(record){record.scope=null;record.delivery=null;}drop();claim.cancel();claim.release();}
  finish(ticket);ticket=null;claim=null;
 }
}

export async function prepareOwnedAutomaticJasparAppCache(options){
 let source=await prepareOwnedAutomaticJasparCatalog(options);
 try{const record=catalogs.get(source.value);if(!record?.promote)throw abort();return record.promote();}
 finally{source.abandon();source=null;options=null;}
}

export async function prepareOwnedAutomaticJasparConsumer(cacheValue,{family,scope,workspaceId,signal}={}){
 let claim=claimOwnedOriginalAutomaticFamily(family,scope,workspaceId),familySignal=family.retirementSignal;family=null;
 const controller=new AbortController(),signals=[claim.signal,familySignal,signal];familySignal=null;let backing,actor,ticket,pin,record,transferred=false,constructing=true,retired=false;
 const stop=()=>{retired=true;controller.abort();};claim.setCleanup(stop);
 const current=()=>{if(retired||controller.signal.aborted||!actor?.isCurrent()||constructing&&!claim?.isCurrent()||!backing?.library){stop();return false;}return true;};
 const drop=()=>{stop();for(const value of signals)value?.removeEventListener('abort',stop);signals.length=0;const body=backing,owner=actor,physical=pin;backing=null;actor=null;pin=null;scope=null;body?.release();owner?.release();physical?.release();};
 try{
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Catalog consumer cancellation required.');
  for(const value of signals){value?.addEventListener('abort',stop,{once:true});if(value?.aborted)stop();}
  const cache=appCaches.get(cacheValue);cacheValue=null;
  if(!cache||cache.budget?.deref()!==readOwnedWorkspaceActorControlGovernor(scope,workspaceId))throw abort();
  // Private actual public backing held BEFORE the first consumer admission wait.
  backing=cache.borrow();signals.push(cache.signal);cache.signal.addEventListener('abort',stop,{once:true});if(cache.signal.aborted)stop();
  await claim.waitForAdmission();if(controller.signal.aborted||!claim.isCurrent())throw abort();
  actor=readOwnedNavigationActorPurpose(scope,workspaceId);if(!actor)throw abort();signals.push(actor.retirementSignal);actor.retirementSignal.addEventListener('abort',stop,{once:true});
  const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:160});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,controller.signal);if(!current())throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});
  record={scope,counts:cache.counts,current,delivery:{get library(){return backing?.library;}},references:4,claimed:{app:false,worker:false,profile:false},released:{owner:false,app:false,worker:false,profile:false}};
  const release=kind=>{if(record.released[kind])return;record.released[kind]=true;if(--record.references)return;record.scope=null;record.delivery=null;drop();};
  const value=freeze({});catalogs.set(value,record);constructing=false;claim.complete();transferred=true;
  return freeze({value,origin:'SCOPED-PINNED-JASPAR-CONSUMER',sourceQualified:false,counts:record.counts,retirementSignal:controller.signal,isCurrent:current,get library(){return current()?backing.library:null;},
   claim(kind){if(!['app','worker','profile'].includes(kind)||record.claimed[kind]||record.released[kind])return null;record.claimed[kind]=true;let live=true;return freeze({release(){if(!live)return;live=false;release(kind);}});},completePublication(){release('owner');},abandon(){stop();release('owner');for(const kind of ['app','worker','profile'])if(!record.claimed[kind])release(kind);}});
 }finally{cacheValue=null;family=null;familySignal=null;workspaceId=null;signal=null;if(!transferred){stop();if(record){record.scope=null;record.delivery=null;}drop();claim.cancel();claim.release();}finish(ticket);ticket=null;claim=null;}
}

// Cleanup ownership only, never current read/source permission. Once a real
// parsed input enters this Worker incarnation, its cache/dispatch can retain it
// after the selected collection changes. Do not revive a released claim slot.
export function hasOwnedAutomaticJasparWorkerBorrow(value){
 const record=catalogs.get(value);value=null;return !!record&&record.claimed.worker===true&&record.released.worker===false;
}
export function readOwnedAutomaticJasparCatalog(value,scope){
 const record=catalogs.get(value);value=null;if(!record||record.scope!==scope||!record.current())return null;scope=null;
 return freeze({sourceQualified:false,counts:record.counts,isCurrent:record.current,get library(){return record.current()?record.delivery?.library:null;}});
}
