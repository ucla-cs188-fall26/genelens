import {canonicalInput} from './analysis-run.js';
import {createEditDescriptor,editComparison} from './edit-operation-descriptor.js';
import {sequenceRevision} from './coordinate-model.js';
import {undoSource} from './retained-undo.js';
import {projectEditSceneAnchors} from './edit-scene-anchor-projection.js';

const DNA=/^[ACGTRYSWKMBDHVN]*$/;
const withoutStatus=descriptor=>({...descriptor,persistence:{state:'local-change'}});
const unavailable=reason=>({status:'unavailable',reason,marks:[]});

/** Presentation only. The caller supplies the current committed accepted pair;
 * equal serialized IDs cannot establish an auth/lifetime or mutation right. */
export function projectIntendedEdit({descriptor,draft,context}={}){
 if(!descriptor||!draft)return {status:'none',marks:[]};
 try{
  if(!context||context.verified!==true||context.historyIndex!==null||typeof context.actorId!=='string'||!context.actorId||typeof context.workspaceId!=='string'||!context.workspaceId||descriptor.actorId!==context.actorId||descriptor.workspaceId!==context.workspaceId||draft.owner!==context.workspaceId)return unavailable('Current verified live edit ownership is unavailable.');
  if(descriptor.schema!=='biolens-edit-descriptor/1'||draft.operationId!==descriptor.operationId||!draft.editDescriptor||canonicalInput(withoutStatus(draft.editDescriptor))!==canonicalInput(withoutStatus(descriptor)))return unavailable('The current draft and exact edit descriptor do not match.');
  if(canonicalInput(descriptor.source)!==canonicalInput(context.source)||!['genome','chrom','start'].every(key=>draft[key]===context.source?.[key]))return unavailable('The intended edit belongs to another working source.');
  if(typeof draft.sequence!=='string'||draft.sequence.length>100000||!DNA.test(draft.sequence)||draft.sequence.length!==descriptor.afterLength)return unavailable('The exact intended sequence length or content is unavailable.');

  const mapped=descriptor.mapping?.status==='mapped',revision=draft.sequenceRevision;
  if(mapped&&(!revision||revision.id!==descriptor.mapping.afterRevision||revision.parentId!==descriptor.baseline.sequenceRevision||descriptor.mapping.beforeRevision!==descriptor.baseline.sequenceRevision))return unavailable('The current intended mapping revision does not match its captured edit.');
  const edit=mapped?revision.edit:{start:descriptor.target?.start,end:descriptor.target?.end,sequence:descriptor.inserted,removed:descriptor.removed,transactionId:descriptor.transactionId};
  if(!edit||!Number.isSafeInteger(edit.start)||!Number.isSafeInteger(edit.end)||edit.start<0||edit.end<edit.start||typeof edit.sequence!=='string'||!DNA.test(edit.sequence)||typeof edit.removed!=='string'||!DNA.test(edit.removed)||edit.removed.length!==edit.end-edit.start||edit.start+edit.sequence.length>draft.sequence.length||draft.sequence.slice(edit.start,edit.start+edit.sequence.length)!==edit.sequence)return unavailable('The current draft does not contain the exact captured splice.');

  // This is the inverse of the recorded exact edit, never a string-diff guess.
  const beforeSequence=draft.sequence.slice(0,edit.start)+edit.removed+draft.sequence.slice(edit.start+edit.sequence.length);
  const expected=createEditDescriptor({operationId:draft.operationId,transactionId:edit.transactionId??null,actorId:context.actorId,workspaceId:context.workspaceId,source:context.source,baseline:descriptor.baseline,beforeSequence,splice:{start:edit.start,end:edit.end,sequence:edit.sequence},strand:descriptor.display?.strand,draftGeneration:descriptor.draftGeneration,mapping:descriptor.mapping});
  if(canonicalInput(expected)!==canonicalInput(withoutStatus(descriptor)))return unavailable('The captured edit body or context does not match its intended mapping.');
  const counts={removed:edit.removed.length,inserted:edit.sequence.length,delta:edit.sequence.length-edit.removed.length};
  if(!mapped)return {status:'nonspatial',reason:descriptor.mapping.reason,operationId:descriptor.operationId,counts,persistence:descriptor.persistence.state,marks:[]};

  const start=context.source.start+edit.start,beforeInterval={start,end:context.source.start+edit.end},afterInterval={start,end:start+counts.inserted};
  const kind=!counts.removed?'insertion':!counts.inserted?'deletion':counts.removed===counts.inserted?'substitution':'replacement';
  const marks=kind==='substitution'?[{kind,interval:afterInterval,count:counts.inserted}]:[
   ...(counts.removed?[{kind:'deletion',boundary:start,beforeInterval,count:counts.removed}]:[]),
   ...(counts.inserted?[{kind:'insertion',boundary:start,interval:afterInterval,count:counts.inserted}]:[]),
  ];
  return {status:'ready',operationId:descriptor.operationId,coordinateDomain:'working',kind,displayStrand:descriptor.display.strand,persistence:descriptor.persistence.state,counts,beforeInterval,afterInterval,marks};
 }catch{return unavailable('Exact intended edit presentation evidence is unavailable.');}
}

