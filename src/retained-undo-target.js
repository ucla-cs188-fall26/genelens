import {applyAction,mapSelectionAfterEdit,replay} from '../shared/model.js';
import {anchoredPieces,createAnchor,mapAnnotation,sequenceRevision} from '../shared/coordinate-model.js';
import {annotationProjectPieces,joinAnnotationRanges} from '../shared/annotation-projection.js';
import {canonicalInput} from '../shared/analysis-run.js';
import {undoSource} from '../shared/retained-undo.js';
import {JOURNAL_LIMITS} from '../shared/recovery-journal-limits.js';

const unavailable=reason=>({status:'unavailable',reason});
function checkedEvents(work){
 if(!work?.initial||!Array.isArray(work.events)||work.events.length!==work.revision||Array.from(work.events).some((event,index)=>!event||typeof event.id!=='string'||event.revision!==index+1)||new Set(work.events.map(event=>event.id)).size!==work.events.length)throw Error('The original target history is incomplete.');
 return work.events;
}
function bounded(value){
 const text=JSON.stringify(value);
 if(new TextEncoder().encode(text).length>JOURNAL_LIMITS.bytes)throw Error('The original target evidence exceeds the existing recovery budget.');
 return value;
}

/** Capture draft identity, not a fictitious acknowledged working revision. */
export function captureUndoTarget({workspace,userId,journal,display}){
 try{
  const events=checkedEvents(workspace),revision=journal?.baseRevision;
  if(typeof userId!=='string'||!workspace.id||!Number.isSafeInteger(revision)||revision<0||revision>events.length||!Array.isArray(journal.operations))throw Error('Original draft target evidence is unavailable.');
  const base=replay(workspace.initial,events,revision);
  if(base.sequence!==journal.baseSequence||!['genome','chrom','start'].every(key=>journal.source?.[key]===base[key]))throw Error('Original draft baseline does not match its acknowledged source.');
  let draft=base;const ids=new Set();
  for(const operation of journal.operations){
   if(typeof operation?.id!=='string'||!operation.id||ids.has(operation.id)||operation.expectedSequence!==draft.sequence)throw Error('Original draft operation chain is incomplete.');
   ids.add(operation.id);
   draft=applyAction(draft,{id:operation.id,userId,type:'edit',payload:operation.payload});
   if(operation.nextSequence!==draft.sequence)throw Error('Original draft operation result is inconsistent.');
  }
  const anchor=createAnchor(draft,{...display.selection,kind:display.selection.start===display.selection.end?'boundary':'interval',strand:display.strand});
  return bounded({status:'available',workspaceId:workspace.id,userId,baselineRevision:revision,baselineEventId:events[revision-1]?.id??null,baselineSequenceRevision:sequenceRevision(base).id,source:undoSource(base),operations:structuredClone(journal.operations),anchor,strand:display.strand});
 }catch(error){return unavailable(error.message);}
}

function projectAnchor(anchor,state){
 if(anchor.kind==='boundary'){
  const chosen=anchor.affinity==='right'?anchor.rightNeighbor:anchor.leftNeighbor;
  if(!chosen)throw Error('The captured caret has no surviving chosen neighbor.');
  let position=0;const matches=[];
  for(const segment of sequenceRevision(state).segments){
   if(segment.id===chosen.segmentId&&chosen.offset>=segment.offset&&chosen.offset<segment.offset+segment.length)matches.push(position+chosen.offset-segment.offset+(anchor.affinity==='left'?1:0));
   position+=segment.length;
  }
  if(matches.length!==1)throw Error('The captured caret neighbor was deleted or is ambiguous.');
  return createAnchor(state,{kind:'boundary',boundary:matches[0],strand:anchor.strand,affinity:anchor.affinity});
 }
 const pieces=annotationProjectPieces({anchor},state),ranges=joinAnnotationRanges(pieces.map(piece=>({start:piece.projectStart,end:piece.projectStart+piece.length})));
 const expected=anchor.segments.reduce((sum,segment)=>sum+segment.length,0);
 if(ranges.length!==1||pieces.reduce((sum,piece)=>sum+piece.length,0)!==expected)throw Error('The captured target was deleted or became disjoint.');
 return createAnchor(state,{...ranges[0],strand:anchor.strand});
}

