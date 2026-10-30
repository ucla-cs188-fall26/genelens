import {readOwnedEvidencePreparationInput} from './use-owned-evidence-tracks.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {estimateTranscriptEnumeration} from './owned-transcript-catalogue-preparation.js';
import {assertTranscriptCoercionEnvironment} from '../shared/transcript-catalogue-work.js';
import {projectImportedTracks,isImportedTrack,importedRecordIdentity} from '../shared/import-source-context.js';
import {projectSourceBoundary} from '../shared/source-boundary-projection.js';
import {createEvidencePayloadOwnership,isEvidencePayloadOwnership} from './evidence-payload-ownership.js';
import {readOwnedWorkspaceTrack,readOwnedTranscriptWorkspaceTrack,readOwnedWorkspaceOverviewTrack,readOwnedWorkspaceOverviewTrackAt} from './owned-workspace-publication.js';

const abort=()=>new DOMException('Reference/import projection retired.','AbortError');
const unsupported=()=>Object.assign(Error('Original source construction or canonical mapping is unavailable.'),{name:'UnpreparableInputError'});
function integer(value){if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Projection accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;}
function add(...values){return integer(values.reduce((sum,value)=>sum+integer(value),0));}
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(status==='admitted'||status==='retiring')ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
const descriptor=Object.getOwnPropertyDescriptor;
const importFields=['importDataset','vcfDataset','materializedRange','coordinatePolicy','context','variantRecords','anchor','start0','end0','start','end','kind','contig','sourceScope','scope','recordCount','contigs','browsingReference','sequence','sequenceRevision','reference','segments','length','orientation','mappedSegments','mappingStatus','referenceStart','referenceEnd','affinity'];
const importEnvironment=[[globalThis,['Set']],[Math,['min']],[Array.prototype,['flatMap','every','some','reduce','find']],[String.prototype,['trim']],[Set.prototype,['has','add',Symbol.iterator]],...[Object.prototype,Array.prototype,String.prototype,Number.prototype,Boolean.prototype].map(object=>[object,importFields])].flatMap(([object,keys])=>keys.map(key=>({object,key,before:descriptor(object,key)})));
function environment(){
 assertTranscriptCoercionEnvironment();
 for(const entry of importEnvironment){const next=descriptor(entry.object,entry.key),before=entry.before;if(!next&&!before)continue;if(!next||!before||next.value!==before.value||next.get!==before.get||next.set!==before.set||next.writable!==before.writable||next.enumerable!==before.enumerable||next.configurable!==before.configurable)throw unsupported();}
}

/** One exact owned reference source, including its original imported metadata.
 * The mapping reader/current guard is captured canonical input, NOT new source
 * authority. Ordinary unowned workspace/import/overview origins remain separate.
 * No App activation; legacy projectImportedTracks is unchanged. */
export async function prepareOwnedReferenceImportProjection(features,options={}){return prepareImportProjection(features,options,null,false);}
/** Native saved working-track origin; exact captured mapping only. Derived
 * history/draft/overview inputs do not borrow the working source certificate. */
