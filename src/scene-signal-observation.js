import {readOriginalLocalEvidenceTrackOrigin,readOriginalLocalEvidenceDesiredSource} from './useEvidenceTracks.js';
import {readOriginalOverviewTrackOrigin,readOriginalOverviewCoverageOrigin} from '../shared/automatic-presentation.js';
import {readOwnedChromosomeOverview} from './owned-chromosome-overview.js';
import {readOwnedEvidencePreparationInput,readOwnedEvidenceVisualSourceIdentity} from './use-owned-evidence-tracks.js';
import {readOwnedWorkspaceTranscriptSource,readOwnedTranscriptWorkspaceTrack,readOwnedWorkspaceTrack} from './owned-workspace-publication.js';
import {readSceneSignalProjectionOrigin} from './staged-scene-evidence.js';
import {createRecordedRunPurpose} from '../shared/recorded-run-purpose.js';
import {presentationBudgets} from '../shared/adaptive-presentation.js';
const records=new WeakMap(),own=Object.getOwnPropertyDescriptor;
const abort=()=>new DOMException('Observed signal source retired.','AbortError');
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(status==='admitted'||status==='retiring')ticket.finish();}
function wait(value,signal){const pending=Promise.resolve(value);if(signal.aborted){pending.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>reject(abort());signal.addEventListener('abort',stop,{once:true});pending.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
function mappingMatches(mapping,workspace){const state=workspace?.state;return !!state&&mapping?.workspaceId===workspace.id&&mapping.historyIndex===null&&mapping.draftPending===false&&mapping.browsingReference===false&&mapping.reference===state.reference&&mapping.genome===state.genome&&mapping.chrom===state.chrom&&mapping.start===state.start&&mapping.sequence===state.sequence&&mapping.sequenceRevisionId===state.sequenceRevision?.id;}
/** A bounded signal/interval visual observation, never a current action certificate.
 * No DTO registrar: both native input and original ready producer are private. */
export async function prepareSceneSignalObservation(track,projection,{workspace,scope,evidenceScope,readWorkspace,readMapping,isCurrent,limit,signal,sourceSignal,presentation=false}={}){
 let origin=readSceneSignalProjectionOrigin(projection);
 if(!origin||origin.track!==track||origin.scaleTrack!==track||origin.limit!==limit||typeof readWorkspace!=='function'||typeof readMapping!=='function'||typeof isCurrent!=='function'||!Number.isSafeInteger(limit)||limit<1||limit>presentationBudgets.full.evidenceBins)return null;
 let mapping=readMapping(),sourceTrack=readOriginalOverviewTrackOrigin(track)??track;
 const localOrigin=readOriginalLocalEvidenceTrackOrigin(sourceTrack,{workspace,mapping});if(localOrigin)sourceTrack=localOrigin.track;
 let coverageSource=readOriginalOverviewCoverageOrigin(sourceTrack);const coverage=!!coverageSource;let source=readOwnedWorkspaceTranscriptSource(workspace,scope);
 const index=workspace?.state?.tracks?.indexOf(sourceTrack)??-1,native=!!source?.identity&&index>=0&&mappingMatches(mapping,workspace);
 if(!native){source=coverageSource?readOwnedChromosomeOverview(coverageSource,evidenceScope):readOwnedEvidencePreparationInput(sourceTrack.features,evidenceScope);if(!source||(coverageSource?!source.isCurrent():!source.visualIdentity))return null;scope=evidenceScope;}
 const sourceIdentity=native?source.identity:source.visualIdentity;
 const mapped=next=>native||!mapping?.browsingReference?mappingMatches(mapping,next):!!next&&mapping.workspaceId===next.id&&mapping.historyIndex===null&&mapping.draftPending===false;
 if(!mapped(workspace))return null;
 if(coverageSource&&(coverageSource.genome!==mapping.genome||coverageSource.chrom!==mapping.chrom))return null;
 const isSignal=origin.signal!==false,maximum=origin.maximum,min=origin.min,max=origin.max,weakOutput=new WeakRef(projection);origin=null;projection=null;track=null;if(coverage)sourceTrack=null;coverageSource=null;
 if(!Number.isFinite(maximum)||maximum<0)return null;
 const controller=new AbortController();let parent,ticket,pin,releaseLocal,rows=null,transferred=false,closed=false,lastHead=new WeakRef(workspace);
 const stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});sourceSignal?.addEventListener('abort',stop,{once:true});if(signal?.aborted||sourceSignal?.aborted)stop();
 const current=()=>{if(closed||controller.signal.aborted)return false;let ready=false;try{const next=readWorkspace();ready=isCurrent()===true&&readMapping()===mapping&&mapped(next)&&(!localOrigin||localOrigin.isCurrent(next))&&(!native||next.state.tracks[index]===sourceTrack)&&(!parent||parent.isCurrent());if(ready&&native&&lastHead.deref()!==next){ready=readOwnedWorkspaceTranscriptSource(next,scope)?.identity===sourceIdentity;lastHead=new WeakRef(next);}if(ready&&!native&&!parent)ready=coverage?source.isCurrent():source.visualIdentity===sourceIdentity;}catch{}if(!ready)controller.abort();return ready&&!controller.signal.aborted;};
 try{
  if(!current())throw abort();
  // The genuine original-purpose pins the physical body before wrapper waiting.
  parent=await (native||coverage?source.acquire({signal:controller.signal}):source.acquireVisual({signal:controller.signal,track:sourceTrack,presentation}));parent.retirementSignal.addEventListener('abort',stop,{once:true});
  if(native?!readOwnedTranscriptWorkspaceTrack(sourceTrack,workspace,scope,parent):coverage?parent.genome!==mapping.genome||parent.chrom!==mapping.chrom:parent.identity!==sourceIdentity||parent.region?.workspaceId!==mapping.workspaceId||parent.region.genome!==mapping.genome||parent.region.chrom!==mapping.chrom)return null;
  if(!current())return null;
  if(localOrigin)releaseLocal=localOrigin.subscribe(()=>{if(!controller.signal.aborted&&!localOrigin.isCurrent(readWorkspace()))controller.abort();});
  workspace=null;
  const retainedBytes=16384+2048*limit,rowSlots=512+128*limit;
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:retainedBytes+512*limit,retainedBytes,rowSlots:rowSlots+16*limit,keySlots:256+64*limit}});
  await wait(ticket.ready,controller.signal);if(!current())throw abort();
  let output=weakOutput.deref();if(!output||!Object.isFrozen(output)||!Object.isFrozen(output.features)||output.features.length>limit)return null;
  rows=[];for(const row of output.features){if(!Object.isFrozen(row))return null;const start=own(row,'start'),end=own(row,'end'),value=own(row,'value');if(!start||!end||!Object.hasOwn(start,'value')||!Object.hasOwn(end,'value')||!Number.isFinite(start.value)||!Number.isFinite(end.value)||isSignal&&(!value||!Object.hasOwn(value,'value')||value.value!==null&&!Number.isFinite(value.value)))return null;rows.push(Object.freeze({start:start.value,end:end.value,value:isSignal?value.value:null}));}
  output=null;Object.freeze(rows);if(!current())throw abort();
  pin=ticket.retainPhysical({token:Object.freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots,keySlots:0}});finish(ticket);ticket=null;
  const record={sourceIdentity:native?sourceTrack:sourceIdentity,signal:isSignal,rows,maximum,min,max,limit,root:null,sceneHold:null,sceneRoot:null,dom:null,scope,controller};
  record.purpose=createRecordedRunPurpose({ownerSignal:controller.signal,isOwnerCurrent:current,isCandidateCurrent:current});
  record.readSuccessorIdentity=()=>parent?.successorIdentity??null;
  record.gate=Object.freeze({isCurrent:()=>record.purpose.isCurrent(),subscribe(listener){record.purpose.signal.addEventListener('abort',listener);return()=>record.purpose.signal.removeEventListener('abort',listener);},captureDOM(){if(record.dom||!record.purpose.isCurrent())return null;let hold=record.purpose.retain();if(!hold)return null;const token=Object.freeze({});record.dom=token;let gate=record.gate,released=false;return Object.freeze({isCurrent:()=>!released&&gate?.isCurrent()===true,subscribe:listener=>!released&&gate?gate.subscribe(listener):()=>{},release(){if(released)return;released=true;const captured=hold;hold=null;gate=null;if(record.dom===token)record.dom=null;captured.release();}});}});
  record.root=record.purpose.commit(()=>{closed=true;record.rows=null;record.sourceIdentity=null;rows=null;record.sceneRoot=null;record.scope=null;signal?.removeEventListener('abort',stop);sourceSignal?.removeEventListener('abort',stop);parent.retirementSignal.removeEventListener('abort',stop);releaseLocal?.();releaseLocal=null;const heldParent=parent,heldPin=pin;parent=null;pin=null;track=null;sourceTrack=null;mapping=null;source=null;readWorkspace=null;readMapping=null;isCurrent=null;scope=null;heldPin.release();heldParent.release();});
  if(!record.root)return null;
  // View/candidate cancellation ends construction only. Accepted observations
  // retain their independent source lifetime until actual scene/DOM ACK.
  signal?.removeEventListener('abort',stop);const token=Object.freeze({});records.set(token,record);transferred=true;return token;
 }finally{finish(ticket);if(!transferred){closed=true;rows=null;releaseLocal?.();releaseLocal=null;signal?.removeEventListener('abort',stop);sourceSignal?.removeEventListener('abort',stop);parent?.retirementSignal.removeEventListener('abort',stop);pin?.release();parent?.release();track=null;sourceTrack=null;mapping=null;source=null;workspace=null;}}
}
export function sceneSignalObservationCurrent(token){return records.get(token)?.purpose.isCurrent()===true;}
export function sceneSignalObservationBounds(token){const r=records.get(token);return r?{min:r.min,max:r.max,limit:r.limit,rowCount:r.rows?.length??0}:null;}
export function readSceneSignalObservation(token,root,min,max){const r=records.get(token);if(!r||typeof root!=='function'||!r.purpose.isCurrent())return null;const prior=r.sceneRoot?.deref();if(prior&&prior!==root)return null;if(!r.sceneHold){r.sceneHold=r.purpose.retain();if(!r.sceneHold)return null;r.sceneRoot=new WeakRef(root);}const features=r.rows.filter(row=>row.end>min&&row.start<max);return Object.freeze({features:Object.freeze(features),signal:r.signal,maximum:r.maximum,visualGate:r.gate,observation:'observed-updating'});}
export function releaseSceneSignalObservation(token){const r=records.get(token),root=r?.root;if(r)r.root=null;root?.release();}
export function retireSceneSignalObservation(token){records.get(token)?.controller.abort();}
export function acknowledgeSceneSignalObservation(token,root){const r=records.get(token);if(!r?.sceneHold)return;const owner=r.sceneRoot?.deref();if(owner&&owner!==root)return;const hold=r.sceneHold;r.sceneHold=null;r.sceneRoot=null;hold.release();}
export function sceneSignalObservationReleased(token){return records.get(token)?.purpose.phase==='released';}