function projectCapturedAnchor(captured,workspace,index,before){
 const anchor=captured.anchor;if(anchor.kind==='boundary')return projectAnchor(anchor,before);
 const originalIds=new Set(anchor.segments.map(segment=>segment.id)),included=[];
 let state=replay(workspace.initial,workspace.events,captured.baselineRevision);
 const step=event=>{
  if(event.type==='batch'){event.payload.actions.forEach((child,childIndex)=>step({...child,id:`${event.id}:${childIndex}`,userId:event.userId}));return;}
  const next=applyAction(state,event);
  if(event.type==='edit'&&event.payload.start===event.payload.end&&event.payload.sequence.length){
   // The shared mapper admits insertion identity only when BOTH immediate
   // pre-insertion neighbors already belong to the captured/admitted target.
   // Keep original future draft identities until their canonical ACK appears.
   const mapped=mapAnnotation({start:anchor.start,end:anchor.end,anchor:{...anchor,segments:[...anchor.segments,...included]}},state,event.payload,sequenceRevision(next));
   for(const segment of mapped.anchor.segments){
    if(segment.id===`${event.id}:insert`&&!originalIds.has(segment.id)&&!included.some(previous=>canonicalInput(previous)===canonicalInput(segment)))included.push(segment);
   }
  }
  state=next;
 };
 workspace.events.slice(captured.baselineRevision,index).forEach(step);
 const originalCoverage=anchoredPieces(anchor.segments,sequenceRevision(before)).reduce((sum,piece)=>sum+piece.end-piece.start,0);
 if(originalCoverage!==anchor.segments.reduce((sum,segment)=>sum+segment.length,0))throw Error('The captured target identities were deleted before inverse acknowledgment.');
 const survivingInsertions=anchoredPieces(included,sequenceRevision(before)).map(piece=>piece.segment);
 return projectAnchor({...anchor,segments:[...anchor.segments,...survivingInsertions]},before);
}

/** Prove the original raw prefix against canonical ACKs, including legitimate
 * OT coordinate changes. Missing earlier operations never authorize later ones. */
export function inspectUndoPrerequisites(captured,workspace,userId){
 try{
  if(captured?.status!=='available'||captured.workspaceId!==workspace?.id||captured.userId!==userId)throw Error('Original prerequisite ownership is unavailable.');
  bounded(captured);const events=checkedEvents(workspace),base=replay(workspace.initial,events,captured.baselineRevision);
  const verified=captureUndoTarget({workspace:{...workspace,events:events.slice(0,captured.baselineRevision),revision:captured.baselineRevision,state:base},userId,journal:{baseRevision:captured.baselineRevision,baseSequence:base.sequence,source:base,operations:captured.operations},display:{strand:captured.strand,selection:{start:captured.anchor.start,end:captured.anchor.end}}});
  if(verified.status!=='available'||canonicalInput(verified)!==canonicalInput(captured))throw Error('Original prerequisite source or raw prefix changed.');
  if(events.slice(captured.baselineRevision).some(event=>['load','restore'].includes(event.type)))throw Error('Original prerequisite construct was replaced.');
  let draft=base,last=captured.baselineRevision,nextOperation=null;const acknowledgedIds=[];
  for(const operation of captured.operations){
   const event=events.find(item=>item.id===operation.id);
   if(event){
    if(nextOperation||event.revision<=last||event.userId!==userId||event.type!=='edit')throw Error('Original prerequisite acknowledgment order or actor changed.');
    const before=replay(workspace.initial,events,event.revision-1),anchor=createAnchor(draft,{start:operation.payload.start,end:operation.payload.end,kind:operation.payload.start===operation.payload.end?'boundary':'interval',boundary:operation.payload.start,affinity:'right',strand:captured.strand});
    // An original insertion into an empty construct has one exact operation
    // boundary (0), not a surviving-neighbor caret restoration policy.
    // An original insertion at the end of a nonempty construct remains its
    // terminal operation boundary through canonical edits (including append).
    // This proves raw operation placement, not caret restoration: no missing
    // chosen neighbor may be substituted in projectAnchor above.
    const terminalInsertion=operation.payload.start===operation.payload.end
      &&operation.payload.start===draft.sequence.length&&draft.sequence.length>0;
    const target=draft.sequence.length===0&&before.sequence.length===0?{start:0,end:0}
      :terminalInsertion?{start:before.sequence.length,end:before.sequence.length}
      :projectAnchor(anchor,before),expected={...operation.payload,start:target.start,end:target.end};
    if(canonicalInput(expected)!==canonicalInput(event.payload))throw Error('Original prerequisite acknowledgment does not match its raw operation after canonical mapping.');
    last=event.revision;acknowledgedIds.push(event.id);
   }else if(!nextOperation)nextOperation={id:operation.id,payload:structuredClone(operation.payload)};
   draft=applyAction(draft,{id:operation.id,userId,type:'edit',payload:operation.payload});
  }
  return {status:'ready',acknowledgedIds,nextOperation};
 }catch(error){return unavailable(error.message);}
}

