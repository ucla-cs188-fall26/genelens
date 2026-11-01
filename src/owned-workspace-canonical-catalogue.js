import {readOriginalEvidenceProjectionOrigin} from '../shared/automatic-presentation.js';
import {readOwnedWorkspacePublication,readOwnedWorkspaceTranscriptSource} from './owned-workspace-publication.js';
import {prepareOwnedWorkspaceImportProjection,prepareOwnedTranscriptWorkspaceImportProjection,prepareOwnedReferenceImportProjection} from './owned-reference-import-projection.js';
import {readOwnedEvidencePreparationInput,readEvidenceSourceVisualIdentity,readOwnedEvidenceVisualSourceIdentity} from './use-owned-evidence-tracks.js';
import {readOwnedChromosomeOverview} from './owned-chromosome-overview.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {estimateTranscriptEnumeration} from './owned-transcript-catalogue-preparation.js';
import {assertTranscriptCoercionEnvironment} from '../shared/transcript-catalogue-work.js';
import {collectTranscriptContextModelsWork,projectTranscriptContextModelsWork} from '../shared/transcript-context.js';
import {createProjectionWorkScope} from '../shared/projection-work.js';
import {createEvidencePayloadOwnership,isEvidencePayloadOwnership} from './evidence-payload-ownership.js';

