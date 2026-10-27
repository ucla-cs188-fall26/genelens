import {readOwnedWorkspacePublication} from './owned-workspace-publication.js';
import {prepareOwnedWorkspaceImportProjection} from './owned-reference-import-projection.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {estimateTranscriptEnumeration} from './owned-transcript-catalogue-preparation.js';
import {assertTranscriptCoercionEnvironment} from '../shared/transcript-catalogue-work.js';
import {collectTranscriptContextModelsWork,projectTranscriptContextModelsWork} from '../shared/transcript-context.js';
import {createProjectionWorkScope} from '../shared/projection-work.js';
import {createEvidencePayloadOwnership,isEvidencePayloadOwnership} from './evidence-payload-ownership.js';

const publications=new WeakMap(),own=Object.getOwnPropertyDescriptor;
const abort=()=>new DOMException('Canonical workspace source retired.','AbortError');
const unavailable=()=>Object.assign(Error('Complete canonical workspace source is unavailable.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Canonical source accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
const sum=(...values)=>integer(values.reduce((total,value)=>total+integer(value),0));
function finish(ticket){if(!ticket)return;const state=ticket.snapshot().status;ticket.release();if(state==='admitted'||state==='retiring')ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
const fields=['geometry','recordStart','recordEnd','overflow','kind','overlays','genes','track','sourceRecordId','referenceAnchor','coordinateDomain','domain','txStart','txEnd','chromStart','chromEnd','mappedSegments','sourceRecordKey','sourceVersion','provenance','transcriptSource','transcriptId','blockStarts','blockSizes','exons','start','end','referenceStart','referenceEnd','contig','toJSON','cdsSegments','stopCodonSegments','diagnostics','status','phase'];
const intrinsics=[[globalThis,['Map','Set']],[Map.prototype,['get','set','values',Symbol.iterator]],[Set.prototype,['add','has','values',Symbol.iterator]],[JSON,['stringify']],[Array.prototype,['sort','entries','find','flatMap','every','reduce']],[Math,['min']]].flatMap(([object,keys])=>keys.map(key=>({object,key,before:own(object,key)})));
function environment(){assertTranscriptCoercionEnvironment();for(const proto of [Object.prototype,Array.prototype,String.prototype,Number.prototype,Boolean.prototype])for(const key of fields)if(own(proto,key))throw unavailable();for(const item of intrinsics){const after=own(item.object,item.key),before=item.before;if(!after||!before||after.value!==before.value||after.get!==before.get||after.set!==before.set||after.writable!==before.writable||after.enumerable!==before.enumerable||after.configurable!==before.configurable)throw unavailable();}}
export function assertCanonicalConstructionEnvironment(){environment();}
async function run(work,{check,signal,schedule}){try{for(;;){check();const next=work.next();check();if(next.done)return next.value;await wait(schedule(next.value),signal);check();}}finally{work.return();}}

// Full original working source only. No viewport selection, nearest-model cap,
// history/draft substitution, overview guess, or caller-owned track registrar.
export async function prepareOwnedWorkspaceCanonicalCatalogue(workspace,{scope:providedScope,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 if(typeof isCurrent!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Captured canonical source and bounded scheduler required.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native canonical cancellation signal required.');
 const scope=Object.freeze({ledger:providedScope?.ledger,actorId:providedScope?.actorId,sessionToken:providedScope?.sessionToken}),input=readOwnedWorkspacePublication(workspace,scope);if(!input)throw unavailable();
 const controller=new AbortController(),imports=[];let support,controlTicket,enumerationTicket,derivedTicket,pin,ownership,transferred=false,steps=0;
 const stop=()=>{if(signal?.aborted||support?.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);if(signal?.aborted)stop();
 const current=()=>{environment();if(controller.signal.aborted||!support?.isCurrent())return false;const ready=isCurrent()===true;environment();return ready&&!controller.signal.aborted&&support.isCurrent();};
 const check=()=>{if(!current()){controller.abort();throw abort();}};
 const step=async phase=>{if(controller.signal.aborted)throw abort();if(++steps>=workQuantum){steps=0;check();await wait(schedule(Object.freeze({phase})),controller.signal);check();}};
 const reserve=async reservation=>{check();const ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation});try{await wait(ticket.ready,controller.signal);check();return ticket;}catch(error){finish(ticket);throw error;}};
 try{
  support=await input.acquire({signal:controller.signal});support.retirementSignal.addEventListener('abort',stop);if(support.retirementSignal.aborted)stop();check();
  const state=own(workspace,'state')?.value;if(!state||typeof state!=='object')throw unavailable();const original=own(state,'tracks')?.value??[];if(!Array.isArray(original))throw TypeError('Working tracks must be an array.');
  controlTicket=await reserve(estimateEvidenceEnvelope({intentUnits:0,aliasCount:sum(input.counts.maxDepth,original.length,8)}).reservation);
  const tracks=[],overlays=state.overlays===undefined?{}:state.overlays,ordered=new Map();
  // Match the actual evidence projection: later duplicate IDs replace values
  // while preserving their first insertion position, including non-gene rows.
  for(const track of original){await step('canonical-source-track-index');ordered.set(track.id,track);}
  for(const track of ordered.values()){await step('canonical-source-track');if(track.kind!=='genes'||overlays[track.id]===false||overlays[track.kind]===false)continue;
   const prepared=await prepareOwnedWorkspaceImportProjection(track,workspace,{scope,readState:()=>state,isCurrent:current,signal:controller.signal,schedule,workQuantum});check();if(!prepared.isCurrent()){prepared.release();throw abort();}imports.push(prepared);for(const projected of prepared.tracks)tracks.push(projected);
  }
  let rows=0,primitiveWidth=0;for(const track of tracks)for(const group of [track.features||[],track.overflow||[]])for(const feature of group){await step('canonical-source-census');if(feature.geometry==='summary')continue;rows++;if(typeof feature==='string')primitiveWidth=Math.max(primitiveWidth,feature.length);}
  const bounds=Object.freeze({maxOwnStringKeys:Math.max(sum(input.counts.maxOwnStringKeys,32),sum(primitiveWidth,1)),maxOwnKeyUnits:Math.max(sum(input.counts.maxOwnKeyUnits,2048),sum(integer(16*primitiveWidth),6)),maxOwnSymbols:0});
  enumerationTicket=await reserve(estimateTranscriptEnumeration(bounds));
  const D=input.counts.bytes,H=input.counts.maxDepth;let keys=0,identityUnits=0,coercionUnits=0,listEntries=0,maxLists=0,mapped=0;
  const units=value=>typeof value==='string'?value.length:value!==null&&typeof value==='object'?integer(16*D*H):32;
  const list=async value=>{if(value==null)return 0;if(Array.isArray(value)){for(const item of value){await step('canonical-coercion-census');if(item!==null&&typeof item==='object')coercionUnits=sum(coercionUnits,integer(16*D*H));else if(typeof item==='string')coercionUnits=sum(coercionUnits,item.length);}return value.length;}
   if(typeof value==='string'){let count=0,start=0;for(let n=0;n<value.length;n++){await step('canonical-list-census');if(value[n]===','){if(n>start)count++;start=n+1;}}return count+(start<value.length?1:0);}
   if(typeof value==='object')coercionUnits=sum(coercionUnits,integer(16*D*H));return 32;
  };
  for(const track of tracks)for(const group of [track.features||[],track.overflow||[]])for(const feature of group){
   await step('canonical-key-census');if(feature.geometry==='summary')continue;keys=sum(keys,Reflect.ownKeys(Object(feature)).length,16);
   const details=feature.details||{},model=details.transcriptModel||{},anchor=feature.referenceAnchor??feature.anchor,provenance=feature.provenance||{};
   if(anchor&&typeof anchor==='object')keys=sum(keys,Reflect.ownKeys(anchor).length);
   for(const value of [track.id,track.source,track.sourceVersion,feature.id,feature.name,feature.sourceRecordId,feature.transcriptId,feature.sourceRecordKey,details.name,model.id,model.sourceVersion,details.genome,details.chrom,details.txStart,details.txEnd,details.chromStart,details.chromEnd,feature.referenceStart,feature.referenceEnd,feature.start,feature.end,anchor?.assembly,anchor?.contig,anchor?.start,anchor?.end,anchor?.start0,anchor?.end0,provenance.source,provenance.track,provenance.sourceVersion])identityUnits=sum(identityUnits,units(value));
   let entries=0;for(const value of [details.exonStarts,details.exonEnds,details.blockStarts,details.blockSizes])entries=sum(entries,await list(value));
   if(Array.isArray(feature.structuralAnnotation?.exons))entries=sum(entries,feature.structuralAnnotation.exons.length);listEntries=sum(listEntries,entries);maxLists=Math.max(maxLists,entries);
   if(Array.isArray(feature.mappedSegments)){mapped=sum(mapped,feature.mappedSegments.length);for(const segment of feature.mappedSegments){await step('canonical-map-census');for(const value of [segment?.start,segment?.end,segment?.referenceStart,segment?.referenceEnd])if(typeof value==='string'||value!==null&&typeof value==='object')coercionUnits=sum(coercionUnits,units(value));}}
   else for(const value of [details.txStart??details.chromStart??feature.start,details.txEnd??details.chromEnd??feature.end])if(typeof value==='string'||value!==null&&typeof value==='object')coercionUnits=sum(coercionUnits,units(value));
  }
  const retainedRows=sum(integer(8*rows),keys,integer(2*mapped),integer(8*tracks.length),16),retainedBytes=sum(integer(1024*rows),integer(64*keys),integer(96*mapped),integer(512*tracks.length),2048);
  const reservation={readers:0,transientBytes:sum(retainedBytes,integer(16*D),integer(8*identityUnits),integer(8*coercionUnits),integer(64*keys),integer(128*sum(listEntries,maxLists))),retainedBytes,rowSlots:sum(retainedRows,integer(4*rows),integer(8*maxLists),integer(8*mapped),32),keySlots:sum(integer(2*keys),integer(4*mapped),integer(16*rows),64)};
  derivedTicket=await reserve(reservation);await step('canonical-constructor-admitted');check();
  const options=createProjectionWorkScope({workQuantum,isCurrent:()=>!controller.signal.aborted}),models=await run(collectTranscriptContextModelsWork(tracks,{overlays:{}},options),{check,signal:controller.signal,schedule});
  for(const model of models){await step('canonical-output-freeze');if(model.transcriptSource)Object.freeze(model.transcriptSource);if(Array.isArray(model.mappedSegments))Object.freeze(model.mappedSegments);Object.freeze(model);}Object.freeze(models);check();
  const counts=Object.freeze({sourceRows:rows,models:models.length,properties:keys,identityUnits,coercionUnits,listEntries,maxLists,mapSegments:mapped,sourceBytes:D,sourceDepth:H}),output=Object.freeze({models,counts});pin=derivedTicket.retain({token:output,cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});ownership=createEvidencePayloadOwnership({...scope,pin});pin=null;finish(derivedTicket);derivedTicket=null;
  finish(enumerationTicket);enumerationTicket=null;finish(controlTicket);controlTicket=null;
  let live=true,references=1,closed=false;const retainedSupport=support,retainedImports=imports,retainedOwnership=ownership;
  const release=()=>{if(--references||closed)return;closed=true;signal?.removeEventListener('abort',stop);retainedSupport.retirementSignal.removeEventListener('abort',stop);retainedOwnership.release();for(const imported of retainedImports)imported.release();retainedSupport.release();};
  const available=()=>{let ready=false;try{ready=live&&current()&&isEvidencePayloadOwnership(retainedOwnership,scope);}catch{}if(!ready)controller.abort();return ready;};
  const record={scope,models,counts,enumerationBounds:bounds,signal:controller.signal,current:available,async acquire({signal:childSignal}={}){
   if(!available())throw abort();const ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:estimateEvidenceEnvelope({intentUnits:0,aliasCount:1}).reservation});let wrapper;
   try{await wait(ticket.ready,childSignal??controller.signal);if(!available()||childSignal?.aborted)throw abort();wrapper=ticket.retain({token:Object.freeze({}),cost:estimateEvidenceEnvelope({intentUnits:0,aliasCount:1}).retainedCost});references++;let released=false;return Object.freeze({models,counts,enumerationBounds:bounds,retirementSignal:controller.signal,isCurrent:()=>!released&&available()&&!childSignal?.aborted,release(){if(released)return;released=true;wrapper.release();release();}});}finally{finish(ticket);}
  }};
  const result=Object.freeze({models,counts,isCurrent:available,retirementSignal:controller.signal,release(){if(!live)return;live=false;controller.abort();release();}});publications.set(result,record);if(!available()){result.release();throw abort();}transferred=true;return result;
 }finally{pin?.release();finish(derivedTicket);finish(enumerationTicket);finish(controlTicket);if(!transferred){signal?.removeEventListener('abort',stop);support?.retirementSignal.removeEventListener('abort',stop);ownership?.release();for(const imported of imports)imported.release();support?.release();}}
}

export function readOwnedCanonicalCatalogue(catalogue,scope){const record=publications.get(catalogue);return record&&record.scope.ledger===scope?.ledger&&record.scope.actorId===scope?.actorId&&record.scope.sessionToken===scope?.sessionToken&&record.current()?Object.freeze({models:record.models,counts:record.counts,enumerationBounds:record.enumerationBounds,acquire:record.acquire}):null;}

export async function prepareOwnedCanonicalViewport(catalogue,{scope,min,max,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 if(typeof isCurrent!=='function'||!Number.isFinite(min)||!Number.isFinite(max)||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Captured numeric canonical viewport required.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native canonical viewport signal required.');
 const input=readOwnedCanonicalCatalogue(catalogue,scope);if(!input)throw unavailable();const controller=new AbortController();let support,ticket,pin,ownership,transferred=false;
 const stop=()=>{if(signal?.aborted||support?.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);if(signal?.aborted)stop();
 const current=()=>{environment();if(controller.signal.aborted||!support?.isCurrent())return false;const ready=isCurrent()===true;environment();return ready&&!controller.signal.aborted&&support.isCurrent();},check=()=>{if(!current()){controller.abort();throw abort();}};
 try{support=await input.acquire({signal:controller.signal});support.retirementSignal.addEventListener('abort',stop);if(support.retirementSignal.aborted)stop();check();const N=input.models.length,retainedBytes=sum(integer(64*N),1024),retainedRows=sum(integer(2*N),16);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:sum(integer(128*N),integer(8*input.counts.coercionUnits),1024),retainedBytes,rowSlots:sum(retainedRows,integer(4*N),16),keySlots:sum(integer(2*N),16)}});await wait(ticket.ready,controller.signal);check();
  const models=await run(projectTranscriptContextModelsWork(input.models,{min,max},createProjectionWorkScope({workQuantum,isCurrent:()=>!controller.signal.aborted})),{check,signal:controller.signal,schedule});Object.freeze(models);check();const output=Object.freeze({models});pin=ticket.retain({token:output,cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});ownership=createEvidencePayloadOwnership({...scope,pin});pin=null;finish(ticket);ticket=null;
  let released=false;const heldSupport=support,heldOwnership=ownership;const result=Object.freeze({models,sourceModels:input.models,sourceReady:true,isCurrent(){let ready=false;try{ready=!released&&current()&&isEvidencePayloadOwnership(heldOwnership,scope);}catch{}if(!ready)controller.abort();return ready;},release(){if(released)return;released=true;controller.abort();heldOwnership.release();heldSupport.release();}});if(!result.isCurrent()){result.release();throw abort();}transferred=true;return result;
 }finally{signal?.removeEventListener('abort',stop);support?.retirementSignal.removeEventListener('abort',stop);pin?.release();finish(ticket);if(!transferred){ownership?.release();support?.release();}}
}
