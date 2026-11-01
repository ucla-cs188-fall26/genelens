import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {createGovernedReferenceStore} from './reference-store-resources.js';
import {observeReferenceTiming} from './reference-timing-observer.js';
import {recordReferenceStoreCause,referenceStoreDiagnosticEnabled} from './reference-store-cause-diagnostic.js';

const purposes=new Set(['visible-sequence','motif-halo','transcript-flank','prefetch']);
const coverageOwners=new WeakMap();
const snapshotRetired=()=>new DOMException('Reference presentation snapshot retired.','AbortError');
const presentationUnavailable=()=>Object.assign(Error('Reference presentation bookkeeping is outside the declared store envelope.'),{name:'ResourceLimitError'});
const timingPlans=new WeakMap();
export function readReferenceTimingPlan(plan){const entry=plan&&timingPlans.get(plan);try{return entry?.lifetime.current?.()===true?entry.descriptor:null;}catch{return null;}}
export function referenceTimingPlanMatches(plan,clock,generation){const entry=plan&&timingPlans.get(plan);return !!readReferenceTimingPlan(plan)&&entry.clock===clock&&entry.generation===generation;}
function timingLifetime(current,conflicts,key){return {current:()=>current()&&!conflicts.has(key)};}
const intentPredicates=new WeakMap();
// Equality of two ORIGINAL live store-source owners, never DTO/content equality.
export function referenceSequenceCoverageSharesSource(first,second){const a=coverageOwners.get(first),b=coverageOwners.get(second);return !!a&&!!b&&a.sourceIdentity===b.sourceIdentity&&a.actorId===b.actorId&&a.isCurrent()&&b.isCurrent();}
export function scopeReferenceSequenceCoverage(value,isCurrent){
 const owner=coverageOwners.get(value);if(!owner||typeof isCurrent!=='function')throw Error('Verified coverage and intent authority required.');
 let predicates=intentPredicates.get(owner.isCurrent);if(!predicates){predicates=new WeakMap();intentPredicates.set(owner.isCurrent,predicates);}let predicate=predicates.get(isCurrent);if(!predicate){predicate=()=>owner.isCurrent()&&isCurrent();predicates.set(isCurrent,predicate);}
 const scoped=Object.freeze({...value});coverageOwners.set(scoped,{...owner,isCurrent:predicate,...(owner.captureBacking?{captureBacking:options=>{if(!predicate())return Promise.reject(snapshotRetired());return owner.captureBacking(options);}}:{}),acquire:input=>{if(!predicate())throw Error('Reference intent retired.');return owner.acquire(input);}});return scoped;
}
// Physical ownership only: exact governed ready consumer snapshot, never a DTO
// registrar, READ renewal, refetch or biological/source qualification.
export function referenceStreamReceiverMatches(control,value){const owner=value&&typeof value==='object'?coverageOwners.get(value):null;return !!owner?.ownsControl?.(control);}
export async function prepareReferenceStreamReceiverControl(value,{signal}={}){
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native reference receiver cancellation required.');
 let owner=value&&typeof value==='object'?coverageOwners.get(value):null;
 if(!owner||!owner.isCurrent())throw snapshotRetired();
 if(!owner.captureControl){if(owner.presentationUnavailable)throw presentationUnavailable();throw snapshotRetired();}
 const pending=owner.captureControl({signal}),reference=new WeakRef(value);owner=null;value=null;
 const control=await pending;
 const current=reference.deref();if(signal?.aborted||!current||!coverageOwners.get(current)?.isCurrent()){control.release();throw snapshotRetired();}
 return control;
}
export function retainReferencePresentationRootBacking(value,{signal}={}){
 const owner=value&&typeof value==='object'?coverageOwners.get(value):null;value=null;
 if(!owner)return Promise.reject(TypeError('Original governed ready reference coverage required.'));
 if(!owner.captureBacking)return Promise.reject(owner.presentationUnavailable?presentationUnavailable():TypeError('Original governed ready reference coverage required.'));
 if(!owner.isCurrent())return Promise.reject(snapshotRetired());
 return owner.captureBacking({signal,readCurrent:owner.isCurrent,stream:true,retirementControl:true});
}
export function retainReferenceCoverageStreamBacking(value,{signal}={}){
 const owner=value&&typeof value==='object'?coverageOwners.get(value):null;value=null;
 if(!owner)return Promise.reject(TypeError('Original governed ready reference coverage required.'));
 if(!owner.captureBacking)return Promise.reject(owner.presentationUnavailable?presentationUnavailable():TypeError('Original governed ready reference coverage required.'));
 if(!owner.isCurrent())return Promise.reject(snapshotRetired());
 return owner.captureBacking({signal,readCurrent:owner.isCurrent,stream:true});
}
export function retainReferenceCoverageChildBacking(value,{signal}={}){
 const owner=value&&typeof value==='object'?coverageOwners.get(value):null;value=null;
 if(!owner)return Promise.reject(TypeError('Original governed ready reference coverage required.'));
 if(!owner.captureBacking)return Promise.reject(owner.presentationUnavailable?presentationUnavailable():TypeError('Original governed ready reference coverage required.'));
 if(!owner.isCurrent())return Promise.reject(snapshotRetired());
 return owner.captureBacking({signal,readCurrent:owner.isCurrent,stream:true,child:true});
}
// Only the actual reference-preview constructor uses this priced child origin.
// Its copied excerpt is bounded to the original200 bases; source labels are
// priced from the genuine consumer query by the governed adapter.
export function retainReferenceCoveragePreviewBacking(value,{signal}={}){
 const owner=value&&typeof value==='object'?coverageOwners.get(value):null;value=null;
 if(!owner?.captureBacking)return Promise.reject(snapshotRetired());
 if(!owner.isCurrent())return Promise.reject(snapshotRetired());
 return owner.captureBacking({signal,readCurrent:owner.isCurrent,stream:true,child:true,preview:true});
}
export function retainReferenceCoverageBacking(value,{signal}={}){
 const owner=value&&typeof value==='object'?coverageOwners.get(value):null;value=null;
 if(!owner)return Promise.reject(TypeError('Original governed ready reference coverage required.'));
 if(!owner.captureBacking)return Promise.reject(owner.presentationUnavailable?presentationUnavailable():TypeError('Original governed ready reference coverage required.'));
 if(!owner.isCurrent())return Promise.reject(snapshotRetired());
 return owner.captureBacking({signal,readCurrent:owner.isCurrent});
}
/** JSON/provider payloads cannot manufacture this private in-process brand. */
export function readReferenceSequenceCoverage(value,{genome,chrom,actorId}={}){
 const owner=value&&coverageOwners.get(value);
 if(!owner||typeof actorId!=='string'||owner.actorId!==actorId||value.source?.assembly!==genome||value.chrom!==chrom||value.status==='failed'||value.status==='cancelled'||!owner.isCurrent())return null;
 return {snapshot:value,isCurrent:owner.isCurrent,acquire:owner.acquire};
}
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
const bytes=value=>JSON.stringify(value).length*2;
function sourceIdentity(source){
 if(source?.provider!=='UCSC'||typeof source.assembly!=='string'||!source.assembly.length||source.assembly.length>80||!Object.hasOwn(source,'hubUrl')||!(source.hubUrl===null||typeof source.hubUrl==='string'&&source.hubUrl.length<=2048)||!(source.version===null||typeof source.version==='string'&&source.version.length>0&&source.version.length<=256))throw Error('Explicit reference source identity is required.');
 if(source.hubUrl!==null){const url=new URL(source.hubUrl);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('Unsupported reference hub identity.');}
 return {provider:source.provider,assembly:source.assembly,hubUrl:source.hubUrl,version:source.version};
}
function queryIdentity(query,maxBases){
 const source=sourceIdentity(query.source);
 if(typeof query.chrom!=='string'||!query.chrom.length||query.chrom.length>256||!Number.isSafeInteger(query.start)||!Number.isSafeInteger(query.end)||query.start<0||query.end<=query.start||query.end>5e9||query.end-query.start>maxBases)throw Error('Invalid bounded reference interval.');
 return {source,chrom:query.chrom,start:query.start,end:query.end,key:JSON.stringify([source,query.chrom])};
}
function subtract(start,end,coverage){
 const missing=[];let cursor=start;
 for(const part of coverage.slice().sort((a,b)=>a.start-b.start||a.end-b.end)){
  if(part.end<=cursor||part.start>=end)continue;
  if(part.start>cursor)missing.push({start:cursor,end:Math.min(end,part.start)});
  cursor=Math.max(cursor,Math.min(end,part.end));
 }
 if(cursor<end)missing.push({start:cursor,end});return missing;
}