/** Resolve against the actual canonical prefix and its actual inverse event. */
export function resolveUndoTarget(captured,workspace,userId,inverse){
 try{
  if(captured?.status!=='available'||captured.workspaceId!==workspace?.id||captured.userId!==userId)throw Error('The captured target belongs to a different actor or workspace.');
  bounded(captured);const events=checkedEvents(workspace),index=events.findIndex(event=>event.id===inverse?.id);
  if(index<0||canonicalInput(events[index])!==canonicalInput(inverse)||index<captured.baselineRevision)throw Error('The actual inverse acknowledgment is unavailable.');
  const prerequisites=inspectUndoPrerequisites(captured,workspace,userId);
  if(prerequisites.status!=='ready'||prerequisites.nextOperation)throw Error(prerequisites.reason||'An original prerequisite acknowledgment is missing.');
  const base=replay(workspace.initial,events,captured.baselineRevision);
  if((events[captured.baselineRevision-1]?.id??null)!==captured.baselineEventId||sequenceRevision(base).id!==captured.baselineSequenceRevision||canonicalInput(undoSource(base))!==canonicalInput(captured.source))throw Error('The captured target source or baseline changed.');
  const verified=captureUndoTarget({workspace:{...workspace,events:events.slice(0,captured.baselineRevision),revision:captured.baselineRevision,state:base},userId,journal:{baseRevision:captured.baselineRevision,baseSequence:base.sequence,source:base,operations:captured.operations},display:{strand:captured.strand,selection:{start:captured.anchor.start,end:captured.anchor.end}}});
  if(verified.status!=='available'||canonicalInput(verified)!==canonicalInput(captured))throw Error('The retained original draft target evidence is inconsistent.');
  let last=captured.baselineRevision;
  for(const operation of captured.operations){
   const event=events.find(item=>item.id===operation.id);
   if(!event||event.revision<=last||event.revision>index||event.userId!==userId||event.type!=='edit'||event.payload.sequence!==operation.payload.sequence||event.payload.end-event.payload.start!==operation.payload.end-operation.payload.start||(event.payload.transactionId??null)!==(operation.payload.transactionId??null))throw Error('An original captured draft operation is missing or inconsistent.');
   last=event.revision;
  }
  if(events.slice(captured.baselineRevision,index).some(event=>['load','restore'].includes(event.type)))throw Error('The captured target construct was replaced.');
  let before=replay(workspace.initial,events,index),selection=projectCapturedAnchor(captured,workspace,index,before);
  for(const event of events.slice(index)){
   const previous=selection;
   selection=mapSelectionAfterEdit(selection,before,event);
   if(!selection)throw Error('The captured target was deleted by the acknowledged inverse or a later operation.');
   if(previous.kind==='interval'){
    const expected=previous.segments.reduce((sum,segment)=>sum+segment.length,0);
    const retained=anchoredPieces(previous.segments,{segments:selection.segments}).reduce((sum,piece)=>sum+piece.end-piece.start,0);
    if(retained!==expected)throw Error('The captured target was partially deleted; review and choose an explicit new interval.');
   }
   before=applyAction(before,event);
  }
  // Revalidate complete contiguous identity coverage after all acknowledged edits.
  const resolved=projectAnchor(selection,workspace.state);
  return {status:'available',range:{start:resolved.start,end:resolved.end},strand:captured.strand,selection:resolved};
 }catch(error){return unavailable(error.message);}
}
