import {trackCompatibility} from '../shared/evidence.js';
import {isSignalTrack} from '../shared/shared-signal-scale.js';
import {createEvidenceSourceVisualEpoch,observedSourceVersion} from './evidence-source-visual.js';
import {prepareEvidenceSourceTrack,evidenceSourceVersionConflict} from './evidence-source-track.js';
import {useEffect,useInsertionEffect,useMemo,useRef,useState} from 'react';
import {createEvidenceSharedReader} from './evidence-shared-reader.js';
import {createOwnedEvidenceCache} from './evidence-owned-cache.js';
import {createEvidencePublicationStore} from './evidence-publication-store.js';
import {useEvidencePublicationSnapshot} from './use-evidence-publication-snapshot.js';
import {createEvidencePayloadOwnership,createEvidenceCompositeOwnership,isEvidencePayloadOwnership,readEvidenceOwnershipConstructionBounds,evidenceOwnedConstructionField} from './evidence-payload-ownership.js';
import {estimateEvidenceProjection,estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {mergeEvidenceTiles} from '../shared/evidence-viewport.js';
import {sameEvidenceJSON} from '../shared/evidence-wire-equality.js';
import {retryEvidenceTransport} from '../shared/evidence-transport-retry.js';
import {awaitEvidenceOwnership} from '../shared/evidence-progress-wire.js';
import {createEvidenceDependencySource,EVIDENCE_DEPENDENCY_SOURCE,selectedEvidenceSourceMatches} from '../shared/evidence-selected-source.js';
import {createSelectedEvidenceDependencyStateOwner} from '../shared/selected-evidence-dependency-state.js';
const empty=Object.freeze([]),initial=Object.freeze({tracks:empty});
// Public, stateless empty placeholder only. No actor data/cache/listeners live here.
const idle=Object.freeze({getSnapshot:()=>initial,subscribe:()=>()=>{},connect:()=>({commit(){},disconnect(){}}),dispose(){}});
const fields=['readers','transientBytes','retainedBytes','rowSlots','keySlots'];
const abort=()=>new DOMException('Evidence view retired.','AbortError');
const immutable=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))immutable(child);Object.freeze(value);}return value;};
export const remoteEvidenceIntent=intent=>!intent.source||intent.source==='UCSC';
const resourceError=error=>error?.name==='ResourceLimitError';
const preparationInputs=new WeakMap(),visualInputs=new WeakMap(),publishedPreparationTracks=new WeakMap(),publishedVisualTracks=new WeakMap();
const finishPreparationTicket=ticket=>{if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring'].includes(status))ticket.finish();};
function awaitPreparationTicket(value,retirement,caller){
 const observed=Promise.resolve(value);
 if(retirement.aborted||caller?.aborted){observed.catch(()=>{});return Promise.reject(abort());}
 return new Promise((resolve,reject)=>{
  let settled=false;
  const finish=(value,error)=>{if(settled)return;settled=true;retirement.removeEventListener('abort',stop);caller?.removeEventListener('abort',stop);if(error)reject(error);else resolve(value);};
  const stop=()=>{if(retirement.aborted||caller?.aborted)finish(null,abort());};
  retirement.addEventListener('abort',stop);caller?.addEventListener('abort',stop);
  observed.then(value=>finish(value,null),error=>finish(null,error));
 });
}
function preparationCurrent(state){
 try{
  if(!state?.live||!state.committed)return false;
  const {ownership,scope,current}=state;
  return isEvidencePayloadOwnership(ownership,scope)&&current()===true&&isEvidencePayloadOwnership(ownership,scope)&&state.live&&state.committed&&state.ownership===ownership&&state.current===current;
 }catch{return false;}
}
function retirePreparation(state){if(!state)return;state.visualEpochLoan?.release();state.visualEpochLoan=null;state.live=false;state.committed=false;state.retirement?.abort();state.retirement=null;state.ownership=null;state.scope=null;state.current=null;state.features=null;state.track=null;state.counts=null;state.visualEpoch=null;}
function preparationDescriptor(reference,publishedCounts,intentUnits,priority){
 return Object.freeze({counts:publishedCounts,get visualIdentity(){const state=reference.deref();return preparationCurrent(state)&&state.visualEpoch?.isCurrent()?state.visualEpoch.identity:null;},async acquireVisual({signal,track,presentation=false}={}){
  const state=reference.deref();if(!preparationCurrent(state)||!state.visualEpoch?.isCurrent()||signal?.aborted||track!==undefined&&(track.features!==state.features||track!==state.track&&publishedPreparationTracks.get(track)?.deref()!==state))throw abort();
  const scope=state.scope,epoch=presentation?state.visualEpoch.retainPresentation():state.visualEpoch.retain(),body=state.ownership.retain(),estimate=estimateEvidenceEnvelope({intentUnits,aliasCount:3});let ticket,pin,transferred=false;
  try{ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority,reservation:estimate.reservation});await awaitEvidenceOwnership(ticket.ready,signal?AbortSignal.any([signal,epoch.retirementSignal]):epoch.retirementSignal);if(!epoch.isCurrent()||signal?.aborted)throw abort();pin=ticket.retainPhysical({token:Object.freeze({}),cost:estimate.retainedCost});let released=false,references=1;const drop=()=>{if(--references===0){body.release();epoch.release();pin.release();}};transferred=true;return Object.freeze({identity:epoch.identity,region:state.region,retirementSignal:epoch.retirementSignal,presentationRetirementSignal:epoch.presentationRetirementSignal,sourceQualified:false,get successorIdentity(){return !released?epoch.successorIdentity:null;},isCurrent:()=>!released&&epoch.isCurrent(),observePresentation(){if(released||!epoch.isCurrent())return null;const observed=epoch.retainPresentation();references++;let closed=false;return Object.freeze({identity:observed.identity,retirementSignal:observed.retirementSignal,get successorIdentity(){return !closed?observed.successorIdentity:null;},isCurrent:()=>!closed&&observed.isCurrent(),release(){if(closed)return;closed=true;observed.release();drop();}});},release(){if(released)return;released=true;drop();}});}finally{finishPreparationTicket(ticket);if(!transferred){pin?.release();body.release();epoch.release();}}
 },async acquire({signal}={}){
  let ticket,support,wrapper,wrapperPin;
  try{
   if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('A native preparation cancellation signal is required.');
   let captured=reference.deref();if(!preparationCurrent(captured))throw abort();
   const capturedScope=captured.scope,retirement=captured.retirement.signal,estimate=estimateEvidenceEnvelope({intentUnits,aliasCount:1});
   ticket=capturedScope.ledger.request({key:capturedScope.ledger.allocateResourceKey(),subscriber:{},priority,reservation:estimate.reservation});
   await awaitPreparationTicket(ticket.ready,retirement,signal);
   captured=reference.deref();if(!preparationCurrent(captured)||captured.scope!==capturedScope||signal?.aborted)throw abort();
   support=captured.ownership.retain();
   const token=Object.freeze({});wrapperPin=ticket.retain({token,cost:estimate.retainedCost});
   wrapper=createEvidencePayloadOwnership({...capturedScope,pin:wrapperPin});wrapperPin=null;
   if(signal?.aborted||!preparationCurrent(captured))throw abort();
   let released=false;const retainedSupport=support,retainedWrapper=wrapper;
   const result=Object.freeze({features:captured.features,track:captured.track,counts:publishedCounts,enumerationBounds:captured.enumerationBounds,ownsConstructionField:(key,value)=>!released&&preparationCurrent(reference.deref())&&evidenceOwnedConstructionField(retainedSupport,capturedScope,key,value),preparationKind:captured.enumerationBounds?'certified':'unavailable',preparationReason:captured.enumerationBounds?null:'Native construction metadata was not admitted or could not be certified.',retirementSignal:retirement,isCurrent:()=>!released&&preparationCurrent(reference.deref()),release(){if(released)return;released=true;retainedSupport.release();retainedWrapper.release();}});
   support=null;wrapper=null;return result;
  }finally{support?.release();wrapper?.release();wrapperPin?.release();finishPreparationTicket(ticket);}
 }});
}
function createPreparation({features,track,ownership,scope,current,counts,intentUnits,priority,visualEpoch=null,region=null}){
 const state={features,track,ownership,scope,current,counts,visualEpoch,region,enumerationBounds:readEvidenceOwnershipConstructionBounds(ownership,scope),live:true,committed:false,retirement:new AbortController()};
 if(visualEpoch)visualInputs.set(features,{ledger:scope.ledger,actorId:scope.actorId,sessionToken:scope.sessionToken,readIdentity:visualEpoch.readIdentity});
 state.descriptor=preparationDescriptor(new WeakRef(state),Object.freeze({...counts}),intentUnits,priority);return state;
}
// Support/construction only: consumers still require independent source/science guards.
export function readOwnedEvidencePreparationInput(features,scope){
 if(!preparationInputs.has(features))return null;
 const state=preparationInputs.get(features).deref();
 if(!state||state.scope?.ledger!==scope?.ledger||state.scope?.actorId!==scope?.actorId||state.scope?.sessionToken!==scope?.sessionToken||!preparationCurrent(state))return null;
 return state.descriptor;
}
// Original final-publication identity only; no payload/loan/science registrar.
export function readOwnedEvidenceVisualSourceIdentity(track,scope,region){const value=publishedVisualTracks.get(track);return value&&value.ledger===scope?.ledger&&value.actorId===scope?.actorId&&value.sessionToken===scope?.sessionToken&&value.region.workspaceId===region?.workspaceId&&value.region.genome===region.genome&&value.region.chrom===region.chrom?value.readIdentity():null;}
// Identity only: cannot read payloads, mint loans or restore scientific authority.
export function readEvidenceSourceVisualIdentity(features,scope){const entry=visualInputs.get(features);return entry&&entry.ledger===scope?.ledger&&entry.actorId===scope?.actorId&&entry.sessionToken===scope?.sessionToken?entry.readIdentity():null;}
// Compare admitted raw bodies only: missing demand slots are not received data.
// No version, track ID or copied content can establish this identity proof.
function sameRawBodies(left,right){
 if(!left||!right)return false;
 let present=false;
 for(const input of left)if(input){present=true;if(!right.some(other=>other?.data===input.data))return false;}
 if(!present)return false;
 for(const input of right)if(input&&!left.some(other=>other?.data===input.data))return false;
 return true;
}
function retireSourceEntry(entry,retireVisual=true){if(!entry)return;const pending=entry.pending;entry.pending=null;if(pending)retireSourceEntry(pending);entry.controller.abort();retirePreparation(entry.preparation);if(retireVisual)entry.visualEpoch?.retire();entry.visualEpoch?.release();entry.visualEpoch=null;entry.inputs=null;entry.track=null;entry.ownership?.release();entry.controlOwnership?.release();entry.controlOwnership=null;}
const releaseProjection=entry=>{if(entry)entry.inputs=null;retirePreparation(entry?.preparation);entry?.ownership.release();entry?.featureOwnership?.release();};
const drop=map=>{for(const entry of map.values())releaseProjection(entry);map.clear();};