const publications=new WeakMap(),own=Object.getOwnPropertyDescriptor,emptyReferences=Object.freeze([]);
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
export async function prepareOwnedWorkspaceCanonicalCatalogue(workspace,options={}){return prepareCanonicalCatalogue(workspace,options,true);}
export async function prepareOwnedReferenceCanonicalCatalogue(features,options={}){return prepareCanonicalCatalogue(features,options,false);}
async function prepareCanonicalCatalogue(source,{scope:providedScope,readState,referenceSources=[],referenceTrackGroups=[],overviewSource,projectionTracks,includeWorking=true,onSourceAdmitted=()=>{},isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={},nativeWorkspace){
 if(typeof isCurrent!=='function'||typeof onSourceAdmitted!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Captured canonical source and bounded scheduler required.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native canonical cancellation signal required.');
 if(!nativeWorkspace&&typeof readState!=='function')throw TypeError('Captured reference mapping required.');
 const scope=Object.freeze({ledger:providedScope?.ledger,actorId:providedScope?.actorId,sessionToken:providedScope?.sessionToken}),input=nativeWorkspace?readOwnedWorkspaceTranscriptSource(source,scope):readOwnedEvidencePreparationInput(source,scope);if(!input)throw unavailable();
 if(!Array.isArray(referenceSources)||!Array.isArray(referenceTrackGroups)||!nativeWorkspace&&(referenceSources.length||referenceTrackGroups.length))throw TypeError('Positional native reference-source inputs required.');
 if(projectionTracks!==undefined&&!Array.isArray(projectionTracks))throw TypeError('Actual projection track plan required.');
 const controller=new AbortController(),imports=[],references=[];let support,nativeVisual,overviewSupport,overviewControlTicket,groupTicket,mappingState,controlTicket,enumerationTicket,derivedTicket,pin,ownership,transferred=false,steps=0;
 const stop=()=>{if(signal?.aborted||support?.retirementSignal.aborted||overviewSupport?.retirementSignal.aborted||references.some(item=>item.support.retirementSignal.aborted))controller.abort();};signal?.addEventListener('abort',stop);if(signal?.aborted)stop();
 const referencesCurrent=()=>references.every(item=>item.support.isCurrent()&&item.readState()===item.state&&item.isCurrent()===true);
 const overviewCurrent=()=>!overviewSupport||overviewSupport.isCurrent()&&overviewSource.isCurrent()===true;
 const current=()=>{environment();if(controller.signal.aborted||!support?.isCurrent()||!referencesCurrent()||!overviewCurrent())return false;const mapping=nativeWorkspace||!mappingState||readState()===mappingState,ready=isCurrent()===true;environment();return mapping&&ready&&!controller.signal.aborted&&support.isCurrent()&&referencesCurrent()&&overviewCurrent()&&(nativeWorkspace||!mappingState||readState()===mappingState);};
 const check=()=>{if(!current()){controller.abort();throw abort();}};
 const step=async phase=>{if(controller.signal.aborted)throw abort();if(++steps>=workQuantum){steps=0;check();await wait(schedule(Object.freeze({phase})),controller.signal);check();}};
 const reserve=async reservation=>{check();const ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation});try{await wait(ticket.ready,controller.signal);check();return ticket;}catch(error){finish(ticket);throw error;}};
 try{
  support=await input.acquire({signal:controller.signal});support.retirementSignal.addEventListener('abort',stop);if(support.retirementSignal.aborted)stop();check();
  const depth=nativeWorkspace?input.counts.maxDepth:64,nativeState=nativeWorkspace?own(source,'state')?.value:null;if(nativeWorkspace&&(!nativeState||typeof nativeState!=='object'))throw unavailable();
  controlTicket=await reserve(estimateEvidenceEnvelope({intentUnits:0,aliasCount:sum(depth,nativeWorkspace?own(nativeState,'tracks')?.value?.length??0:1,referenceSources.length,referenceTrackGroups.length,projectionTracks?.length??0,8)}).reservation);
  if(nativeWorkspace&&input.identity&&!overviewSource&&(referenceSources.length||referenceTrackGroups.length)){const pending=new AbortController(),cancel=()=>pending.abort();controller.signal.addEventListener('abort',cancel,{once:true});try{nativeVisual=await input.acquire({signal:pending.signal});}finally{controller.signal.removeEventListener('abort',cancel);}check();}
  const state=nativeWorkspace?own(source,'state')?.value:readState();if(!state||typeof state!=='object')throw unavailable();
  mappingState=state;check();
  const original=nativeWorkspace?own(state,'tracks')?.value??[]:[support.track];if(!Array.isArray(original))throw TypeError('Working tracks must be an array.');
  if(!nativeWorkspace&&!support.enumerationBounds)throw unavailable();
  const tracks=[],overlays=state.overlays===undefined?{}:state.overlays,ordered=new Map();
  if(overviewSource){if(typeof overviewSource.isCurrent!=='function'||overviewSource.scope?.actorId!==scope.actorId)throw unavailable();const descriptor=readOwnedChromosomeOverview(overviewSource.overview,overviewSource.scope);if(!descriptor)throw unavailable();overviewSupport=await descriptor.acquire({signal:controller.signal});overviewSupport.retirementSignal.addEventListener('abort',stop);stop();check();overviewControlTicket=await reserve(estimateEvidenceEnvelope({intentUnits:0,aliasCount:sum(overviewSupport.counts.maxDepth,8)}).reservation);}
  // Match the actual evidence projection: later duplicate IDs replace values
  // while preserving their first insertion position, including non-gene rows.
  if(includeWorking||!nativeWorkspace)for(const track of original){await step('canonical-source-track-index');ordered.set(track.id,{track,reference:null});}
  const appendReference=async(entry,expectedTrack)=>{await step('canonical-reference-source');if(typeof entry?.readState!=='function'||typeof entry?.isCurrent!=='function')throw TypeError('Captured reference source mapping and currentness required.');const descriptor=readOwnedEvidencePreparationInput(entry.features,entry.scope);if(!descriptor||entry.scope?.actorId!==scope.actorId)throw unavailable();
   const held=await descriptor.acquire({signal:controller.signal}),reference={features:entry.features,scope:entry.scope,readState:entry.readState,isCurrent:entry.isCurrent,support:held,state:undefined,descriptor};references.push(reference);if(nativeVisual&&descriptor.visualIdentity)reference.visual=await descriptor.acquireVisual({signal:controller.signal});held.retirementSignal.addEventListener('abort',stop);reference.state=entry.readState();stop();check();if(!held.enumerationBounds)throw unavailable();if(expectedTrack)for(const key of ['id','kind','source','sourceVersion'])if(own(expectedTrack,key)?.value!==own(held.track,key)?.value)throw unavailable();ordered.set(held.track.id,{track:held.track,reference});
  };
  for(const entry of referenceSources)await appendReference(entry);
  if(referenceTrackGroups.length&&!(overviewSupport&&overviewSource.replaceGenes===true)){let aliases=0;for(const group of referenceTrackGroups){await step('canonical-reference-group-count');if(!Array.isArray(group.tracks))throw TypeError('Actual reference track array required.');aliases=sum(aliases,group.tracks.length);}
   groupTicket=await reserve(estimateEvidenceEnvelope({intentUnits:0,aliasCount:sum(aliases,8)}).reservation);const candidates=new Map(),needed=new Set();
   if(projectionTracks)for(const track of projectionTracks){await step('canonical-reference-needed');if(track.kind==='genes')needed.add(track.id);}
   for(const group of referenceTrackGroups)for(const track of group.tracks){await step('canonical-reference-group-index');candidates.set(own(track,'id')?.value,{track,group});}
   for(const [id,{track,group}]of candidates){await step('canonical-reference-group-select');const kind=own(track,'kind')?.value;if(kind!=='genes'){ordered.set(id,{track:{id,kind},reference:null});continue;}if(overlays.genes===false||overlays[id]===false||projectionTracks&&!needed.has(id))continue;if(includeWorking&&ordered.get(id)?.track===track)continue;
    await appendReference({features:own(track,'features')?.value,scope:group.scope,readState:group.readState,isCurrent:group.isCurrent},track);
   }
  }
  const replaceOverview=overviewSupport&&overviewSource.replaceGenes===true,appendOverview=overviewSupport&&overviewSource.appendGenes===true&&overlays.genes!==false&&overlays[overviewSupport.track?.id]!==false;
  const plan=replaceOverview?[]:projectionTracks===undefined?ordered.values():[];
  if(projectionTracks!==undefined)for(const projected of projectionTracks){await step('canonical-projection-plan');if(projected.kind!=='genes'||overlays.genes===false||overlays[projected.id]===false)continue;if(replaceOverview){if(projected.id!=='chromosome-genes')throw unavailable();continue;}const actual=ordered.get(projected.id);if(!actual||actual.track.kind!=='genes')throw unavailable();plan.push(actual);}
  if(replaceOverview&&overlays.genes!==false&&overlays['chromosome-genes']!==false)tracks.push(Object.freeze({id:'chromosome-genes',kind:'genes',label:overviewSupport.track?.label||'Chromosome gene regions',type:'genePred',features:overviewSupport.genes,truncated:overviewSource.overview.truncated}));
  check();onSourceAdmitted();check();
  for(const {track,reference} of plan){await step('canonical-source-track');if(track.kind!=='genes'||overlays[track.id]===false||overlays[track.kind]===false)continue;
   const prepared=await (reference?prepareOwnedReferenceImportProjection(reference.features,{scope:reference.scope,readState:reference.readState,isCurrent:current,signal:controller.signal,schedule,workQuantum}):nativeWorkspace?prepareOwnedTranscriptWorkspaceImportProjection(track,source,support,{scope,readState:()=>state,isCurrent:current,signal:controller.signal,schedule,workQuantum}):prepareOwnedReferenceImportProjection(source,{scope,readState:()=>{if(readState()!==state)throw abort();return state;},isCurrent:current,signal:controller.signal,schedule,workQuantum}));check();if(!prepared.isCurrent()){prepared.release();throw abort();}imports.push(prepared);for(const projected of prepared.tracks)tracks.push(projected);
  }
  const censusTracks=appendOverview?[...tracks,{id:overviewSupport.track?.id,source:overviewSupport.track?.source,sourceVersion:overviewSupport.sourceVersion,features:overviewSupport.genes,overviewOccurrence:true}]:tracks;
  let rows=0,primitiveWidth=0;for(const track of censusTracks)for(const group of [track.features||[],track.overflow||[]])for(const feature of group){await step('canonical-source-census');if(!track.overviewOccurrence&&feature.geometry==='summary')continue;rows++;if(typeof feature==='string')primitiveWidth=Math.max(primitiveWidth,feature.length);}
  let sourceBounds=nativeWorkspace?input.counts:support.enumerationBounds;
  for(const reference of references){await step('canonical-reference-bound');sourceBounds={maxOwnStringKeys:Math.max(sourceBounds.maxOwnStringKeys,reference.support.enumerationBounds.maxOwnStringKeys),maxOwnKeyUnits:Math.max(sourceBounds.maxOwnKeyUnits,reference.support.enumerationBounds.maxOwnKeyUnits)};}
  if(overviewSupport)sourceBounds={maxOwnStringKeys:Math.max(sourceBounds.maxOwnStringKeys,overviewSupport.enumerationBounds.maxOwnStringKeys),maxOwnKeyUnits:Math.max(sourceBounds.maxOwnKeyUnits,overviewSupport.enumerationBounds.maxOwnKeyUnits)};
  const bounds=Object.freeze({maxOwnStringKeys:Math.max(sum(sourceBounds.maxOwnStringKeys,32),sum(primitiveWidth,1)),maxOwnKeyUnits:Math.max(sum(sourceBounds.maxOwnKeyUnits,2048),sum(integer(16*primitiveWidth),6)),maxOwnSymbols:0});
  enumerationTicket=await reserve(estimateTranscriptEnumeration(bounds));
  let D=nativeWorkspace?input.counts.bytes:input.counts.frameBytes,H=depth;for(const reference of references){D=sum(D,reference.descriptor.counts.frameBytes);H=Math.max(H,64);}let keys=0,identityUnits=0,coercionUnits=0,listEntries=0,maxLists=0,mapped=0;
  if(overviewSupport){D=sum(D,overviewSupport.counts.bytes);H=Math.max(H,overviewSupport.counts.maxDepth);}
  const units=value=>typeof value==='string'?value.length:value!==null&&typeof value==='object'?integer(16*D*H):32;
  const list=async value=>{if(value==null)return 0;if(Array.isArray(value)){for(const item of value){await step('canonical-coercion-census');if(item!==null&&typeof item==='object')coercionUnits=sum(coercionUnits,integer(16*D*H));else if(typeof item==='string')coercionUnits=sum(coercionUnits,item.length);}return value.length;}
   if(typeof value==='string'){let count=0,start=0;for(let n=0;n<value.length;n++){await step('canonical-list-census');if(value[n]===','){if(n>start)count++;start=n+1;}}return count+(start<value.length?1:0);}
   if(typeof value==='object')coercionUnits=sum(coercionUnits,integer(16*D*H));return 32;
  };
  for(const track of censusTracks)for(const group of [track.features||[],track.overflow||[]])for(const feature of group){
   await step('canonical-key-census');if(!track.overviewOccurrence&&feature.geometry==='summary')continue;keys=sum(keys,Reflect.ownKeys(Object(feature)).length,16);
   const details=feature.details||{},model=details.transcriptModel||{},anchor=feature.referenceAnchor??feature.anchor,provenance=feature.provenance||{};
   if(anchor&&typeof anchor==='object')keys=sum(keys,Reflect.ownKeys(anchor).length);
   for(const value of [track.id,track.source,track.sourceVersion,feature.id,feature.name,feature.sourceRecordId,feature.transcriptId,feature.sourceRecordKey,details.name,model.id,model.sourceVersion,details.genome,details.chrom,details.txStart,details.txEnd,details.chromStart,details.chromEnd,feature.referenceStart,feature.referenceEnd,feature.start,feature.end,anchor?.assembly,anchor?.contig,anchor?.start,anchor?.end,anchor?.start0,anchor?.end0,provenance.source,provenance.track,provenance.sourceVersion])identityUnits=sum(identityUnits,units(value));
   let entries=0;for(const value of [details.exonStarts,details.exonEnds,details.blockStarts,details.blockSizes])entries=sum(entries,await list(value));
   if(Array.isArray(feature.structuralAnnotation?.exons))entries=sum(entries,feature.structuralAnnotation.exons.length);listEntries=sum(listEntries,entries);maxLists=Math.max(maxLists,entries);
   if(Array.isArray(feature.mappedSegments)){mapped=sum(mapped,feature.mappedSegments.length);for(const segment of feature.mappedSegments){await step('canonical-map-census');for(const value of [segment?.start,segment?.end,segment?.referenceStart,segment?.referenceEnd])if(typeof value==='string'||value!==null&&typeof value==='object')coercionUnits=sum(coercionUnits,units(value));}}
   else for(const value of [details.txStart??details.chromStart??feature.start,details.txEnd??details.chromEnd??feature.end])if(typeof value==='string'||value!==null&&typeof value==='object')coercionUnits=sum(coercionUnits,units(value));
  }
  const recipeSlots=nativeWorkspace&&!overviewSupport?sum(integer(24*references.length),integer(4*(projectionTracks?.length??0))):0;
  const retainedRows=sum(recipeSlots,integer((nativeVisual?16:8)*rows),keys,integer(2*mapped),integer(8*sum(censusTracks.length,references.length)),16),retainedBytes=sum(integer(64*recipeSlots),integer((nativeVisual?1536:1024)*rows),integer(64*keys),integer(96*mapped),integer(512*sum(censusTracks.length,references.length)),2048);
  const reservation={readers:0,transientBytes:sum(retainedBytes,integer(16*D),integer(8*identityUnits),integer(8*coercionUnits),integer(64*keys),integer(128*sum(listEntries,maxLists))),retainedBytes,rowSlots:sum(retainedRows,integer(4*rows),integer(8*maxLists),integer(8*mapped),32),keySlots:sum(integer(2*keys),integer(4*mapped),integer((nativeVisual?16:8)*rows),64)};
  derivedTicket=await reserve(reservation);await step('canonical-constructor-admitted');check();
  const options=createProjectionWorkScope({workQuantum,isCurrent:()=>!controller.signal.aborted}),models=await run(collectTranscriptContextModelsWork(tracks,{overlays:{},overview:appendOverview?overviewSource.overview:null},options),{check,signal:controller.signal,schedule});
  for(const model of models){await step('canonical-output-freeze');if(model.transcriptSource)Object.freeze(model.transcriptSource);if(Array.isArray(model.mappedSegments))Object.freeze(model.mappedSegments);Object.freeze(model);}Object.freeze(models);check();
  const counts=Object.freeze({sourceRows:rows,models:models.length,properties:keys,identityUnits,coercionUnits,listEntries,maxLists,mapSegments:mapped,sourceBytes:D,sourceDepth:H}),output=Object.freeze({models,counts});pin=derivedTicket.retainPhysical({token:output,cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});ownership=createEvidencePayloadOwnership({...scope,pin});pin=null;finish(derivedTicket);derivedTicket=null;
  finish(enumerationTicket);enumerationTicket=null;finish(controlTicket);controlTicket=null;finish(overviewControlTicket);overviewControlTicket=null;finish(groupTicket);groupTicket=null;
  let live=true,consumers=1,closed=false;const retainedSupport=support,retainedImports=imports,retainedOwnership=ownership;
  const retainedReferences=references;
  // Distinct observed-geometry role. Scientific catalogue retirement still
  // cancels every original action/currentPart gate; only captured visual
  // consumers retain these separately paid original supports.
  let visualReferences=1,visualClosed=false;
  const visualEntries=nativeVisual?models.map(model=>{const reference=references.find(item=>item.support.track.id===model.transcriptSource?.track);return {model,reference,mapping:reference?mappingIdentity(reference.state):null};}):[];
  const visualPin=nativeVisual?ownership.retain():null;
  const visualRelease=()=>{if(--visualReferences||visualClosed)return;visualClosed=true;for(const reference of references)reference.visual?.release();nativeVisual?.release();visualPin?.release();};
  const visualCurrent=()=>!visualClosed&&nativeVisual?.isCurrent()===true;
  const visualAcquire=()=>{
   if(!available()||!visualCurrent())return null;visualReferences++;let released=false;
   return Object.freeze({identity:input.identity,retirementSignal:nativeVisual.retirementSignal,isCurrent:()=>!released&&visualCurrent(),modelGate(model){
    const entry=visualEntries.find(item=>item.model===model);if(!entry||released)return null;let presentation=null;
    const current=()=>!released&&visualCurrent()&&(!entry.reference||(presentation??entry.reference.visual)?.isCurrent()===true);
    return Object.freeze({isCurrent:current,identity:entry.reference?.visual?.identity??input.identity,
     observePresentation(){if(!current())return false;if(!entry.reference)return true;if(!presentation)presentation=entry.reference.visual.observePresentation?.()??null;return presentation?.isCurrent()===true;},
     releasePresentation(){const held=presentation;presentation=null;held?.release();},
     matches(workspace,nextScope,options){
      if(!current()||readOwnedWorkspaceTranscriptSource(workspace,nextScope)?.identity!==input.identity||options.overviewSource||!entry.reference&&options.includeWorking!==includeWorking)return false;
      const id=model.transcriptSource?.track;if(workspace.state.overlays?.genes===false||workspace.state.overlays?.[id]===false)return false;
      let planned;for(const track of options.projectionTracks??[])if(track.id===id)planned=track;if(!planned||planned.kind!=='genes')return false;if(!entry.reference)return workingTrack(workspace,planned);
      let sourceEntry,sourceTrack;for(const candidate of options.referenceSources??[])if(candidate.track?.id===id){sourceEntry=candidate;sourceTrack=candidate.track;}for(const group of options.referenceTrackGroups??[])for(const track of group.tracks??[])if(track.id===id){sourceEntry=group;sourceTrack=track;}
      if(!sourceEntry||sourceTrack?.kind!=='genes')return false;const state=sourceEntry.readState?.();if(!state||!sameVisualMapping(entry.mapping,state))return false;
      const identity=readEvidenceSourceVisualIdentity(sourceEntry.features??sourceTrack.features,sourceEntry.scope)??readOwnedEvidenceVisualSourceIdentity(sourceTrack,sourceEntry.scope,{workspaceId:workspace.id,genome:state.genome,chrom:state.chrom});
      return identity!==null&&(identity===entry.reference.visual.identity||presentation?.successorIdentity===identity);
     },
     subscribe(listener){const signal=entry.reference?.visual?.presentationRetirementSignal??entry.reference?.visual?.retirementSignal;nativeVisual.retirementSignal.addEventListener('abort',listener);signal?.addEventListener('abort',listener);return()=>{nativeVisual.retirementSignal.removeEventListener('abort',listener);signal?.removeEventListener('abort',listener);};}
    });
   },release(){if(released)return;released=true;visualRelease();}});
  };

  const release=()=>{if(--consumers||closed)return;closed=true;visualRelease();signal?.removeEventListener('abort',stop);retainedSupport.retirementSignal.removeEventListener('abort',stop);retainedOwnership.release();for(const imported of retainedImports)imported.release();for(const reference of retainedReferences){reference.support.retirementSignal.removeEventListener('abort',stop);reference.support.release();}if(overviewSupport){overviewSupport.retirementSignal.removeEventListener('abort',stop);overviewSupport.release();}retainedSupport.release();};
  const available=()=>{let ready=false;try{ready=live&&current()&&isEvidencePayloadOwnership(retainedOwnership,scope);}catch{}if(!ready)controller.abort();return ready;};
  const record={scope,models,counts,acquireVisual:visualAcquire,visualSupported:!!nativeVisual,spanSupported:nativeWorkspace,transcriptIdentity:input.identity,referencePlan:nativeWorkspace&&references.length&&!overviewSupport?referencePlan(source,projectionTracks,{referenceSources,referenceTrackGroups,includeWorking}):null,originalPlan:nativeWorkspace&&!referenceSources.length&&!referenceTrackGroups.length&&!overviewSupport?originalNativePlan(source,projectionTracks):null,enumerationBounds:bounds,signal:controller.signal,current:available,async acquire({signal:childSignal}={}){
   if(!available())throw abort();consumers++;let transferred=false,ticket,wrapper;
   try{ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:estimateEvidenceEnvelope({intentUnits:0,aliasCount:1}).reservation});await wait(ticket.ready,childSignal?AbortSignal.any([childSignal,controller.signal]):controller.signal);if(!available()||childSignal?.aborted)throw abort();wrapper=ticket.retainPhysical({token:Object.freeze({}),cost:estimateEvidenceEnvelope({intentUnits:0,aliasCount:1}).retainedCost});transferred=true;let released=false;return Object.freeze({models,counts,enumerationBounds:bounds,retirementSignal:controller.signal,isCurrent:()=>!released&&available()&&!childSignal?.aborted,release(){if(released)return;released=true;wrapper.release();release();}});}finally{finish(ticket);if(!transferred)release();}
  }};
  const result=Object.freeze({models,counts,isCurrent:available,retirementSignal:controller.signal,release(){if(!live)return;live=false;controller.abort();release();}});publications.set(result,record);if(!available()){result.release();throw abort();}transferred=true;return result;
 }finally{pin?.release();finish(derivedTicket);finish(enumerationTicket);finish(controlTicket);finish(overviewControlTicket);finish(groupTicket);if(!transferred){nativeVisual?.release();for(const reference of references)reference.visual?.release();signal?.removeEventListener('abort',stop);support?.retirementSignal.removeEventListener('abort',stop);ownership?.release();for(const imported of imports)imported.release();for(const reference of references){reference.support.retirementSignal.removeEventListener('abort',stop);reference.support.release();}if(overviewSupport){overviewSupport.retirementSignal.removeEventListener('abort',stop);overviewSupport.release();}support?.release();}}
}

