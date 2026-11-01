import {readOwnedCanonicalCatalogue,assertCanonicalConstructionEnvironment} from './owned-workspace-canonical-catalogue.js';
import {prepareTranscriptContextPartsWork} from '../shared/transcript-context.js';
import {geneExonsWork} from '../shared/gene-annotation.js';
import {createProjectionWorkScope} from '../shared/projection-work.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {estimateTranscriptEnumeration} from './owned-transcript-catalogue-preparation.js';
import {createEvidencePayloadOwnership,isEvidencePayloadOwnership} from './evidence-payload-ownership.js';

const abort=()=>new DOMException('Canonical transcript parts retired.','AbortError');
const publications=new WeakMap();
const unavailable=()=>Object.assign(Error('Original owned canonical transcript model is unavailable.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Transcript part accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
const sum=(...values)=>integer(values.reduce((total,value)=>total+integer(value),0));
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(status==='admitted'||status==='retiring')ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
const interval=value=>Number.isSafeInteger(value?.start)&&Number.isSafeInteger(value?.end)&&value.start>=0&&value.end>value.start;
async function run(work,{check,signal,schedule}){try{for(;;){check();const next=work.next();check();if(next.done)return next.value;await wait(schedule(next.value),signal);check();}}finally{work.return();}}

/** Complete original parts of ONE exact full-catalogue member, independently of
 * nearest/displayed models. Geometry selection is a later consumer operation. */
export async function prepareOwnedCanonicalTranscriptParts(catalogue,feature,{scope,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 if(typeof isCurrent!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Captured transcript demand and bounded scheduler required.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native transcript cancellation signal required.');
 const input=readOwnedCanonicalCatalogue(catalogue,scope);if(!input)throw unavailable();const controller=new AbortController();let support,controlTicket,enumerationTicket,censusTicket,derivedTicket,pin,ownership,transferred=false,steps=0;
 const stop=()=>{if(signal?.aborted||support?.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);if(signal?.aborted)stop();
 const current=()=>{assertCanonicalConstructionEnvironment();if(controller.signal.aborted||!support?.isCurrent())return false;const ready=isCurrent()===true;assertCanonicalConstructionEnvironment();return ready&&!controller.signal.aborted&&support.isCurrent();},check=()=>{if(!current()){controller.abort();throw abort();}};
 const step=async phase=>{if(controller.signal.aborted)throw abort();if(++steps>=workQuantum){steps=0;check();await wait(schedule(Object.freeze({phase})),controller.signal);check();}};
 const reserve=async reservation=>{check();const ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation});try{await wait(ticket.ready,controller.signal);check();return ticket;}catch(error){finish(ticket);throw error;}};
 try{
  support=await input.acquire({signal:controller.signal});support.retirementSignal.addEventListener('abort',stop);if(support.retirementSignal.aborted)stop();check();
  controlTicket=await reserve(estimateEvidenceEnvelope({intentUnits:0,aliasCount:sum(input.counts.sourceDepth,8)}).reservation);
  if(!input.models.includes(feature))throw unavailable();enumerationTicket=await reserve(estimateTranscriptEnumeration(input.enumerationBounds));
  const raw=feature.details||{},model=feature.structuralAnnotation?.model||raw.transcriptModel,D=input.counts.sourceBytes,H=input.counts.sourceDepth;let coercionUnits=0;
  const units=value=>typeof value==='string'?value.length:value!==null&&typeof value==='object'?integer(16*D*H):32;
  const list=async value=>{if(value==null)return 0;if(Array.isArray(value)){for(const item of value){await step('parts-list-count');if(typeof item==='string'||item!==null&&typeof item==='object')coercionUnits=sum(coercionUnits,units(item));}return value.length;}
   if(typeof value==='string'){let count=0,start=0;for(let index=0;index<value.length;index++){await step('parts-list-count');if(value[index]===','){if(index>start)count++;start=index+1;}}return count+(start<value.length?1:0);}
   if(typeof value==='object')coercionUnits=sum(coercionUnits,units(value));return 32;
  };
  let T=0;for(const value of [raw.exonStarts,raw.exonEnds,raw.blockStarts,raw.blockSizes])T=sum(T,await list(value));
  const rawListEntries=T;
  if(model?.exons)T=Array.isArray(model.exons)?model.exons.length:1;else if(feature.structuralAnnotation?.format==='bigGenePred')T=Array.isArray(feature.structuralAnnotation.exons)?feature.structuralAnnotation.exons.length:1;
  const rawCoding=model?.cdsSegments,rawStops=model?.stopCodonSegments||[],rawMaps=feature.mappedSegments,C=Array.isArray(rawCoding)?rawCoding.length:1,S=Array.isArray(rawStops)?rawStops.length:1,M=Array.isArray(rawMaps)?rawMaps.length:1;
  for(const value of [model?.cdsStart??raw.cdsStart,model?.cdsEnd??raw.cdsEnd])if(typeof value==='string'||value!==null&&typeof value==='object')coercionUnits=sum(coercionUnits,units(value));
  if(Array.isArray(rawMaps))for(const map of rawMaps){await step('parts-map-coercion-count');for(const value of [map?.start,map?.end,map?.referenceStart,map?.referenceEnd])if(typeof value==='string'||value!==null&&typeof value==='object')coercionUnits=sum(coercionUnits,units(value));}
  const headerKeys=Reflect.ownKeys(feature).length,anchor=feature.referenceAnchor??feature.anchor,anchorKeys=anchor&&typeof anchor==='object'?Reflect.ownKeys(anchor).length:0;
  let textUnits=1024;const provenance=feature.provenance||{},context=feature.transcriptSource||{};
  for(const value of [feature.id,feature.name,feature.sourceRecordId,feature.sourceRecordKey,feature.transcriptId,feature.strand,raw.name,raw.genome,raw.chrom,raw.txStart,raw.txEnd,raw.chromStart,raw.chromEnd,feature.start,feature.end,feature.referenceStart,feature.referenceEnd,model?.id,model?.sourceVersion,model?.status,model?.strand,anchor?.assembly,anchor?.contig,anchor?.start,anchor?.end,context.track,context.source,context.sourceVersion,provenance.source,provenance.track,provenance.sourceVersion])textUnits=sum(textUnits,integer(16*units(value)));
  if(Array.isArray(model?.diagnostics))for(const value of model.diagnostics){await step('parts-diagnostic-count');textUnits=sum(textUnits,units(value),1);}
  const censusSlots=sum(T,C,S,M,headerKeys,anchorKeys,32);censusTicket=await reserve({readers:0,transientBytes:sum(integer(512*censusSlots),integer(8*coercionUnits),integer(4*textUnits)),retainedBytes:0,rowSlots:integer(32*censusSlots),keySlots:sum(integer(16*censusSlots),64)});
  const options=createProjectionWorkScope({workQuantum,isCurrent:()=>!controller.signal.aborted});
  const sourceExons=model?.exons||await run(geneExonsWork({...feature,mappedSegments:undefined},options),{check,signal:controller.signal,schedule});if(!Array.isArray(sourceExons)||!Array.isArray(rawStops))throw TypeError('Original transcript intervals must be arrays.');
  const coding=[],stops=[];if(Array.isArray(rawCoding)){for(const value of rawCoding){await step('parts-coding-count');if(interval(value))coding.push(value);}}
  else{const start=model?.cdsStart??raw.cdsStart,end=model?.cdsEnd??raw.cdsEnd,bounded=start!==undefined&&end!==undefined&&start!==null&&end!==null&&start!==''&&end!==''&&Number.isSafeInteger(Number(start))&&Number.isSafeInteger(Number(end))&&Number(start)>=0&&Number(end)>=Number(start);if(bounded&&Number(end)>Number(start))coding.push({start:Number(start),end:Number(end),phase:null});}
  for(const value of rawStops){await step('parts-stop-count');if(interval(value))stops.push(value);}
  let pieces=0;for(const exon of sourceExons){await step('parts-exon-count');if(!interval(exon))continue;let cuts=1;for(const group of [coding,stops])for(const segment of group){await step('parts-cut-count');if(segment.end>exon.start&&segment.start<exon.end)cuts=sum(cuts,2);}
   let maps=1;if(Array.isArray(rawMaps)){maps=0;for(const map of rawMaps){await step('parts-overlap-count');if(map.orientation&&!['+','-'].includes(map.orientation))continue;if(!(Math.min(exon.end,map.referenceEnd)<=Math.max(exon.start,map.referenceStart)))maps++;}}
   pieces=sum(pieces,integer(cuts*maps));
  }
  const retainedRows=sum(integer(pieces*sum(128,anchorKeys)),16),retainedBytes=sum(integer(pieces*sum(4096,integer(64*anchorKeys),integer(2*textUnits))),2048);
  derivedTicket=await reserve({readers:0,transientBytes:sum(retainedBytes,integer(512*censusSlots),integer(8*coercionUnits),integer(4*textUnits)),retainedBytes,rowSlots:sum(retainedRows,integer(32*censusSlots),64),keySlots:sum(integer(pieces*sum(96,anchorKeys)),integer(16*censusSlots),64)});await step('parts-constructor-admitted');check();
  const output=await run(prepareTranscriptContextPartsWork(feature,createProjectionWorkScope({workQuantum,isCurrent:()=>!controller.signal.aborted})),{check,signal:controller.signal,schedule});
  for(const part of output.segments){await step('parts-output-freeze');if(part.anchor)Object.freeze(part.anchor);if(part.details){for(const key of ['source','exon','sourceSegment','phaseSource'])if(part.details[key])Object.freeze(part.details[key]);Object.freeze(part.details);}Object.freeze(part);}
  for(const part of output.parts){await step('parts-output-freeze');Object.freeze(part);}Object.freeze(output.segments);Object.freeze(output.parts);Object.freeze(output);check();
  const counts=Object.freeze({exonUpperBound:T,rawListEntries,sourceBytes:D,sourceDepth:H,codingSegments:coding.length,stopSegments:stops.length,partUpperBound:pieces,parts:output.parts.length,textUnits,coercionUnits});pin=derivedTicket.retainPhysical({token:output,cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});ownership=createEvidencePayloadOwnership({...scope,pin});pin=null;finish(derivedTicket);derivedTicket=null;finish(censusTicket);censusTicket=null;finish(enumerationTicket);enumerationTicket=null;finish(controlTicket);controlTicket=null;
  let released=false,consumers=1;const heldSupport=support,heldOwnership=ownership;
  const close=()=>{if(--consumers)return;signal?.removeEventListener('abort',stop);heldSupport.retirementSignal.removeEventListener('abort',stop);heldOwnership.release();heldSupport.release();};
  const result=Object.freeze({model:feature,parts:output.parts,segments:output.segments,counts,isCurrent(){let ready=false;try{ready=!released&&current()&&isEvidencePayloadOwnership(heldOwnership,scope);}catch{}if(!ready)controller.abort();return ready;},release(){if(released)return;released=true;controller.abort();close();}});
  publications.set(result,{scope,result,enumerationBounds:input.enumerationBounds,async acquire({signal:childSignal}={}){
   check();if(released)throw abort();const estimate=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1}),ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:estimate.reservation});let wrapper;
   const stopped=new AbortController(),cancel=()=>stopped.abort();controller.signal.addEventListener('abort',cancel);childSignal?.addEventListener('abort',cancel);if(controller.signal.aborted||childSignal?.aborted)cancel();
   try{await wait(ticket.ready,stopped.signal);check();if(released||childSignal?.aborted)throw abort();wrapper=ticket.retainPhysical({token:Object.freeze({}),cost:estimate.retainedCost});consumers++;let closed=false;return Object.freeze({model:feature,parts:output.parts,segments:output.segments,counts,enumerationBounds:input.enumerationBounds,retirementSignal:controller.signal,isCurrent:()=>!closed&&!childSignal?.aborted&&result.isCurrent(),release(){if(closed)return;closed=true;wrapper.release();close();}});}finally{controller.signal.removeEventListener('abort',cancel);childSignal?.removeEventListener('abort',cancel);finish(ticket);}
  }});
  if(!result.isCurrent()){result.release();throw abort();}transferred=true;return result;
 }finally{pin?.release();finish(derivedTicket);finish(censusTicket);finish(enumerationTicket);finish(controlTicket);if(!transferred){signal?.removeEventListener('abort',stop);support?.retirementSignal.removeEventListener('abort',stop);ownership?.release();support?.release();}}
}

export function readOwnedCanonicalTranscriptParts(parts,scope){const record=publications.get(parts);return record&&record.scope.ledger===scope?.ledger&&record.scope.actorId===scope?.actorId&&record.scope.sessionToken===scope?.sessionToken&&record.result.isCurrent()?Object.freeze({counts:record.result.counts,acquire:record.acquire}):null;}