export async function prepareOwnedWorkspaceImportProjection(track,workspace,options={}){return prepareImportProjection(track,options,workspace,true);}
export async function prepareOwnedWorkspaceOverviewImportProjection(track,workspace,options={}){return prepareImportProjection(track,options,workspace,true,true);}
export async function prepareOwnedWorkspaceOverviewOccurrenceProjection(workspace,index,options={}){return prepareImportProjection(index,options,workspace,true,true,true);}
export async function prepareOwnedTranscriptWorkspaceImportProjection(track,workspace,purpose,options={}){return prepareImportProjection(track,options,workspace,true,false,false,purpose);}
async function prepareImportProjection(inputValue,{scope:providedScope,readState,isCurrent,signal,schedule=()=>Promise.resolve(),workQuantum=256}={},workspace,workspaceInput,normalizeOverview=false,occurrenceInput=false,transcriptPurpose=null){
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native projection cancellation signal required.');
 if(typeof readState!=='function'||typeof isCurrent!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1)throw TypeError('Captured canonical mapping/currentness and scheduler required.');
 const scope=Object.freeze({ledger:providedScope?.ledger,actorId:providedScope?.actorId,sessionToken:providedScope?.sessionToken}),input=transcriptPurpose?readOwnedTranscriptWorkspaceTrack(inputValue,workspace,scope,transcriptPurpose):occurrenceInput?readOwnedWorkspaceOverviewTrackAt(workspace,inputValue,scope):workspaceInput?(normalizeOverview?readOwnedWorkspaceOverviewTrack:readOwnedWorkspaceTrack)(inputValue,workspace,scope):readOwnedEvidencePreparationInput(inputValue,scope);
 if(!input)throw unsupported();
 let features=workspaceInput?null:inputValue;
 const controller=new AbortController();let support,state,controllerTicket,normalizationTicket,censusTicket,enumerationTicket,derivedTicket,pin,ownership,transferred=false,steps=0;
 const stop=()=>{if(signal?.aborted||support?.retirementSignal.aborted)controller.abort();};
 signal?.addEventListener('abort',stop);if(signal?.aborted)stop();
 const current=()=>{
  environment();if(controller.signal.aborted||!support?.isCurrent())return false;
  const canonical=isCurrent()===true&&(!state||readState()===state);
  environment();const after=(!state||readState()===state)&&isCurrent()===true;
  environment();return canonical&&after&&!controller.signal.aborted&&support.isCurrent()&&!controller.signal.aborted;
 };
 const check=()=>{if(!current())throw abort();};
 const step=async phase=>{check();if(++steps%workQuantum===0){await wait(schedule(Object.freeze({phase})),controller.signal);check();}};
 const reserve=async reservation=>{check();const ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation});try{await wait(ticket.ready,controller.signal);check();return ticket;}catch(error){finish(ticket);throw error;}};
 try{
  support=await input.acquire({signal:controller.signal});support.retirementSignal.addEventListener('abort',stop);if(support.retirementSignal.aborted)stop();check();
  features=workspaceInput?support.features:features;
  const constructionDepth=workspaceInput?integer(support.counts.constructionDepth):64;
  controllerTicket=await reserve(estimateEvidenceEnvelope({intentUnits:0,aliasCount:add(constructionDepth,2)}).reservation);
  state=readState();check();if(!state||!normalizeOverview&&!support.track||workspaceInput&&state!==support.canonicalState)throw unsupported();
  let track=support.track;const segments=state.sequenceRevision?.segments||[],M=Array.isArray(segments)?segments.length:0,F=normalizeOverview?(Array.isArray(features)?features.length:features&&typeof features==='object'?1:0):features.length;
  for(const key of ['importDataset','vcfDataset','overflow'])if(track?.[key]!==undefined&&!support.ownsConstructionField(key,track[key]))throw unsupported();
  const bounds=support.enumerationBounds;if(!bounds)throw unsupported();
  const normalizationKeys=normalizeOverview?integer(support.counts.normalizationKeys??bounds.maxOwnStringKeys):0;
  const I=integer(support.counts.intentUnits||0),headerBounds={maxOwnStringKeys:add(Math.max(bounds.maxOwnStringKeys,normalizationKeys),I,64),maxOwnKeyUnits:add(bounds.maxOwnKeyUnits,integer(32*normalizationKeys),I,1024),maxOwnSymbols:0};
  enumerationTicket=await reserve(estimateTranscriptEnumeration(headerBounds));
  if(normalizeOverview){
   normalizationTicket=await reserve(estimateEvidenceEnvelope({intentUnits:0,aliasCount:add(Math.max(bounds.maxOwnStringKeys,normalizationKeys),4)}).reservation);
   features=Array.isArray(features)?features:features&&typeof features==='object'?[features]:[];const normalized={};
   const boxed=Object(track);for(const key of Reflect.ownKeys(boxed)){await step('overview-track-normalization');const field=descriptor(boxed,key);if(field.enumerable)Object.defineProperty(normalized,key,{value:field.value,writable:true,enumerable:true,configurable:true});}
   Object.defineProperty(normalized,'features',{value:features,writable:true,enumerable:true,configurable:true});track=normalized;Object.freeze(features);Object.freeze(track);
  }
  let complexSource=false;
  if(workspaceInput&&!track.importDataset){complexSource=!!track.source&&typeof track.source==='object';for(const feature of features){await step('import-source-label-count');const label=feature?.provenance?.source;if(label&&typeof label==='object')complexSource=true;}}
  const censusReservation=estimateEvidenceEnvelope({intentUnits:0,aliasCount:add(F,M,bounds.maxOwnStringKeys,8)}).reservation;
  censusTicket=await reserve(workspaceInput?{...censusReservation,transientBytes:add(censusReservation.transientBytes,integer(16*support.counts.constructionBytes*(complexSource?constructionDepth:1)))}:censusReservation);
  const headerKeys=Reflect.ownKeys(track).length;
  const imported=isImportedTrack(track),blocked=imported&&features.some(feature=>feature.details?.variantRecords&&!importedRecordIdentity(track,feature).resolved);
  const reference=state.sequenceRevision?.reference;
  let total=0,validMap=reference?.assembly===state.genome&&reference?.contig===state.chrom&&Array.isArray(segments);
  for(const segment of segments){await step('import-map-count');validMap=validMap&&!!segment&&Number.isSafeInteger(segment.length)&&segment.length>0&&(!segment.orientation||segment.orientation==='+')&&(segment.referenceStart===null||Number.isSafeInteger(segment.referenceStart)&&segment.referenceStart>=0);total+=segment?.length||0;}
  validMap=validMap&&total===state.sequence?.length;
  let sourceKeys=0,outputKeys=0,outputRows=0,generatedUnits=0,coercionUnits=0,scopedRows=0;
  for(const feature of features){
   await step('import-source-count');if(workspaceInput&&!imported)continue;
   const keys=workspaceInput&&(!feature||typeof feature!=='object')?0:Reflect.ownKeys(feature).length;sourceKeys=add(sourceKeys,keys);
   if(!imported)continue;
   const identity=importedRecordIdentity(track,feature);if(blocked||!identity.resolved||identity.assembly!==state.genome||identity.contig!==state.chrom)continue;
   scopedRows++;let count=1;
   if(!state.browsingReference){
    if(!validMap)count=!state.sequenceRevision&&state.sequence===state.reference?1:0;
    else if(feature.anchor?.kind==='boundary'&&identity.start===identity.end)count=projectSourceBoundary(state.sequenceRevision,identity.start,feature.anchor.affinity)?1:0;
    else {count=0;for(const segment of segments){await step('import-fragment-count');if(segment.referenceStart!=null&&Math.min(identity.end,segment.referenceStart+segment.length)>Math.max(identity.start,segment.referenceStart))count++;}}
   }
   outputRows=add(outputRows,count);outputKeys=add(outputKeys,integer(count*(keys+16)));
   if(count>1)for(let index=0;index<count;index++){
    await step('import-id-count');const id=feature.id||track.id;
    const complex=workspaceInput&&id!==null&&typeof id==='object';
    const units=!workspaceInput||typeof id==='string'?id.length:complex?integer(16*support.counts.constructionBytes):32;
    generatedUnits=add(generatedUnits,units,workspaceInput?64:32);if(complex)coercionUnits=add(coercionUnits,integer(units*constructionDepth));
   }
  }
  // Full source/raw metadata is ALIASED under support. Charge new shallow
  // wrappers, map pieces, indices, arrays and generated IDs, not D per row.
  const retainedRows=add(imported?add(32,integer(16*outputRows),headerKeys,outputKeys):16,normalizeOverview?add(headerKeys,8):0);
  const retainedBytes=add(imported?add(2048,integer(2048*outputRows),integer(32*(headerKeys+outputKeys)),integer(2*generatedUnits)):1024,normalizeOverview?add(integer(64*headerKeys),1024):0);
  const transientBytes=add(4096,integer(4096*(F+M+1)),integer(64*(sourceKeys+outputKeys+headerKeys)),integer(4*generatedUnits),integer(4*coercionUnits));
  const rowSlots=add(retainedRows,integer(32*(F+M+1)),integer(2*(sourceKeys+outputKeys+headerKeys))),keySlots=add(sourceKeys,outputKeys,headerKeys,integer(8*(F+M+1)));
  const counts=Object.freeze({sourceRows:F,mapSegments:M,scopedRows,outputRows:imported?outputRows:F,sourceKeys,outputKeys,generatedUnits,...(workspaceInput?{coercionUnits}: {})});
  derivedTicket=await reserve({readers:0,transientBytes,retainedBytes,rowSlots,keySlots});
  await step('import-constructor-admitted');check();const tracks=projectImportedTracks([track],state);check();
  for(const outputTrack of tracks){
   if(outputTrack===track)continue;
   for(const feature of outputTrack.features||[]){
    await step('import-output-freeze');
    if(feature.mappedSegments&&!Object.isFrozen(feature.mappedSegments)){for(const piece of feature.mappedSegments)Object.freeze(piece);Object.freeze(feature.mappedSegments);}
    Object.freeze(feature);
   }
   Object.freeze(outputTrack.features);Object.freeze(outputTrack);
  }
  Object.freeze(tracks);check();
  const output=Object.freeze({tracks,counts});pin=derivedTicket.retainPhysical({token:output,cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});
  ownership=createEvidencePayloadOwnership({...scope,pin});pin=null;finish(derivedTicket);derivedTicket=null;
  finish(censusTicket);censusTicket=null;finish(enumerationTicket);enumerationTicket=null;finish(controllerTicket);controllerTicket=null;finish(normalizationTicket);normalizationTicket=null;
  let released=false;const heldSupport=support,heldOwnership=ownership;
  const result=Object.freeze({tracks,counts,...(normalizeOverview?{canonicalTrack:track}:{}),isCurrent(){try{return !released&&current()&&isEvidencePayloadOwnership(heldOwnership,scope)&&!released;}catch{return false;}},release(){if(released)return;released=true;heldOwnership.release();heldSupport.release();}});
  if(!result.isCurrent()){result.release();throw abort();}transferred=true;return result;
 }finally{
  signal?.removeEventListener('abort',stop);support?.retirementSignal.removeEventListener('abort',stop);pin?.release();finish(derivedTicket);finish(censusTicket);finish(enumerationTicket);finish(controllerTicket);finish(normalizationTicket);
  if(!transferred){ownership?.release();support?.release();}
 }
}