export function readOwnedCanonicalCatalogue(catalogue,scope){const record=publications.get(catalogue);return record&&record.scope.ledger===scope?.ledger&&record.scope.actorId===scope?.actorId&&record.scope.sessionToken===scope?.sessionToken&&record.current()?Object.freeze({spanSupported:record.spanSupported,visualSupported:record.visualSupported,models:record.models,counts:record.counts,enumerationBounds:record.enumerationBounds,acquireVisual:record.acquireVisual,acquire:record.acquire}):null;}

// This recipe is minted only AFTER the original admitted constructor accepts
// this exact original producer output. It contains no payload aliases.
function nativePlanOrigin(workspace,projectionTracks,custom=false){
 const origin=readOriginalEvidenceProjectionOrigin(projectionTracks),state=workspace.state;
 return !!origin?.live&&origin.noAnalysis&&origin.automaticCompatible&&origin.stateTracks?.deref()===state.tracks&&(!custom||origin.custom&&state.genome==='custom'&&origin.sourceTracks?.deref()===state.tracks);
}
function genePlan(tracks){const plan=[];for(const track of tracks)if(track.kind==='genes')plan.push(track.id);return Object.freeze(plan);}
function sameGenePlan(plan,tracks){let index=0;for(const track of tracks)if(track.kind==='genes'&&plan[index++]!==track.id)return false;return index===plan.length;}
function originalNativePlan(workspace,projectionTracks){return nativePlanOrigin(workspace,projectionTracks,true)?genePlan(projectionTracks):null;}
function mappingIdentity(state){return state?[state.genome,state.chrom,state.start,state.sequence,state.reference,state.sequenceRevision?.id,state.browsingReference===true,state.browseLocation?.genome,state.browseLocation?.chrom,state.browseLocation?.start,state.browseLocation?.end]:null;}
function workingTrack(workspace,track){for(const original of workspace.state.tracks)if(original===track)return true;return false;}
function lastReferenceTrack(groups,id){let found;for(const group of groups){if(!Array.isArray(group.tracks))return null;for(const track of group.tracks)if(track.id===id)found=track;}return found;}
function referenceGroup(groups,track){for(let i=groups.length-1;i>=0;i--)for(let j=groups[i].tracks.length-1;j>=0;j--)if(groups[i].tracks[j]===track)return groups[i];return null;}
// Construct once, after admission; render-time matching below allocates no recipe
// arrays, Sets, Maps or per-candidate wrappers and never scans scientific rows.
function referencePlan(workspace,projectionTracks,{referenceSources=[],referenceTrackGroups=[],includeWorking=true,overviewSource}={}){
 if(overviewSource||!nativePlanOrigin(workspace,projectionTracks))return null;
 const plan=genePlan(projectionTracks),sources=[];
 const append=(entry,track=entry.track)=>{if(entry?.isCurrent?.()!==true)return false;const descriptor=readOwnedEvidencePreparationInput(entry.features??track?.features,entry.scope),mapping=mappingIdentity(entry.readState?.());if(!descriptor||!mapping)return false;sources.push(descriptor,entry.scope.ledger,entry.scope.actorId,entry.scope.sessionToken,track?.id,track?.kind,track?.source,track?.sourceVersion,...mapping);return true;};
 for(const entry of referenceSources)if(!append(entry))return null;
 for(const id of plan){const track=lastReferenceTrack(referenceTrackGroups,id);if(track===null)return null;if(!track||track.kind!=='genes'||workspace.state.overlays?.genes===false||workspace.state.overlays?.[id]===false||includeWorking&&workingTrack(workspace,track))continue;const group=referenceGroup(referenceTrackGroups,track);if(!append(group,track))return null;}
 return sources.length?Object.freeze({includeWorking,plan,sources:Object.freeze(sources)}):null;
}
function matchReferenceSource(expected,index,entry,track=entry.track){
 if(entry?.isCurrent?.()!==true)return -1;
 const scope=entry.scope,descriptor=readOwnedEvidencePreparationInput(entry.features??track?.features,scope),state=entry.readState?.();
 if(!descriptor||!state||expected[index++]!==descriptor||expected[index++]!==scope.ledger||expected[index++]!==scope.actorId||expected[index++]!==scope.sessionToken||expected[index++]!==track?.id||expected[index++]!==track?.kind||expected[index++]!==track?.source||expected[index++]!==track?.sourceVersion)return -1;
 if(expected[index++]!==state.genome||expected[index++]!==state.chrom||expected[index++]!==state.start||expected[index++]!==state.sequence||expected[index++]!==state.reference||expected[index++]!==state.sequenceRevision?.id||expected[index++]!==(state.browsingReference===true)||expected[index++]!==state.browseLocation?.genome||expected[index++]!==state.browseLocation?.chrom||expected[index++]!==state.browseLocation?.start||expected[index++]!==state.browseLocation?.end)return -1;
 return index;
}
function matchesReferencePlan(recipe,workspace,projectionTracks,options){
 if(options.overviewSource||options.includeWorking!==recipe.includeWorking||!nativePlanOrigin(workspace,projectionTracks)||!sameGenePlan(recipe.plan,projectionTracks))return false;
 let index=0;for(const entry of options.referenceSources??emptyReferences){index=matchReferenceSource(recipe.sources,index,entry);if(index<0)return false;}
 const groups=options.referenceTrackGroups??emptyReferences;
 for(const id of recipe.plan){const track=lastReferenceTrack(groups,id);if(track===null)return false;if(!track||track.kind!=='genes'||workspace.state.overlays?.genes===false||workspace.state.overlays?.[id]===false||recipe.includeWorking&&workingTrack(workspace,track))continue;index=matchReferenceSource(recipe.sources,index,referenceGroup(groups,track),track);if(index<0)return false;}
 return index===recipe.sources.length;
}
export function continuesOwnedCanonicalOriginalPlan(catalogue,workspace,scope,projectionTracks,options={}){
 const record=publications.get(catalogue);if(!record?.transcriptIdentity||!record.current())return false;
 const input=readOwnedWorkspaceTranscriptSource(workspace,scope);if(!input||input.identity!==record.transcriptIdentity)return false;
 if(record.referencePlan)return matchesReferencePlan(record.referencePlan,workspace,projectionTracks,options);
 if(record.originalPlan==null||options.referenceSources?.length||options.referenceTrackGroups?.length||options.overviewSource)return false;
 return nativePlanOrigin(workspace,projectionTracks,true)&&sameGenePlan(record.originalPlan,projectionTracks);
}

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


