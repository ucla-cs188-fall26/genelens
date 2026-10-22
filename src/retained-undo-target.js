import {applyAction,mapSelectionAfterEdit,replay} from '../shared/model.js';
import {anchoredPieces,createAnchor,sequenceRevision} from '../shared/coordinate-model.js';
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

/** Resolve against the actual canonical prefix and its actual inverse event. */
export function resolveUndoTarget(captured,workspace,userId,inverse){
 try{
  if(captured?.status!=='available'||captured.workspaceId!==workspace?.id||captured.userId!==userId)throw Error('The captured target belongs to a different actor or workspace.');
  bounded(captured);const events=checkedEvents(workspace),index=events.findIndex(event=>event.id===inverse?.id);
  if(index<0||canonicalInput(events[index])!==canonicalInput(inverse)||index<captured.baselineRevision)throw Error('The actual inverse acknowledgment is unavailable.');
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
  let before=replay(workspace.initial,events,index),selection=projectAnchor(captured.anchor,before);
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