/** One explicit actor/session factory; no process-global private cache. */
export function createReferenceSequenceStore(options={}){
 if(Object.hasOwn(options,'dependencyScope')&&!Object.hasOwn(options,'resources'))throw TypeError('Captured dependency scope requires governed resources.');
 // Absence deliberately preserves legacy callers. Explicit pending/invalid
 // resources must never silently downgrade an intended governed invocation.
 return Object.hasOwn(options,'resources')?createGovernedReferenceStore(options,createCoreReferenceStore):createCoreReferenceStore(options);
}
function createCoreReferenceStore({actorId,sessionToken,request,maxBytes=8*1024*1024,maxPending=16,maxConsumers=64,maxSnapshotBytes=8*1024*1024,maxRequestBases=100000,now=()=>new Date().toISOString(),isCurrent=()=>true}={},hooks=null){
 const trace=(event,task,consumer,cause=null,status=null)=>{if(referenceStoreDiagnosticEnabled(globalThis.window)){const query=task?.query??consumer.query;recordReferenceStoreCause(globalThis.window,{event,cause,status,task,consumer,source:query.source,start:query.start,end:query.end,generation:consumer?.generation,purpose:consumer?.purpose,ordinary:consumer?.consumerId==='automatic-transcript-flank',subscribers:task?.subscribers.size});}};
 if(typeof actorId!=='string'||!actorId.length||!sessionToken||typeof sessionToken!=='object'||typeof request!=='function')throw Error('Reference store requires explicit actor/session ownership and transport.');
 for(const value of [maxBytes,maxPending,maxConsumers,maxSnapshotBytes,maxRequestBases])if(!Number.isSafeInteger(value)||value<=0)throw Error('Invalid reference store bound.');
 const cache=new Map(),tasks=new Set(),consumers=new Set(),conflicts=new Set(),sourcePredicates=new Map();let cacheBytes=0,reservedBytes=0,serial=0,disposed=false,publicationErrors=0;let physicalSnapshots=null;
 const current=()=>{try{return !disposed&&isCurrent()===true;}catch{return false;}};
 const brand=(value,consumer=null)=>{const key=value.source?JSON.stringify([value.source,value.chrom]):null;let predicate=sourcePredicates.get(key);if(!predicate){if(sourcePredicates.size>=64)sourcePredicates.delete(sourcePredicates.keys().next().value);predicate=()=>current()&&!conflicts.has(key);sourcePredicates.set(key,predicate);}const eligible=!!consumer&&!!hooks?.captureSnapshotBacking&&value.status==='ready',funded=eligible&&hooks.presentationSupported(),consumerReference=funded?new WeakRef(consumer):null;consumer=null;coverageOwners.set(value,{actorId,sourceIdentity:predicate,isCurrent:predicate,...(eligible&&!funded?{presentationUnavailable:true}:{}),...(consumerReference?{ownsControl:value=>hooks.ownsPresentationControl(value),captureControl:options=>{const live=consumerReference.deref();return live&&!live.released&&predicate()?hooks.capturePresentationControl(options,live):Promise.reject(snapshotRetired());},captureBacking:options=>{const live=consumerReference.deref();return live&&!live.released?captureBacking(live,value,options):Promise.reject(snapshotRetired());}}:{}),acquire:input=>{if(!predicate())throw Error('Reference source authority retired.');return acquire({...input,source:value.source,chrom:value.chrom});}});return value;};
 const remove=key=>{const entry=cache.get(key);if(entry){cacheBytes-=entry.bytes;cache.delete(key);}};
 const chunksFor=key=>[...cache.values()].filter(entry=>entry.chunk.key===key).map(entry=>entry.chunk);
 const knownChunks=key=>[...new Set([...chunksFor(key),...[...consumers].flatMap(consumer=>consumer.chunks.filter(chunk=>chunk.key===key))])];
 function snapshot(query,extra=[]){
  const available=[...new Set([...knownChunks(query.key),...extra.filter(chunk=>chunk.key===query.key)])].filter(chunk=>chunk.end>query.start&&chunk.start<query.end).sort((a,b)=>a.start-b.start||b.end-a.end);
  const slices=[];let cursor=query.start;
  for(const chunk of available){const start=Math.max(cursor,query.start,chunk.start),end=Math.min(query.end,chunk.end);if(end<=start)continue;slices.push({start,end,sequence:chunk.sequence.slice(start-chunk.start,end-chunk.start),provenance:chunk.provenance});cursor=end;}
  const missing=subtract(query.start,query.end,slices),versions=new Set(slices.map(slice=>slice.provenance.sourceVersion).filter(Boolean));
  const conflict=conflicts.has(query.key)||versions.size>1;
  const status=conflict?'failed':!missing.length?'ready':slices.length?'partial':'unloaded';
  return freeze({status,source:{...query.source},chrom:query.chrom,start:query.start,end:query.end,slices,missing,provenance:slices.map(slice=>slice.provenance),...(status==='ready'?{sequence:slices.map(slice=>slice.sequence).join('')}:{}),sourceVersion:!conflict&&versions.size===1&&slices.every(slice=>slice.provenance.versionStatus==='verified')?[...versions][0]:null,versionStatus:slices.length&&slices.every(slice=>slice.provenance.versionStatus==='verified')?'verified':'unverified',...(conflict?{error:'Conflicting reference sequence or provider versions; coverage is not coherent.'}:{}),limitation:'Payload identity is verified; unknown provider versions are not an upstream version guarantee.'});
 }
 function lookup(input){
  const query=queryIdentity(input,Math.max(maxRequestBases,Math.floor(maxSnapshotBytes/4))),observer=Object.getOwnPropertyDescriptor(input,'onTiming')?.value;
  const unloaded=()=>freeze({status:'unloaded',slices:[],missing:[{start:query.start,end:query.end}],provenance:[]});
  if(!current())return unloaded();
  observeReferenceTiming(observer,'cache-lookup-start');if(!current())return unloaded();
  for(const [key,entry]of [...cache])if(entry.chunk.key===query.key&&entry.chunk.end>query.start&&entry.chunk.start<query.end){cache.delete(key);cache.set(key,entry);}
  const value=snapshot(query);observeReferenceTiming(observer,'cache-lookup-end');if(!current())return unloaded();
  observeReferenceTiming(observer,value.status==='ready'?'cache-hit':value.status==='failed'?'cache-unavailable':'cache-miss');
  return current()?value:unloaded();
 }
 function validatePayload(query,body){
  if(body?.genome!==query.source.assembly||body.chrom!==query.chrom||body.start!==query.start||body.end!==query.end||typeof body.sequence!=='string'||body.sequence.length!==query.end-query.start||!/^[ACGTRYSWKMBDHVN]+$/i.test(body.sequence))throw Error('Reference response identity, bounds or exact DNA payload is invalid.');
  if((body.hubUrl??null)!==query.source.hubUrl||body.source!=='UCSC')throw Error('Reference response does not verify the requested provider/hub source.');
  if(body.sourceVersion!==undefined&&body.sourceVersion!==null&&(typeof body.sourceVersion!=='string'||!body.sourceVersion.length||body.sourceVersion.length>256))throw Error('Invalid reference provider version.');
  const sourceVersion=body.sourceVersion??null;
  if(query.source.version!==null&&sourceVersion!==query.source.version)throw Error('Reference response does not verify the requested provider version.');
  return sourceVersion;
 }
 function markConflict(key){if(!conflicts.has(key)&&conflicts.size>=64)dispose();else conflicts.add(key);}
 function admit(task,body){
  const query=task.query,sourceVersion=validatePayload(query,body);
  const receivedAt=now();if(typeof receivedAt!=='string'||receivedAt.length>64||!Number.isFinite(Date.parse(receivedAt)))throw Error('Invalid bounded reference receipt time.');
  const sequence=body.sequence.toUpperCase(),provenance=freeze({source:{...query.source},sourceVersion,versionStatus:sourceVersion!==null?'verified':'unverified',fetchedAt:typeof body.fetchedAt==='string'&&body.fetchedAt.length<=64&&Number.isFinite(Date.parse(body.fetchedAt))?body.fetchedAt:null,receivedAt,sequenceHash:bytesToHex(sha256(new TextEncoder().encode(sequence)))});
  const chunk=freeze({key:query.key,start:query.start,end:query.end,sequence,provenance});
  for(const prior of knownChunks(query.key)){
   const start=Math.max(prior.start,chunk.start),end=Math.min(prior.end,chunk.end);
   if(prior.provenance.sourceVersion&&sourceVersion&&prior.provenance.sourceVersion!==sourceVersion||end>start&&prior.sequence.slice(start-prior.start,end-prior.start)!==sequence.slice(start-chunk.start,end-chunk.start)){
    markConflict(query.key);throw Error('Conflicting overlapping reference chunks.');
   }
  }
  const cost=bytes(chunk);
  if(cost<=maxBytes){while(cacheBytes+cost>maxBytes||cache.size>=64)remove(cache.keys().next().value);cache.set(++serial,{chunk,bytes:cost});cacheBytes+=cost;}
  return chunk;
 }
 function consumerSnapshot(consumer){
  const value=snapshot(consumer.query,consumer.chunks),{sequence,...withoutSequence}=value;
  const resource=hooks?.resourceState(consumer),dependency=hooks?.dependencyState?.(consumer),finish=value=>freeze(resource||dependency?{...value,...(resource?{resourceState:resource}:{}),...(dependency?{dependencyState:dependency}:{})}:value);
  if(consumer.released)return finish({...withoutSequence,status:'cancelled'});
  if(consumer.error&&value.status!=='ready')return finish({...withoutSequence,status:value.status==='failed'?'failed':value.slices.length?'partial':'failed',error:consumer.error,loading:consumer.tasks.size>0});
  return finish({...value,loading:consumer.tasks.size>0,...(consumer.publicationError?{publicationError:true}:{})});
 }
 function notify(consumer){if(!consumer.released&&consumer.onUpdate){try{consumer.onUpdate(brand(consumerSnapshot(consumer),consumer));}catch{consumer.publicationError=true;publicationErrors++;}}}
 function settle(consumer){
  if(consumer.done||consumer.tasks.size)return;
  consumer.done=true;const value=consumerSnapshot(consumer);trace('consumer-settled',null,consumer,null,value.status);consumer.resolve(value);
 }
 async function captureBacking(consumer,value,{signal,readCurrent,stream=false,child=false,retirementControl=false,preview=false}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native reference snapshot cancellation required.');
  if(!current()||!readCurrent()||consumer.released||value.status!=='ready'||signal?.aborted)throw snapshotRetired();
  // This distinct ready snapshot remains in the ORIGINAL snapshot budget even
  // when the producer consumer leaves. The store/policy bounds never increase.
  if(hooks?.presentationSupported?.()!==true)throw presentationUnavailable();
  const amount=4*(consumer.query.end-consumer.query.start);
  if((physicalSnapshots?.size??0)>=maxConsumers||reservedBytes+amount>maxSnapshotBytes)throw Object.assign(Error('Reference presentation snapshot exceeds the original snapshot budget.'),{name:'ResourceLimitError'});
  const marker={amount};(physicalSnapshots??=new Set()).add(marker);reservedBytes+=amount;value=null;
  let backing=null,accepted=false;
  const drop=()=>{if(physicalSnapshots.delete(marker))reservedBytes-=amount;};
  try{
   // The governed hook captures its original pool BEFORE its metadata wait.
   backing=await hooks.captureSnapshotBacking({signal,stream,child,retirementControl,preview},consumer);
   if(signal?.aborted||!current()||!readCurrent()||consumer.released)throw snapshotRetired();
   const reference=new WeakRef(consumer);consumer=null;let live=true,readable=true,bodyLive=true;
   const releaseBody=()=>{if(!live||!bodyLive)return;bodyLive=false;readable=false;readCurrent=null;drop();backing.releaseBody();};
   const output=Object.freeze({isCurrent:()=>{const held=reference.deref();if(!readable)return false;const ready=live&&!!held&&current()&&readCurrent()&&!held.released;if(!ready)readable=false;return ready;},...(stream?{releaseBody,prepareProducerControl(options){if(!live||!bodyLive||!readable||!readCurrent())return Promise.reject(snapshotRetired());return backing.prepareProducerControl(options);},ownsProducerControl:value=>live&&backing.ownsProducerControl(value),prepareRenderControl(options){if(!live||!bodyLive||!readable||!readCurrent())return Promise.reject(snapshotRetired());return backing.prepareRenderControl(options);}}:{}),release(){if(!live)return;live=false;bodyLive=false;readable=false;readCurrent=null;drop();const held=backing;backing=null;held.release();}});accepted=true;return output;
  }finally{if(!accepted){readCurrent=null;value=null;consumer=null;drop();backing?.release();}}
 }
 function release(consumer,cause='explicit-release'){
  if(consumer.released)return;consumer.released=true;if(consumer.timingLifetime)consumer.timingLifetime.current=null;consumer.signal?.removeEventListener('abort',consumer.abort);
  consumers.delete(consumer);reservedBytes-=consumer.reserved;
  trace('consumer-release',null,consumer,cause);
  for(const task of consumer.tasks){task.subscribers.delete(consumer);hooks?.released(task,consumer);if(!task.subscribers.size){trace('task-cancelled',task,consumer,'last-consumer');tasks.delete(task);task.cancelled=true;task.controller.abort();}}
  consumer.tasks.clear();settle(consumer);consumer.chunks=[];
 }
 function start(task){
  Promise.resolve().then(async()=>{
   if(!current()){dispose();return;}if(task.cancelled||!task.subscribers.size)return;
   try{
    const body=await (hooks?hooks.request(task,request):request({...task.query,signal:task.controller.signal,purpose:task.purpose,onTiming:stage=>{for(const consumer of [...task.subscribers])if(current()&&!task.cancelled&&!consumer.released)observeReferenceTiming(consumer.onTiming,stage);}}));
    if(!current()){dispose();return;}if(task.cancelled||!task.subscribers.size)return;
    const chunk=admit(task,body);trace('task-admitted',task,null);hooks?.admitted(task,body,chunk);for(const consumer of task.subscribers)consumer.chunks.push(chunk);
   }catch(error){if(!task.cancelled&&!hooks?.resourceFailure(task,error))for(const consumer of task.subscribers)consumer.error=String(error?.message||'Reference request failed.').slice(0,1024);}
   finally{hooks?.finished(task);tasks.delete(task);for(const consumer of task.subscribers){consumer.tasks.delete(task);notify(consumer);settle(consumer);}task.subscribers.clear();}
  });
 }
 function acquire(input){
  if(Object.hasOwn(input,'dependencyContext'))throw TypeError('Transport dependency context is factory-owned.');
  const dependency=Object.hasOwn(input,'dependency')?hooks?.dependency?.(input):null;
  if(Object.hasOwn(input,'dependency')&&!dependency)throw TypeError('Captured governed dependency context required.');
  if(!current())throw Error('Reference store is retired.');const query=queryIdentity(input,Math.max(maxRequestBases,Math.floor(maxSnapshotBytes/4)));
  if(typeof input.consumerId!=='string'||!input.consumerId.length||input.consumerId.length>128||!input.generation||typeof input.generation!=='object'||!purposes.has(input.purpose))throw Error('Explicit reference consumer, generation and purpose required.');
  if(input.signal!==undefined&&!(input.signal instanceof AbortSignal))throw Error('A native cancellation signal is required.');
  // Conservative retained snapshot accounting, not a JS heap-size guarantee.
  const reserved=4*(query.end-query.start)+16384*(64+maxPending);
  if(consumers.size>=maxConsumers||reservedBytes+reserved>maxSnapshotBytes)throw Error('Reference consumer snapshot budget exhausted.');
  const retained=knownChunks(query.key).filter(chunk=>chunk.end>query.start&&chunk.start<query.end);
  if(retained.length>64)throw Error('Reference coverage fragmentation exceeds its snapshot bound.');
  const timingObserver=Object.getOwnPropertyDescriptor(input,'onTiming')?.value;
  const planObserver=Object.getOwnPropertyDescriptor(input,'onTimingPlan')?.value,physicalObserver=Object.getOwnPropertyDescriptor(input,'onPhysicalTiming')?.value;
  const physicalPending=[];let physicalReady=false,plan=null;
  const lifetime=hooks&&input.purpose==='visible-sequence'&&typeof planObserver==='function'&&typeof physicalObserver==='function'?timingLifetime(current,conflicts,query.key):null;
  const publishPhysical=(token,stage,atMs)=>{if(!lifetime?.current?.()||consumer.released)return;if(!physicalReady){physicalPending.push([token,stage,atMs]);return;}try{const result=physicalObserver(plan,token,stage,atMs);Promise.resolve(result).catch(()=>{});}catch{}};
  const timingPending=typeof timingObserver==='function'?[]:null;let timingReady=false;
  let resolve;const ready=new Promise(yes=>{resolve=yes;}),consumer={query,resolve,tasks:new Set(),chunks:retained,released:false,done:false,reserved,signal:input.signal,consumerId:input.consumerId,generation:input.generation,purpose:input.purpose,dependency,onUpdate:typeof input.onUpdate==='function'?input.onUpdate:null,
   timingLifetime:lifetime,onPhysicalTiming:lifetime?publishPhysical:null,
   onTiming:timingPending?stage=>{if(consumer.released||!current())return;if(!timingReady)timingPending.push(stage);else observeReferenceTiming(timingObserver,stage);}:null};
  const initial=snapshot(query),missing=initial.missing,existing=[...tasks].filter(task=>!task.cancelled&&task.query.key===query.key&&missing.some(part=>task.query.end>part.start&&task.query.start<part.end)),gaps=missing.flatMap(part=>subtract(part.start,part.end,existing.map(task=>task.query))),needed=[];
  for(const gap of gaps)for(let start=gap.start;start<gap.end;start+=maxRequestBases){if(tasks.size+needed.length>=maxPending)throw Error('Reference pending request budget exhausted.');needed.push({start,end:Math.min(gap.end,start+maxRequestBases)});}
  if(tasks.size+needed.length>maxPending)throw Error('Reference pending request budget exhausted.');
  consumers.add(consumer);reservedBytes+=reserved;
  try{
   for(const task of existing){task.subscribers.add(consumer);consumer.tasks.add(task);if(input.purpose==='visible-sequence')task.purpose=input.purpose;hooks?.subscribed(task,consumer);trace('consumer-joined',task,consumer);}
   for(const part of needed){const task={query:{...query,...part},controller:new AbortController(),subscribers:new Set([consumer]),purpose:input.purpose,cancelled:false};tasks.add(task);consumer.tasks.add(task);hooks?.subscribed(task,consumer);trace('task-created',task,consumer);start(task);}
  }catch(error){release(consumer,'acquire-failed');throw error;}
  consumer.abort=()=>release(consumer,'signal-abort');input.signal?.addEventListener('abort',consumer.abort,{once:true});if(input.signal?.aborted)release(consumer,'signal-abort');
  if(lifetime?.current?.()&&!consumer.released){
   const groups=[...consumer.tasks].map(task=>hooks.describeTiming(task,consumer));
   if(groups.every(Boolean)&&initial.status!=='failed'){
    plan=Object.freeze({});timingPlans.set(plan,{lifetime,clock:hooks.timingClock,generation:input.generation,descriptor:Object.freeze({kind:'visible-sequence-required-set',complete:true,cacheOnly:missing.length===0,groups:Object.freeze(groups)})});
    try{Promise.resolve(planObserver(plan)).catch(()=>{});}catch{}
   }else lifetime.current=null;
  }
  physicalReady=true;
  if(plan)for(const event of physicalPending)publishPhysical(...event);
  physicalPending.length=0;
  // A queued timing observer may synchronously dispose this store. Publish only
  // after native listener ownership exists, so retirement cannot attach it late.
  timingReady=true;
  if(timingPending){for(const stage of timingPending)if(!consumer.released&&current())observeReferenceTiming(timingObserver,stage);timingPending.length=0;}
  if(!consumer.released)settle(consumer);
  return {ready,snapshot:()=>consumerSnapshot(consumer),coverage:()=>brand(consumerSnapshot(consumer),consumer),release:()=>release(consumer)};
 }
 function dispose(){if(disposed)return;disposed=true;for(const consumer of [...consumers])release(consumer,'store-disposed');for(const key of [...cache.keys()])remove(key);conflicts.clear();sourcePredicates.clear();hooks?.dispose();}
 function coverage(input){return brand(lookup(input));}
 hooks?.connect({notify,validatePayload,markConflict});
 return {lookup,acquire,coverage,dispose,stats:()=>freeze({bytes:cacheBytes,maxBytes,entries:cache.size,pending:tasks.size,consumers:consumers.size,reservedSnapshotBytes:reservedBytes,maxSnapshotBytes,publicationErrors,disposed})};
}