/** A working offset is not automatically a position in the acknowledged scene.
 * Prefer direct exact alignment; otherwise use captured BEFORE base identities.
 * Wholly local targets still require the separate intended-context inset. */
export function projectIntendedEditOnAcknowledgedScene(input,state){
 const projection=projectIntendedEdit(input);
 return sceneFromProof(input,state,projection);
}

// Private and synchronous: only the complete proof in this invocation may
// supply this result. No prepared token or cross-render cache is exposed.
function sceneFromProof(input,state,projection){
 if(projection.status!=='ready')return projection;
 const nonspatial=()=>({status:'nonspatial',reason:'Intended working coordinates have no verified mapping to the acknowledged scene.',operationId:projection.operationId,counts:projection.counts,persistence:projection.persistence,marks:[]});
 try{
  const {descriptor,draft,context}=input,edit=draft.sequenceRevision.edit;
  const before=draft.sequence.slice(0,edit.start)+edit.removed+draft.sequence.slice(edit.start+edit.sequence.length);
  if(!state||canonicalInput(context.source)!==canonicalInput(undoSource(state)))return nonspatial();
  if(descriptor.baseline.sequenceRevision===sequenceRevision(state).id&&before===state.sequence)return projection;
  return projectEditSceneAnchors(descriptor,state,projection)||nonspatial();
 }catch{return nonspatial();}
}

/** Bounded intended context, deliberately NOT geometry on acknowledged DNA.
 * The caller still owns current accepted-pair admission and retirement. */
export function projectIntendedWorkingContext(input){
 if(!input||typeof input!=='object')return null;
 const projection=projectIntendedEdit(input);
 return contextFromProof(input,projection);
}

function contextFromProof(input,projection){
 if(!['ready','nonspatial'].includes(projection.status))return null;
 const descriptor=input.descriptor,comparison=editComparison(descriptor);
 const excerpt=sequence=>({text:sequence.length<=32?sequence:sequence.slice(0,16)+'…'+sequence.slice(-16),omitted:Math.max(0,sequence.length-32),total:sequence.length});
 const row=side=>({left:side.left,changed:excerpt(side.changed),right:side.right,interval:side.workingInterval});
 return {coordinateDomain:'intended-working',operationId:descriptor.operationId,
  strand:descriptor.display.strand,persistence:descriptor.persistence.state,
  beforeRevision:descriptor.baseline.sequenceRevision,afterRevision:descriptor.mapping.afterRevision??null,
  counts:projection.counts,before:row(comparison.before),after:row(comparison.after)};
}

/** One complete exact-pair proof supplies the two presentation branches.
 * Authority, mutable input and acknowledged geometry are rechecked on every
 * invocation; the returned presentation is not reusable validation authority. */
export function projectIntendedPresentation(input,state){
 const projection=projectIntendedEdit(input);
 const scene=sceneFromProof(input,state,projection);
 return {scene,context:scene.status==='nonspatial'?contextFromProof(input,projection):null};
}
