import {readOwnedWorkspacePublication,readOwnedWorkspaceOverviewTrackAt} from './owned-workspace-publication.js';
import {prepareOwnedWorkspaceOverviewOccurrenceProjection} from './owned-reference-import-projection.js';
import {assertCanonicalConstructionEnvironment} from './owned-workspace-canonical-catalogue.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {estimateTranscriptEnumeration} from './owned-transcript-catalogue-preparation.js';
import {prepareCustomGeneOverviewWork} from '../shared/custom-gene-overview-work.js';
import {createProjectionWorkScope} from '../shared/projection-work.js';

const own=Object.getOwnPropertyDescriptor;
const fields=['label','error','truncated','completeness','complete','viewportCoverage','partial','mappingStatus','featureType','sourceRecordId','mappedSegments','overlays','features','scope','sourceScope','anchor','reference','sequence','sequenceRevision','start','end','browsingReference'];
const publishedOverviews=new WeakMap();
/** Only the controlled native producer can publish this currentness receipt. */
export function readOwnedCustomGeneOverview(overview,scope){const record=publishedOverviews.get(overview);return record?.scope===scope&&record.receipt.isCurrent()?record.receipt:null;}
const prototypeFields=[Object.prototype,Array.prototype,String.prototype,Number.prototype,Boolean.prototype].flatMap(object=>fields.map(key=>({object,key,before:own(object,key)})));
const methods=[[Object,['assign']],[Math,['floor','imul','abs']],[String.prototype,['toLowerCase','charCodeAt']],[Array.prototype,['slice']],[Map.prototype,['has','get','set','size']],[globalThis,['Map']]].flatMap(([object,keys])=>keys.map(key=>({object,key,before:own(object,key)})));
const abort=()=>new DOMException('Working gene overview source retired.','AbortError');
const unavailable=()=>Object.assign(Error('Original owned working gene overview source is unavailable.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Working gene overview accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
const sum=(...values)=>integer(values.reduce((total,value)=>total+integer(value),0));
function environment(){assertCanonicalConstructionEnvironment();for(const {object,key,before}of [...prototypeFields,...methods]){const next=own(object,key);if(!next&&!before)continue;if(!next||!before||next.value!==before.value||next.get!==before.get||next.set!==before.set||next.writable!==before.writable||next.enumerable!==before.enumerable||next.configurable!==before.configurable)throw unavailable();}}
function finish(ticket){if(!ticket)return;const state=ticket.snapshot().status;ticket.release();if(state==='admitted'||state==='retiring')ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(value=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(value);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

/** Native working origin only. Imported tracks retain their separate original
 * projection leases. The complete scientific fragment array is never clipped
 * to the original individual geometry limit. No arbitrary object registrar. */
export async function prepareOwnedCustomGeneOverview(workspace,{scope,isCurrent,signal,onSourceAdmitted=()=>{},schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 if(typeof isCurrent!=='function'||typeof onSourceAdmitted!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Captured custom overview owner and bounded scheduler required.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native custom overview cancellation signal required.');
 const input=readOwnedWorkspacePublication(workspace,scope);if(!input)throw unavailable();
 const controller=new AbortController(),imports=[];let support,control,enumeration,census,derived,pin,transferred=false,steps=0;
 const stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
 const current=()=>{return !controller.signal.aborted&&support?.isCurrent()===true&&isCurrent()===true&&!controller.signal.aborted&&support.isCurrent();};
 const check=()=>{environment();if(!current())throw abort();};
 const step=async phase=>{check();if(++steps>=workQuantum){steps=0;await wait(schedule(Object.freeze({phase})),controller.signal);check();}};
 const reserve=async reservation=>{check();const ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation});try{await wait(ticket.ready,controller.signal);check();return ticket;}catch(error){finish(ticket);throw error;}};
 try{
  support=await input.acquire({signal:controller.signal});support.retirementSignal.addEventListener('abort',stop,{once:true});check();
  const state=own(workspace,'state')?.value;if(!state||state.genome!=='custom')throw unavailable();
  const original=own(state,'tracks')?.value??[];if(!Array.isArray(original))throw unavailable();
  control=await reserve(estimateEvidenceEnvelope({intentUnits:0,aliasCount:sum(input.counts.maxDepth,original.length,8)}).reservation);
  // Qualify every original occurrence before any producer admission marker.
  for(let index=0;index<original.length;index++){await step('working-overview-source-proof');if(!readOwnedWorkspaceOverviewTrackAt(workspace,index,scope))throw unavailable();}
  check();onSourceAdmitted();check();
  const tracks=[],canonical=[];
  for(let index=0;index<original.length;index++){const projected=await prepareOwnedWorkspaceOverviewOccurrenceProjection(workspace,index,{scope,readState:()=>state,isCurrent:current,signal:controller.signal,schedule,workQuantum});imports.push(projected);canonical.push(projected.canonicalTrack);for(const value of projected.tracks)tracks.push(value);await step('working-overview-projected-source');}
  const bounds={maxOwnStringKeys:sum(input.counts.maxOwnStringKeys,64),maxOwnKeyUnits:sum(input.counts.maxOwnKeyUnits,2048),maxOwnSymbols:0};
  enumeration=await reserve(estimateTranscriptEnumeration(bounds));
  // Census scratch precedes Reflect.ownKeys, JSON coercion bounds and metadata
  // traversal. Original nested metadata remains aliased under captured leases.
  const D=input.counts.bytes,H=input.counts.maxDepth;
  census=await reserve({...estimateEvidenceEnvelope({intentUnits:0,aliasCount:sum(H,tracks.length,8)}).reservation,transientBytes:sum(integer(16*D*H),4096)});
  let rows=0,keys=0,identityUnits=0,warningUnits=0,sourceRows=0;
  const units=value=>typeof value==='string'?value.length:value!==null&&typeof value==='object'?integer(16*D*H):32;
  for(const track of tracks){await step('working-overview-warning-census');warningUnits=sum(warningUnits,integer(2*units(track.label||track.id)),units(track.error),256);}
  for(const track of tracks)for(const feature of track.features){await step('working-overview-output-census');sourceRows=sum(sourceRows,1);const mapped=Array.isArray(feature.mappedSegments)?feature.mappedSegments:null,count=mapped?mapped.length:1;rows=sum(rows,count);const featureKeys=Reflect.ownKeys(Object(feature)).length;let pieceKeys=0;
   if(mapped)for(const piece of mapped){await step('working-overview-piece-census');pieceKeys=sum(pieceKeys,Reflect.ownKeys(Object(piece)).length);}
   keys=sum(keys,integer(count*(featureKeys+24)),pieceKeys);identityUnits=sum(identityUnits,integer(count*sum(units(track.id),units(feature.sourceRecordId||feature.id),128)));
  }
  const retainedRows=sum(integer(32*rows),keys,integer(16*tracks.length),2080,128),retainedBytes=sum(integer(1536*rows),integer(64*keys),integer(4*identityUnits),integer(4*warningUnits),integer(512*tracks.length),69632,4096);
  derived=await reserve({readers:0,transientBytes:sum(retainedBytes,integer(16*D*H),integer(8*identityUnits),integer(64*keys),integer(1024*rows),integer(256*tracks.length)),retainedBytes,rowSlots:sum(retainedRows,integer(48*rows),integer(4*sourceRows),integer(8*tracks.length)),keySlots:sum(integer(2*keys),integer(24*rows),tracks.length,128)});
  check();const work=prepareCustomGeneOverviewWork(state,canonical,tracks,{},createProjectionWorkScope({workQuantum,isCurrent:current}));let output;
  try{for(;;){check();const next=work.next();check();if(next.done){output=next.value;break;}await wait(schedule(next.value),controller.signal);}}finally{work.return();}
  for(const gene of output.completeGenes){await step('working-overview-freeze');Object.freeze(gene);}Object.freeze(output.completeGenes);Object.freeze(output.completeGeneColors);Object.freeze(output.overview.regionColors);Object.freeze(output.overview.identityColorPolicy);
  for(const item of output.overview.bins)Object.freeze(item);for(const item of output.overview.sources)Object.freeze(item);Object.freeze(output.overview.genes);Object.freeze(output.overview.bins);Object.freeze(output.overview.sources);Object.freeze(output.overview.warnings);Object.freeze(output.overview.counts);Object.freeze(output.overview.track);Object.freeze(output.overview);Object.freeze(output);check();
  pin=derived.retain({token:output,cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});finish(derived);derived=null;finish(census);census=null;finish(enumeration);enumeration=null;finish(control);control=null;
  let live=true,references=1;const heldPin=pin;pin=null;
  const drop=()=>{if(--references)return;heldPin.release();for(const item of imports)item.release();support.release();};
  const result=Object.freeze({...output,isCurrent:()=>live&&current(),release(){if(!live)return;live=false;controller.abort();signal?.removeEventListener('abort',stop);support.retirementSignal.removeEventListener('abort',stop);drop();}});
  if(!result.isCurrent()){result.release();throw abort();}
  publishedOverviews.set(output.overview,{scope,receipt:Object.freeze({isCurrent:result.isCurrent,sourceCompleteness:output.overview.sourceCompleteness,counts:output.overview.counts,completeFragments:output.completeGenes.length,displayedFragments:output.overview.genes.length,async acquire({signal}={}){
   if(!result.isCurrent()||signal?.aborted)throw abort();const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1}),ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});let aliasPin;
   try{await wait(ticket.ready,signal?AbortSignal.any([signal,controller.signal]):controller.signal);if(!result.isCurrent()||signal?.aborted)throw abort();aliasPin=ticket.retain({token:{},cost:envelope.retainedCost});references++;let released=false;return Object.freeze({genes:output.completeGenes,colors:output.completeGeneColors,retirementSignal:controller.signal,isCurrent:()=>!released&&result.isCurrent(),release(){if(released)return;released=true;aliasPin.release();drop();}});}finally{finish(ticket);}
  }})});transferred=true;return result;
 }finally{pin?.release();finish(derived);finish(census);finish(enumeration);finish(control);if(!transferred){signal?.removeEventListener('abort',stop);support?.retirementSignal.removeEventListener('abort',stop);for(const item of imports)item.release();support?.release();}}
}