// Explicit opt-in acquisition lane. Legacy/local materializers remain separate.
// No numeric capacity default, App activation, render merge or render retention.
export function useOwnedEvidenceTracks({active,enabled,owner,scope,acquisition,intents,intentsKey,sourceKeys,key,location,tiles,start,end}){
 const resources=acquisition?.resources,ledger=resources?.ledger;
 const policyKey=JSON.stringify([resources?.readerPolicy?.priority,...fields.map(field=>resources?.readerPolicy?.reservation?.[field]),resources?.projectionPolicy?.kind,resources?.projectionPolicy?.priority,resources?.preparationSupport===true]);
 const actorToken=useMemo(()=>Object.freeze({}),[active,ledger,scope.actorId,scope.sessionToken,scope.isCurrent,owner,resources?.cachePolicy?.maxEntries,resources?.cachePolicy?.maxBytes,resources?.projectionPolicy?.kind,resources?.projectionPolicy?.priority]);
 const viewToken=useMemo(()=>Object.freeze({}),[actorToken,key,intentsKey,acquisition?.intent,policyKey,enabled]);
 const dependencyScope=acquisition?.dependencyScope,selected=acquisition?.selectedDependency;
 const dependencyScopeValid=typeof owner==='string'&&dependencyScope?.workspaceId===owner&&typeof dependencyScope.isCurrent==='function';
 const selectedKeys=JSON.stringify(Array.isArray(selected?.sourceKeys)?selected.sourceKeys:[]);
 const selectionToken=useMemo(()=>Object.freeze({}),[viewToken,selected?.token,selected?.isCurrent,selectedKeys]);
 const selectionCommit=useRef(null);
 useInsertionEffect(()=>{selectionCommit.current=selectionToken;return()=>{if(selectionCommit.current===selectionToken)selectionCommit.current=null;};},[selectionToken]);
 const actorCommit=useRef(null),viewCommit=useRef(null),runtime=useRef(null),stopped=useRef(new Set());
 useInsertionEffect(()=>{actorCommit.current=actorToken;return()=>{if(actorCommit.current===actorToken)actorCommit.current=null;};},[actorToken]);
 useInsertionEffect(()=>{viewCommit.current=viewToken;return()=>{if(viewCommit.current===viewToken)viewCommit.current=null;};},[viewToken]);
 const [sourceEpoch,setSourceEpoch]=useState(0);
 const sourceRegion=useMemo(()=>Object.freeze({workspaceId:owner,genome:location.genome,chrom:location.chrom,size:location.size}),[actorToken,location.genome,location.chrom,location.size]),committedRegion=useRef(null);
 useInsertionEffect(()=>{committedRegion.current=sourceRegion;return()=>{if(committedRegion.current===sourceRegion)committedRegion.current=null;};},[sourceRegion]);
 const [session,setSession]=useState(null),[publication,setPublication]=useState(null),[metadata,setMetadata]=useState(null),[retry,setRetry]=useState(0),target=useRef(null),metadataBatch=useRef({frame:null,patches:[]});
 const actorCurrent=()=>{try{return active&&actorCommit.current===actorToken&&ledger?.owns({actorId:scope.actorId,sessionToken:scope.sessionToken})&&(!scope.isCurrent||scope.isCurrent()===true);}catch{return false;}};
 const viewCurrent=()=>actorCurrent()&&viewCommit.current===viewToken&&(!acquisition?.intent||acquisition.intent.isCurrent());
 const remoteKey=JSON.stringify(intents.filter(remoteEvidenceIntent).map(intent=>intent.id));
 const remote=useMemo(()=>intents.filter(remoteEvidenceIntent),[intentsKey,remoteKey]);
 const sourceKey=intent=>sourceKeys.get(intent.id);
 const sourceKeysKey=JSON.stringify(remote.map(sourceKey)),sourceOwner=acquisition?.dependencySourceOwner;
 const sourceMembership=useMemo(()=>({actorToken,keys:new Set(active&&enabled?JSON.parse(sourceKeysKey):[])}),[actorToken,sourceKeysKey,active,enabled]),committedSources=useRef(null),priorSources=useRef(null);
 useInsertionEffect(()=>{
  const previous=priorSources.current;
  const incarnations=new Map([...sourceMembership.keys].map(name=>[name,previous?.actorToken===actorToken&&previous.incarnations.get(name)||Object.freeze({})]));
  const value={actorToken,incarnations};priorSources.current=value;committedSources.current=value;
  return()=>{if(committedSources.current===value)committedSources.current=null;};
 },[sourceMembership]);
 const [routing,setRouting]=useState(null);
 const committedRouting=useRef(null);
 useInsertionEffect(()=>{committedRouting.current=routing;return()=>{if(committedRouting.current===routing)committedRouting.current=null;};},[routing]);
 useEffect(()=>{
  if(!active||!enabled||!session?.live||session.token!==actorToken||!actorCurrent()||!resources?.structureReserve||!dependencyScopeValid||typeof sourceOwner?.isCurrent!=='function')return;
  const tokens=new Map();
  for(const intent of remote){
   const name=sourceKey(intent),incarnation=committedSources.current?.incarnations.get(name);
   try{
    const previous=routing?.actorToken===actorToken&&routing.readCurrent===dependencyScope.isCurrent&&routing.workspaceId===owner?routing.tokens.get(name):null;
    const matches=()=>selectedEvidenceSourceMatches({[EVIDENCE_DEPENDENCY_SOURCE]:previous},{actorId:scope.actorId,workspaceId:owner,sourceKey:name});
    const member=()=>session.live&&session.token===actorToken&&committedSources.current?.actorToken===actorToken&&incarnation!==undefined&&committedSources.current.incarnations.get(name)===incarnation;
    if(previous&&member()&&matches()&&actorCurrent()&&matches()&&member()){
     tokens.set(name,previous);continue;
    }
    const capturedSourceOwner=typeof sourceOwner.forSource==='function'?sourceOwner.forSource(intent,name):sourceOwner;
    const token=createEvidenceDependencySource({intent,assembly:location.genome,workspaceId:owner,actorId:scope.actorId,sessionToken:scope.sessionToken,ledger,readScope:dependencyScope,sourceOwner:capturedSourceOwner,
     isCurrent:()=>session.live&&actorCurrent()&&committedSources.current?.actorToken===actorToken&&incarnation!==undefined&&committedSources.current.incarnations.get(name)===incarnation});
    if(token)tokens.set(name,token);
   }catch{}
  }
  setRouting({actorToken,sourceOwner,readCurrent:dependencyScope.isCurrent,workspaceId:dependencyScope.workspaceId,sourceKeysKey,tokens});
 },[session,actorToken,active,enabled,sourceOwner,sourceKeysKey,dependencyScope?.workspaceId,dependencyScope?.isCurrent,!!resources?.structureReserve]);
 const tileKey=(intent,tile)=>`${JSON.stringify([sourceKey(intent),location.chrom])}:${tile.start}:${tile.end}`;
 const projectionKey=intent=>JSON.stringify([key,sourceKey(intent)]);
 function update(id,patch){
  if(!viewCurrent())return;
  // Each source reports several transitions per window, and each one renders App.
  const batch=metadataBatch.current;batch.patches.push([viewToken,id,patch]);
  if(batch.frame!==null)return;
  const flush=()=>{
   batch.frame=null;const patches=batch.patches;batch.patches=[];
   setMetadata(previous=>patches.reduce((value,[token,id,patch])=>({token,values:{...(value?.token===token?value.values:{}),[id]:{...(value?.token===token?value.values[id]:{}),...patch}}}),previous));
  };
  if(typeof globalThis.requestAnimationFrame==='function')batch.frame=requestAnimationFrame(flush);else flush();
 }
 useEffect(()=>{
  if(!active||!enabled||!actorCurrent())return;
  let captured;
  try{
   if(resources?.projectionPolicy?.kind!=='logical-v1'||!['foreground','evidence'].includes(resources.projectionPolicy.priority))throw TypeError('Explicit logical projection resource policy required.');
   const cache=createOwnedEvidenceCache({ledger,actorId:scope.actorId,sessionToken:scope.sessionToken,isCurrent:actorCurrent,...resources.cachePolicy});
   captured={token:actorToken,cache,raw:new Map(),projections:new Map(),sources:null,live:true};stopped.current=new Set();setSession(captured);
  }catch{setSession({token:actorToken,error:'Current actor/session resource policy is unavailable.'});}
  return()=>{if(captured){captured.live=false;captured.cache.dispose();drop(captured.raw);drop(captured.projections);for(const entry of captured.sources?.values()??[])retireSourceEntry(entry);captured.sources?.clear();}};
 },[actorToken,enabled,active]);
 useEffect(()=>{
  if(!active||!enabled||session?.token!==actorToken||!session.live||!viewCurrent())return;
  if(!intents.length){
   // Keep the actor cache itself, but retain the original disabled-source
   // cleanup without constructing a publication store only to publish empty.
   session.cache.retainSourceKeys([]);drop(session.raw);drop(session.projections);for(const entry of session.sources?.values()??[])retireSourceEntry(entry);session.sources?.clear();return;
  }
  const store=createEvidencePublicationStore({ledger,actorId:scope.actorId,sessionToken:scope.sessionToken,isCurrent:()=>session.live&&viewCurrent(),initialSnapshot:initial});
  setPublication({token:viewToken,store});return()=>store.dispose();
 },[session,viewToken,intents.length]);
 const store=intents.length&&publication?.token===viewToken?publication.store:idle;
 const snapshot=useEvidencePublicationSnapshot(store);
 useEffect(()=>{
  if(!intents.length||!active||!enabled||session?.token!==actorToken||!session.live||publication?.token!==viewToken||!viewCurrent())return;
  let dead=false,pressureReleased=false;const fundScope={ledger,actorId:scope.actorId,sessionToken:scope.sessionToken},controllers=new Map(remote.map(intent=>[intent.id,new AbortController()]));
  const byId=new Map(remote.map(intent=>[intent.id,intent]));
  const current=id=>!dead&&viewCurrent()&&session.live&&(!id||byId.has(id)&&!stopped.current.has(sourceKey(byId.get(id))))&&!controllers.get(id)?.signal.aborted;
  let capturedDependencyScope;
  try{if(dependencyScopeValid&&dependencyScope.isCurrent()===true)capturedDependencyScope=dependencyScope;}catch{}
  const factory=createEvidenceSharedReader({...fundScope,isCurrent:()=>!dead&&viewCurrent(),resourceLedger:ledger,resourcePolicy:capturedDependencyScope||resources.preparationSupport===true?{...resources.readerPolicy,...(capturedDependencyScope?{dependencyPriority:'structure'}:{}),...(resources.preparationSupport===true?{preparationSupport:true}:{})}:resources.readerPolicy,...(capturedDependencyScope?{dependencyScope:capturedDependencyScope}:{})});
  // A selected subscriber is additional demand for the SAME canonical task.
  // The surviving ordinary subscriber owns publication and all derived costs.
  const pending=new Set(),preparing=new Set(),dependencyStateOwners=new Map(remote.map(intent=>[intent.id,createSelectedEvidenceDependencyStateOwner()]));let selectedDemand=null;
  const publishSelectedState=(id,demand,state)=>{
   if(selectedDemand!==demand||!current(id)||!demand.isCurrent())return;
   const binding=dependencyStateOwners.get(id).bind(state,{dependency:demand,sourceKey:sourceKey(byId.get(id)),workspaceId:owner,isCurrent:()=>current(id)&&demand.isCurrent()&&selectedDemand===demand});
   if(selectedDemand===demand&&current(id)&&demand.isCurrent())update(id,{dependencyState:binding});
  };
  function attachSelected(entry){
   const demand=selectedDemand;
   if(!capturedDependencyScope||!demand?.isCurrent()||!demand.keys.has(sourceKey(entry.intent))||entry.selected)return;
   let lease,unsubscribe;
   try{
    lease=factory.acquire({...entry.input,dependency:{context:'selected-evidence',token:demand.token,isCurrent:demand.isCurrent}});
    entry.selected={lease,demand,release(){unsubscribe?.();lease.release();if(entry.selected?.lease===lease)entry.selected=null;}};
    unsubscribe=lease.subscribeResource(state=>{if(selectedDemand===demand&&current(entry.intent.id)&&demand.isCurrent())publishSelectedState(entry.intent.id,demand,{...state,kind:'selected-reader'});});
    lease.ready.then(()=>publishSelectedState(entry.intent.id,demand,{status:'ready',kind:'selected-reader'}),error=>{if(selectedDemand===demand&&current(entry.intent.id)&&demand.isCurrent()&&error?.name!=='AbortError')publishSelectedState(entry.intent.id,demand,{status:resourceError(error)?'refused':'failed',kind:'selected-reader',reason:resourceError(error)?'Selected evidence demand cannot fit the explicit capacity.':'Selected evidence delivery failed; ordinary retrieval remains active.'});}).finally(()=>entry.selected?.demand===demand&&entry.selected.release());
   }catch(error){publishSelectedState(entry.intent.id,demand,{status:'failed',kind:'selected-reader',reason:'Selected evidence delivery is unavailable; ordinary retrieval remains active.'});}
  }
  const setSelected=demand=>{selectedDemand=demand;for(const stateOwner of dependencyStateOwners.values())stateOwner.clear();for(const entry of pending)entry.selected?.release();for(const intent of remote)update(intent.id,{dependencyState:undefined});if(demand)for(const entry of pending)attachSelected(entry);};
  session.cache.retainSourceKeys(remote.map(sourceKey));
  const allowedRaw=new Set(remote.flatMap(intent=>tiles.map(tile=>tileKey(intent,tile)))),allowedProjection=new Set(remote.map(projectionKey));
  for(const [name,entry] of session.raw)if(!allowedRaw.has(name)){session.raw.delete(name);entry.ownership.release();}
  for(const [name,entry] of session.projections)if(!allowedProjection.has(name)){session.projections.delete(name);releaseProjection(entry);}
  function cancelPendingSourceWork(){
   // Optional zero-reader work must yield before fresh original display/read
   // admission; keep every already-ready source and its captured consumers.
   for(const value of preparing)if(typeof value==='object'&&typeof value.release==='function')finishPreparationTicket(value);
   for(const [name,entry] of session.sources??[]){if(entry.pending){retireSourceEntry(entry.pending);entry.pending=null;}if(!entry.track){session.sources.delete(name);retireSourceEntry(entry);}}
  }
  const sourceTileKey=tiles.map(tile=>`${tile.start}:${tile.end}`).sort().join('|');
  // A changed tile demand is not a changed observed source. Keep the paid
  // ready snapshot until its candidate replaces it; pending jobs still restart.
  for(const [name,entry] of session.sources??[])if(!remote.some(intent=>sourceKey(intent)===name)||(entry.tileKey!==sourceTileKey&&!entry.track)||entry.region!==sourceRegion){session.sources.delete(name);retireSourceEntry(entry);}
  function attachVisual(intent,source){
   const entry=session.projections.get(projectionKey(intent)),state=entry?.preparation;
   if(!preparationCurrent(state)||!preparationCurrent(source?.preparation)||!source.visualEpoch?.isCurrent())return;
   const version=observedSourceVersion(null,entry.inputs);
   if(version===null?source.visualEpoch.version!==null||!entry.inputs.some(input=>input):source.visualEpoch.version!==version)return;
   for(const input of entry.inputs)if(input&&!source.inputs.some(original=>original?.data===input.data))return;
   if(state.visualEpoch?.identity===source.visualEpoch.identity)return;
   state.visualEpochLoan?.release();state.visualEpochLoan=source.visualEpoch.retain();state.visualEpoch=state.visualEpochLoan;state.region=sourceRegion;
  }
  async function prepareSource(intent){
   if(resources.preparationSupport!==true||intent.kind!=='genes'&&!isSignalTrack(intent)&&trackCompatibility(intent).renderer!=='interval'||!current(intent.id))return;
   const name=sourceKey(intent),jobKey='source:'+name,token=committedRouting.current?.tokens.get(name),incarnation=committedSources.current?.incarnations.get(name);
   if(!token)return;if(preparing.has(jobKey)){preparing.add('retry:'+jobKey);return;}
   const ready=session.sources?.get(name),prior=ready?.pending??ready;let same=!!prior&&prior.inputs?.length===tiles.length,hasInput=false;
   for(let index=0;index<tiles.length;index++){const input=session.raw.get(tileKey(intent,tiles[index]));hasInput||=!!input;if(prior?.inputs?.[index]?.data!==input?.data)same=false;}
   if(same){attachVisual(intent,ready);return prior.promise;}if(!hasInput)return;
   // Only a bounded job key/ticket waits here; no raw aliases, Map entry or
   // AbortController are allocated until this independent control grant.
   preparing.add(jobKey);let ticket,waitTicket,controlOwnership;
   try{
    const estimate=estimateEvidenceEnvelope({intentUnits:name.length,aliasCount:tiles.length+17});
    ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:resources.projectionPolicy.priority,reservation:estimate.reservation});waitTicket=ticket;preparing.add(ticket);
    await awaitEvidenceOwnership(ticket.ready,controllers.get(intent.id).signal);if(!current(intent.id)||ticket.snapshot().status==='released')throw abort();
    controlOwnership=createEvidencePayloadOwnership({...fundScope,pin:ticket.retainPhysical({token:Object.freeze({}),cost:estimate.retainedCost})});
    preparing.delete(ticket);finish(ticket);ticket=null;
    const inputs=tiles.map(tile=>session.raw.get(tileKey(intent,tile))??null);
    let old=session.sources?.get(name);
    if(old?.pending){retireSourceEntry(old.pending);old.pending=null;}
    if(old&&!old.track){session.sources.delete(name);retireSourceEntry(old);old=null;}
    if(!session.sources)session.sources=new Map();
    const entry={inputs,controlOwnership,desiredNamespace:old?.desiredNamespace??Object.freeze({}),tileKey:sourceTileKey,region:sourceRegion,controller:new AbortController(),ownership:null,preparation:null,track:null,promise:null,pending:null,visualEpoch:null};controlOwnership=null;
    if(old)old.pending=entry;else session.sources.set(name,entry);
    const member=()=>session.live&&actorCurrent()&&committedRegion.current===sourceRegion&&!stopped.current.has(name)&&committedSources.current?.incarnations.get(name)===incarnation&&selectedEvidenceSourceMatches({[EVIDENCE_DEPENDENCY_SOURCE]:token},{actorId:scope.actorId,workspaceId:owner,sourceKey:name});
    const sourceCurrent=()=>member()&&session.sources?.get(name)===entry;
    const candidateCurrent=()=>member()&&(session.sources?.get(name)===entry||session.sources?.get(name)?.pending===entry);
    entry.promise=prepareEvidenceSourceTrack({scope:fundScope,intent,tiles,inputs,intentUnits:name.length,sourceEnd:location.size,priority:resources.projectionPolicy.priority,signal:entry.controller.signal,isCurrent:candidateCurrent,immutable,controlOwnership:entry.controlOwnership}).then(value=>{
     if(!candidateCurrent()){value.ownership.release();retireSourceEntry(entry);return;}
     entry.track=value.track;entry.ownership=value.ownership;
     const previous=session.sources.get(name),version=observedSourceVersion(value.track,entry.inputs);
     entry.visualEpoch=previous?.visualEpoch?.isCurrent()&&previous.visualEpoch.version===version&&(version!==null||sameRawBodies(previous.inputs,entry.inputs))?previous.visualEpoch.retain():createEvidenceSourceVisualEpoch({scope:fundScope,controlOwnership:entry.controlOwnership,version,isCurrent:member});
     entry.controlOwnership?.release();entry.controlOwnership=null;
     entry.preparation=createPreparation({features:value.track.features,track:value.track,ownership:value.ownership,scope:fundScope,current:sourceCurrent,counts:value.counts,intentUnits:name.length,priority:resources.projectionPolicy.priority,visualEpoch:entry.visualEpoch,region:sourceRegion});
     entry.preparation.committed=true;preparationInputs.set(value.track.features,new WeakRef(entry.preparation));
     if(previous&&previous!==entry){previous.pending=null;session.sources.set(name,entry);const replaced=previous.visualEpoch?.identity!==entry.visualEpoch.identity,transition=replaced&&previous.visualEpoch?.version===null&&entry.visualEpoch.version===null;if(transition)previous.visualEpoch.supersede(entry.visualEpoch);retireSourceEntry(previous,replaced&&!transition);}else session.sources.set(name,entry);
     attachVisual(intent,entry);
     setSourceEpoch(value=>value+1);
    }).catch(error=>{const parent=session.sources?.get(name);if(parent===entry)session.sources.delete(name);else if(parent?.pending===entry)parent.pending=null;retireSourceEntry(entry);if(viewCurrent()&&error?.name!=='AbortError')update(intent.id,{retrievalMessage:'Full source preparation is unavailable; viewport observations remain separate.'});});
    return entry.promise;
   }finally{finish(ticket);controlOwnership?.release();preparing.delete(waitTicket);preparing.delete(jobKey);if(preparing.delete('retry:'+jobKey)&&current(intent.id))void prepareSource(intent).catch(error=>{if(current(intent.id)&&error?.name!=='AbortError')update(intent.id,{retrievalMessage:'Full source preparation is unavailable; viewport observations remain separate.'});});}
  }
  const setResource=(id,state)=>{
   if(!current(id))return;
   // A successful governed grant still has a confirmation microtask. Evicting
   // there would destroy warm dormant reuse even with no capacity pressure.
   if(state.status==='waiting'&&state.waitingFor!=='confirmation'&&!pressureReleased&&session.cache.diagnostics().entries>0){pressureReleased=true;session.cache.clear();}
   update(id,{resourceState:state,retrievalMessage:state.status==='waiting'?'Waiting for evidence resource capacity; enabled source intent and loaded observations retained.':state.status==='refused'?'Evidence resource request cannot fit the explicit capacity; enabled source intent and loaded observations retained.':undefined});
  };
  const finish=ticket=>{if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring'].includes(status))ticket.finish();};
  async function reserve(id,estimate,signal){
   const ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:resources.projectionPolicy.priority,reservation:estimate.reservation});setResource(id,{...ticket.snapshot(),kind:'projection'});
   try{await awaitEvidenceOwnership(ticket.ready,signal);if(!current(id))throw abort();setResource(id,{...ticket.snapshot(),kind:'projection'});return ticket;}catch(error){finish(ticket);throw error;}
  }
  function putRaw(name,data,ownership,sourceName){const next={data,ownership:ownership.retain()},old=session.raw.get(name),entry=session.sources?.get(sourceName);
   if(entry?.inputs?.some(input=>input&&evidenceSourceVersionConflict(input.data,data))){session.sources.delete(sourceName);retireSourceEntry(entry);setSourceEpoch(value=>value+1);}
   // Transport intake is not visual publication. The ready original source
   // retains its independently paid raw bodies until prepareSource commits an
   // independently admitted successor. attachVisual refuses any different raw
   // body, and successor commit revokes changed/unknown source authority.
   session.raw.set(name,next);old?.ownership.release();}
  async function project(intent,cacheEntry=null){
   const id=intent.id,signal=controllers.get(id).signal;let permit,projectionTicket,envelopeTicket,derived,envelope,published,trackOwner,featureOwner,preparationState;
   try{
    cancelPendingSourceWork();
    permit=await store.acquirePublication({signal});if(!current(id))throw abort();
    const name=projectionKey(intent),previous=session.projections.get(name),inputs=tiles.map(tile=>session.raw.get(tileKey(intent,tile))??null),preparationAlias=resources.preparationSupport===true?1:0,estimateFor=(aliasCount,preparationCount=preparationAlias)=>estimateEvidenceProjection({scope:fundScope,inputs,intentUnits:intentsKey.length,aliasCount:aliasCount+preparationCount,binCount:Math.min(128,Math.max(1,end-start))}),estimate=estimateFor(previous?2:1);
    projectionTicket=await reserve(id,estimate,signal);if(!current(id))throw abort();
    if(cacheEntry)session.cache.setOwned(cacheEntry.name,cacheEntry.data,cacheEntry.ownership,sourceKey(intent));
    let track=immutable(mergeEvidenceTiles(intent,tiles,inputs.map(input=>input?.data),{start,end,sourceEnd:location.size}));
    let sameFeatures=false;
    try{sameFeatures=!!previous&&isEvidencePayloadOwnership(previous.ownership,fundScope)&&sameEvidenceJSON(previous.track.features,track.features,{preserveSignedZero:true});}catch{}
    if(sameFeatures&&current(id)&&session.projections.get(name)===previous&&isEvidencePayloadOwnership(previous.ownership,fundScope)){
     featureOwner=(previous.featureOwnership??previous.ownership).retain();
     track=immutable({...track,features:previous.track.features});
    }
    const sourceName=sourceKey(intent),preparationToken=preparationAlias?committedRouting.current?.tokens.get(sourceName):null;
    const preparationSourceCurrent=()=>!!preparationToken&&selectedEvidenceSourceMatches({[EVIDENCE_DEPENDENCY_SOURCE]:preparationToken},{actorId:scope.actorId,workspaceId:owner,sourceKey:sourceName});
    const canPrepare=preparationAlias&&preparationSourceCurrent();
    derived=createEvidencePayloadOwnership({...fundScope,pin:projectionTicket.retain({token:track,cost:estimateFor(featureOwner?2:1,canPrepare?1:0).retainedCost})});
    trackOwner=createEvidenceCompositeOwnership([...inputs.filter(Boolean).map(input=>input.ownership),derived,...(featureOwner?[featureOwner]:[])],fundScope);
    const envelopeEstimate=estimateEvidenceEnvelope({intentUnits:intentsKey.length,aliasCount:remote.length});envelopeTicket=await reserve(id,envelopeEstimate,signal);if(!current(id))throw abort();
    // Reuse the already admitted positional-input array (no second container).
    // Its bounded page aliases use the existing retained pageSlots allocation:
    // estimateEvidenceProjection reserves 1024 bytes/16 rows for each input.
    const old=session.projections.get(name),entry={track,inputs,ownership:trackOwner,...(featureOwner?{featureOwnership:featureOwner}:{})};
    if(canPrepare)entry.preparation=preparationState=createPreparation({features:track.features,track,ownership:trackOwner,scope:fundScope,current:()=>current(id)&&session.projections.get(name)===entry&&preparationSourceCurrent(),counts:estimate.counts,intentUnits:sourceName.length,priority:resources.projectionPolicy.priority});
    session.projections.set(name,entry);trackOwner=null;featureOwner=null;releaseProjection(old);
    const entries=remote.map(item=>session.projections.get(projectionKey(item))),tracks=entries.map((entry,index)=>entry?.track??immutable({...remote[index],features:empty,status:'waiting'}));
    const value=immutable({key,intentsKey,tracks});envelope=createEvidencePayloadOwnership({...fundScope,pin:envelopeTicket.retain({token:value,cost:envelopeEstimate.retainedCost})});
    published=createEvidenceCompositeOwnership([...entries.filter(Boolean).map(entry=>entry.ownership),envelope],fundScope);
    const receipt=permit.publish({snapshot:value,ownership:published});published=null;finish(projectionTicket);projectionTicket=null;finish(envelopeTicket);envelopeTicket=null;
    await awaitEvidenceOwnership(receipt.committed,signal);if(current(id)){
     void prepareSource(intent).catch(error=>{if(current(id)&&error?.name!=='AbortError')update(id,{retrievalMessage:'Full source preparation is unavailable; viewport observations remain separate.'});});
     if(entry.preparation&&session.projections.get(name)===entry&&entry.preparation.current()){entry.preparation.committed=true;preparationInputs.set(track.features,new WeakRef(entry.preparation));attachVisual(intent,session.sources?.get(sourceKey(intent)));}
     update(id,{status:undefined,error:undefined,resourceState:undefined,retrievalMessage:undefined});
    }
   }finally{if(preparationState&&!preparationState.committed)retirePreparation(preparationState);published?.release();trackOwner?.release();featureOwner?.release();derived?.release();envelope?.release();finish(projectionTicket);finish(envelopeTicket);permit?.release();}
  }
  for(const intent of remote){
   const stoppedHere=stopped.current.has(sourceKey(intent));update(intent.id,{status:stoppedHere?'cancelled':undefined,resourceState:undefined});
   for(const tile of tiles){const name=tileKey(intent,tile);if(session.raw.has(name))continue;const cached=session.cache.peek(name)?name:intent.kind==='genes'?session.cache.coveringKey({sourceKey:sourceKey(intent),assembly:location.genome,chrom:location.chrom,start:tile.start,end:tile.end,kind:intent.kind,sourceVersion:intent.sourceVersion}):null;if(cached){const data=session.cache.get(cached),ownership=session.cache.forkOwnership(cached);if(data&&ownership)session.raw.set(name,{data,ownership});else ownership?.release();}}
   if(!stoppedHere&&!session.projections.has(projectionKey(intent))&&tiles.some(tile=>session.raw.has(tileKey(intent,tile))))void project(intent).catch(error=>{if(current(intent.id)&&error.name!=='AbortError')update(intent.id,{resourceState:resourceError(error)?{status:'refused',kind:'projection'}:undefined,error:resourceError(error)?undefined:error.message,retrievalMessage:resourceError(error)?'Evidence projection cannot fit the explicit capacity; loaded observations and enabled intent retained.':undefined,status:resourceError(error)?'waiting':'failed'});});
  }
  const timer=setTimeout(()=>{
   for(const intent of remote)void(async()=>{
    const id=intent.id,signal=controllers.get(id).signal,force=retry>0&&(!target.current||target.current===id);
    if(!current(id))return;
    if(intent.assembly&&intent.assembly!==location.genome){update(id,{status:'unavailable',error:'Source assembly differs; no coordinate conversion was assumed.'});return;}
    // Default per-base signal is fetched only at close zoom; wide tiles would be tens of MB.
    if(intent.maxTileSpan&&tiles.some(tile=>tile.end-tile.start>intent.maxTileSpan)){update(id,{status:'unavailable',error:'Zoom in to base-pair detail to load default conservation; add the track from the catalog to load it at every zoom.'});return;}
    for(const tile of tiles){
     if(!current(id))break;const name=tileKey(intent,tile),old=session.raw.get(name);
     if(old&&!force&&!['partial','failed'].includes(old.data.status))continue;
     try{
      await retryEvidenceTransport(async()=>{
       const input={intent,assembly:location.genome,chrom:location.chrom,tile,signal,isCurrent:()=>current(id)};
       cancelPendingSourceWork();
       const lease=factory.acquire({...input,onRoot:async(data,ownership)=>{if(!current(id))return;putRaw(name,data,ownership,sourceKey(intent));await project(intent);}});
       const entry={intent,input,selected:null};pending.add(entry);attachSelected(entry);
       const unsubscribe=lease.subscribeResource(state=>{if(current(id))setResource(id,{...state,kind:'reader'});});let pin;
       try{const data=await lease.ready;pin=lease.takeResultOwnership();if(!current(id)||!pin)throw abort();putRaw(name,data,pin,sourceKey(intent));await project(intent,{name,data,ownership:pin});return data;}
       finally{pending.delete(entry);entry.selected?.release();pin?.release();unsubscribe();lease.release();}
      },{signal,onRetry:({attempt,maxAttempts,delay})=>{if(current(id))update(id,{status:'retrying',retrievalMessage:`Retrying evidence transport (${attempt}/${maxAttempts}) in ${delay} ms; loaded observations retained.`});}});
     }catch(error){if(!current(id))break;update(id,{status:resourceError(error)?'waiting':session.projections.has(projectionKey(intent))?'partial':'failed',resourceState:resourceError(error)?{status:'refused',kind:'capacity'}:undefined,error:resourceError(error)?undefined:error.message,retrievalMessage:resourceError(error)?'Evidence acquisition or projection cannot fit the explicit capacity; loaded observations and enabled intent retained.':undefined});}
    }
   })();
  },100);
  const control={token:viewToken,setSelected,prepare(){
   if(resources.preparationSupport!==true||!current())return;
   for(const intent of remote){
    const name=projectionKey(intent),entry=session.projections.get(name),token=committedRouting.current?.tokens.get(sourceKey(intent));
    if(!entry||preparationCurrent(entry.preparation)||preparing.has(name)||!token||!selectedEvidenceSourceMatches({[EVIDENCE_DEPENDENCY_SOURCE]:token},{actorId:scope.actorId,workspaceId:owner,sourceKey:sourceKey(intent)}))continue;
    preparing.add(name);
    void project(intent).catch(error=>{if(current(intent.id)&&error.name!=='AbortError')update(intent.id,{resourceState:{status:resourceError(error)?'refused':'failed',kind:'preparation'},retrievalMessage:'Evidence preparation support is unavailable; loaded scientific observations are retained.'});}).finally(()=>preparing.delete(name));
   }
  },cancel(id){for(const intent of remote)if(!id||intent.id===id){stopped.current.add(sourceKey(intent));retirePreparation(session.projections.get(projectionKey(intent))?.preparation);const source=session.sources?.get(sourceKey(intent));if(source){session.sources.delete(sourceKey(intent));retireSourceEntry(source);}controllers.get(intent.id).abort();update(intent.id,{status:'cancelled',resourceState:undefined,dependencyState:undefined,retrievalMessage:'Retrieval stopped; loaded observations and enabled intent retained.'});}}};runtime.current=control;
  return()=>{dead=true;for(const stateOwner of dependencyStateOwners.values())stateOwner.retire();clearTimeout(timer);for(const controller of controllers.values())controller.abort();for(const [name,entry] of session.sources??[]){if(entry.pending){retireSourceEntry(entry.pending);entry.pending=null;}if(!entry.track){session.sources.delete(name);retireSourceEntry(entry);}}factory.dispose();if(runtime.current===control)runtime.current=null;};
 },[session,publication,viewToken,retry,dependencyScope?.workspaceId,dependencyScope?.isCurrent,intents.length]);
 useEffect(()=>{if(resources?.preparationSupport===true&&viewCurrent()&&runtime.current?.token===viewToken)runtime.current.prepare();},[routing,session,publication,viewToken,resources?.preparationSupport]);
 useEffect(()=>{
  const control=runtime.current;if(control?.token!==viewToken)return;
  const isCurrent=()=>{try{return selectionCommit.current===selectionToken&&viewCurrent()&&dependencyScopeValid&&dependencyScope.isCurrent()===true&&selected?.token&&typeof selected.token==='object'&&typeof selected.isCurrent==='function'&&selected.isCurrent()===true;}catch{return false;}};
  control.setSelected(isCurrent()?{token:selected.token,isCurrent,keys:new Set(JSON.parse(selectedKeys))}:null);
  return()=>control.setSelected(null);
 },[session,publication,viewToken,retry,selectionToken,dependencyScope?.workspaceId,dependencyScope?.isCurrent]);
 const tracks=useMemo(()=>remote.map(intent=>{
  const data=publication?.token===viewToken?snapshot.tracks.find(track=>track.id===intent.id):null,patch=metadata?.token===viewToken?metadata.values[intent.id]:null;
  const name=sourceKey(intent),sameRouting=routing?.actorToken===actorToken&&routing.readCurrent===dependencyScope?.isCurrent&&routing.workspaceId===dependencyScope?.workspaceId;
  const candidate=sameRouting?routing.tokens.get(name):null;
  const exactRouting=sameRouting&&routing.sourceOwner===sourceOwner&&routing.sourceKeysKey===sourceKeysKey;
  const exactCurrent=candidate&&(!data||!exactRouting)&&selectedEvidenceSourceMatches({[EVIDENCE_DEPENDENCY_SOURCE]:candidate},{actorId:scope.actorId,workspaceId:owner,sourceKey:name});
  const token=exactRouting?candidate:exactCurrent?candidate:null;
  // An unrelated source-set handover must not erase still-owned A records.
  // This only reads an existing funded same-viewport projection; no render
  // retain, new allocation, source-ID lookup or scientific promotion occurs.
  let previous=null;
  try{if(!data&&session?.token===actorToken&&session.live&&active&&enabled&&resources?.structureReserve&&exactCurrent&&actorCurrent()&&(!acquisition?.intent||acquisition.intent.isCurrent()))previous=session.projections.get(projectionKey(intent));}catch{}
  const retained=previous&&isEvidencePayloadOwnership(previous.ownership,{ledger,actorId:scope.actorId,sessionToken:scope.sessionToken})&&selectedEvidenceSourceMatches({[EVIDENCE_DEPENDENCY_SOURCE]:candidate},{actorId:scope.actorId,workspaceId:owner,sourceKey:name})?previous.track:null;
  const base=data??retained??{...intent,features:empty,status:'waiting'};
  if(session?.token===actorToken&&session.error)return {...base,status:'waiting',resourceState:{status:'refused',kind:'authority'},retrievalMessage:session.error};
  const output=patch||token?Object.freeze({...base,...(patch?Object.fromEntries(Object.entries(patch).filter(([,value])=>value!==undefined)):{}),...(token?{[EVIDENCE_DEPENDENCY_SOURCE]:token}:{})}):base;
  const preparation=preparationInputs.get(base.features)?.deref();if(preparationCurrent(preparation)&&preparation.track===base)publishedPreparationTracks.set(output,new WeakRef(preparation));
  const source=session?.sources?.get(name);if(token&&preparationCurrent(source?.preparation)&&source.visualEpoch?.isCurrent()){
   // Desired source routing follows the original live source namespace across
   // admitted successors, even before React publishes the next display wrapper.
   // This grants no payload access: exact-array preparation stays independent.
   const namespace=source.desiredNamespace,incarnation=committedSources.current?.incarnations.get(name);
   publishedVisualTracks.set(output,{ledger,actorId:scope.actorId,sessionToken:scope.sessionToken,region:sourceRegion,readIdentity:()=>{
    if(!session.live||session.token!==actorToken||!actorCurrent()||committedRegion.current!==sourceRegion||committedSources.current?.incarnations.get(name)!==incarnation||!selectedEvidenceSourceMatches({[EVIDENCE_DEPENDENCY_SOURCE]:token},{actorId:scope.actorId,workspaceId:owner,sourceKey:name}))return null;
    const desired=session.sources?.get(name);return desired?.desiredNamespace===namespace&&desired.region===sourceRegion&&preparationCurrent(desired.preparation)?desired.visualEpoch?.readIdentity()??null:null;
   }});
  }
  return output;
 }),[remote,publication?.token,snapshot,viewToken,metadata,session,sourceEpoch,actorToken,routing,sourceOwner,dependencyScope?.workspaceId,dependencyScope?.isCurrent,sourceKeysKey,active,enabled,resources?.structureReserve,acquisition?.intent]);
 const sourceTracks=useMemo(()=>!active||!enabled||session?.token!==actorToken||!session.live?empty:remote.map(intent=>session.sources?.get(sourceKey(intent))).filter(entry=>entry?.region===sourceRegion&&entry?.track&&preparationCurrent(entry.preparation)).map(entry=>entry.track),[session,actorToken,sourceMembership,sourceRegion,sourceEpoch,active,enabled]);
 return {tracks,sourceTracks,cache:session?.token===actorToken&&session.live?session.cache:null,cancel:id=>{if(viewCurrent()&&runtime.current?.token===viewToken)runtime.current.cancel(id);},retry:id=>{if(!viewCurrent())return;for(const intent of remote)if(!id||intent.id===id)stopped.current.delete(sourceKey(intent));target.current=id||null;setRetry(value=>value+1);}};
}