function sameVisualMapping(expected,state){return expected[0]===state.genome&&expected[1]===state.chrom&&expected[2]===state.start&&expected[3]===state.sequence&&expected[4]===state.reference&&expected[5]===state.sequenceRevision?.id&&expected[6]===(state.browsingReference===true)&&expected[7]===state.browseLocation?.genome&&expected[8]===state.browseLocation?.chrom&&expected[9]===state.browseLocation?.start&&expected[10]===state.browseLocation?.end;}
// Weak inputs carry no new raw-data ownership. Only an already captured private
// model visual gate can ask whether its exact source is still represented.
export function canonicalSourceVisualContext(workspace,scope,options){if(!workspace||!scope)return null;const source=new WeakRef(workspace),groups=new WeakRef(options.referenceTrackGroups),references=new WeakRef(options.referenceSources),tracks=options.projectionTracks?new WeakRef(options.projectionTracks):null;const includeWorking=options.includeWorking,overviewSource=!!options.overviewSource;return Object.freeze({allows(gate){const current=source.deref(),referenceTrackGroups=groups.deref(),referenceSources=references.deref(),projectionTracks=tracks?.deref();return !!current&&!!referenceTrackGroups&&!!referenceSources&&gate?.matches(current,scope,{referenceTrackGroups,referenceSources,projectionTracks,includeWorking,overviewSource})===true;}});}