export function sceneSignalObservationGate(token){const r=records.get(token);return r?.purpose.isCurrent()?r.gate:null;}

// Read-only source identity. It cannot mint a snapshot or upgrade actions.
export function readSceneSignalObservationSourceIdentity(track,{workspace,scope,evidenceScope,mapping,isCurrent}={}){
 try{track=readOriginalOverviewTrackOrigin(track)??track;const local=readOriginalLocalEvidenceTrackOrigin(track,{workspace,mapping})??readOriginalLocalEvidenceDesiredSource(track,{workspace,mapping});if(local)track=local.track;if(isCurrent?.()!==true||mapping?.historyIndex!==null||mapping?.draftPending!==false)return null;const overview=readOriginalOverviewCoverageOrigin(track);if(overview)return mapping.workspaceId===workspace?.id&&overview.genome===mapping.genome&&overview.chrom===mapping.chrom&&(mapping.browsingReference||mappingMatches(mapping,workspace))?readOwnedChromosomeOverview(overview,evidenceScope)?.visualIdentity??null:null;if(mappingMatches(mapping,workspace)&&readOwnedWorkspaceTrack(track,workspace,scope))return track;return readOwnedEvidenceVisualSourceIdentity(track,evidenceScope,mapping);}catch{return null;}
}

export function sceneSignalObservationSourceIdentity(token){const r=records.get(token);return r?.purpose.isCurrent()?r.sourceIdentity:null;}

// Only the original retained presentation parent can authorize a successor.
export function sceneSignalObservationSuccessorIdentity(token){const r=records.get(token);return r?.purpose.isCurrent()?r.readSuccessorIdentity():null;}
export function retainSceneSignalObservation(token){return records.get(token)?.purpose.retain()??null;}
