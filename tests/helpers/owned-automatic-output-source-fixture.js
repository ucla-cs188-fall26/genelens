import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../../shared/evidence-resource-governor.js';
import {createOwnedAutomaticOutputWorker} from '../../src/owned-automatic-output-worker.js';
import {evidenceRuntimePolicy} from '../../shared/evidence-runtime-policy.js';
export const automaticOutputZero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const zero=automaticOutputZero,capacity={readers:4,transientBytes:10000000,retainedBytes:10000000,rowSlots:1000000,keySlots:1000000};
const workerURL=new URL('../../src/automatic-analysis.worker.js',import.meta.url),source=(await readFile(workerURL,'utf8')).replace(/from\s+(['"])(\.\.?\/[^'"]+)\1/g,(_,quote,path)=>'from '+JSON.stringify(new URL(path,workerURL).href));let serial=0;
export const automaticOutputInput=()=>({owner:'original-owner',domain:'project',state:{genome:'custom',chrom:'source',start:100,sequence:'GAATTC'+'C'.repeat(54),reference:'GAATTC'+'C'.repeat(54)},settings:{motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false}});
// Actual canonical Worker SOURCE with structuredClone messages in a controlled
// Node host. This checks boundary/ledger composition, NOT native Worker origin,
// native clone allocation timing, termination or browser physical cleanup.
export async function automaticOutputSourceFixture(run,{policyName,mappedLayerCounts=false,ownedDelivery=false,ownedCacheReset=false,holdCacheAck=false,onDelivery,funding}={}){const policy=policyName?evidenceRuntimePolicy(policyName):null,previous={Worker:globalThis.Worker,self:globalThis.self},owner=new AbortController(),governor=funding?.governor??createEvidenceResourceGovernor(policy?.aggregate??{capacity,foregroundReserve:zero}),ledger=funding?.ledger??createGovernedEvidenceResourceLedger({governor,actorId:'original-owner',sessionToken:{},isCurrent:()=>!owner.signal.aborted,...(policy?.evidence??{capacity,foregroundReserve:zero})}),events=[],instances=[],cacheAcks=[],cacheAckHistory=[];let bodyDelivered;const bodyDelivery=new Promise(resolve=>{bodyDelivered=resolve;});
 const retireFunding=()=>owner.abort();funding?.signal?.addEventListener('abort',retireFunding,{once:true});if(funding?.signal?.aborted)owner.abort();
 class SourceWorker{
  constructor(url,options){assert.equal(url.href,workerURL.href);assert.deepEqual(options,{type:'module'});this.listeners=new Map();this.workerSelf={postMessage:message=>{events.push({direction:'worker',type:message.type,counts:message.counts});const cloned=structuredClone(message);const deliver=()=>queueMicrotask(()=>{for(const listener of this.listeners.get('message')??[])listener({data:cloned});if(cloned.type==='automatic-output-offer')setImmediate(bodyDelivered);});if(cloned.type==='automatic-cache-cleared')cacheAckHistory.push(deliver);if(holdCacheAck&&cloned.type==='automatic-cache-cleared')cacheAcks.push(deliver);else deliver();}};globalThis.self=this.workerSelf;this.ready=import('data:text/javascript;base64,'+Buffer.from('const self=globalThis.self;\n'+source+'\n// owned source boundary '+(++serial)).toString('base64'));instances.push(this);}
  addEventListener(type,listener){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(listener);}
  postMessage(message){events.push({direction:'main',type:message.type??'dispatch',used:{...governor.diagnostics().used}});const cloned=structuredClone(message);this.ready.then(()=>this.workerSelf.onmessage({data:cloned}));}
  terminate(){this.terminated=true;}
 }
 globalThis.Worker=SourceWorker;let boundary;const outputs=[],errors=[];
 const completion=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};let next=completion();
 try{boundary=createOwnedAutomaticOutputWorker({mappedLayerCounts,ownedDelivery,ownedCacheReset,ledger,ownerSignal:owner.signal,isOwnerCurrent:()=>!owner.signal.aborted&&(!funding||funding.isCurrent()===true),onMessage:message=>{onDelivery?.(message);outputs.push(message);next.resolve(message);},onError:error=>{errors.push(error);next.reject(error);}});await run({boundary,owner,governor,ledger,events,instances,outputs,errors,bodyDelivery,flushCacheAck:()=>cacheAcks.shift()?.(),replayCacheAck:index=>cacheAckHistory[index]?.(),pendingCacheAcks:()=>cacheAcks.length,receive:()=>next.promise,next:()=>{next=completion();return next.promise;}});}
 finally{owner.abort();boundary?.closeIdle();funding?.signal?.removeEventListener('abort',retireFunding);if(!funding){ledger.dispose();governor.dispose();}if(previous.Worker===undefined)delete globalThis.Worker;else globalThis.Worker=previous.Worker;if(previous.self===undefined)delete globalThis.self;else globalThis.self=previous.self;}
}
