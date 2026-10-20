import {createAnchor,sequenceRevision} from './coordinate-model.js';
import {applyAction,mapSelectionAfterEdit,replay} from './model.js';
import {annotationProjectPieces,joinAnnotationRanges} from './annotation-projection.js';
const unavailable=(record,reason,revision=record?.revision)=>({...record,status:'unavailable',reason,revision});
export function captureWorkingTarget(work,userId,selected,range,{strand:requestedStrand}={}){
 let original=null;
 try{
  if(typeof userId!=='string'||!work?.id||!Number.isInteger(work.revision))return unavailable(null,'Working target ownership is unavailable.');
  const state=work.state,strand=requestedStrand??state.view?.strand??'+';
  if(!['+','-'].includes(strand))throw new Error('Working editor strand is unavailable.');
  original={status:'available',workspaceId:work.id,userId,revision:work.revision,lastEventId:work.events.at(-1)?.id??null,sequenceRevision:sequenceRevision(state).id,strand};
  const selection=createAnchor(state,{...range,kind:range.start===range.end?'boundary':'interval',boundary:range.start,strand});
  return {...original,selection,selected:selected?{...selected}:null};
 }catch{return unavailable(original,'The previous working selection is not a valid construct target.');}
}
export function advanceWorkingTarget(record,previous,next){
 if(!record||record.status!=='available')return record;
 try{
  if(record.workspaceId!==next?.id||!Array.isArray(next.events)||!Number.isInteger(record.revision)||record.revision>next.revision)return unavailable(record,'The working target history is no longer compatible.');
  if(record.revision===next.revision)return record;
  if((next.events[record.revision-1]?.id??null)!==record.lastEventId)return unavailable(record,'The working target history changed.');
  let before=previous?.id===next.id&&previous.revision===record.revision?previous.state:replay(next.initial,next.events,record.revision);
  if(sequenceRevision(before).id!==record.sequenceRevision)return unavailable(record,'The working construct revision changed unexpectedly.');
  let selection=record.selection,selected=record.selected;
  for(const event of next.events.slice(record.revision)){
   if(['load','restore'].includes(event.type))return unavailable(record,'The working construct was replaced; choose a new selection.',next.revision);
   if(!['edit','batch'].includes(event.type))continue;
   selection=mapSelectionAfterEdit(selection,before,event);
   if(!selection)return unavailable(record,'The previous working target was deleted or replaced; choose a new selection.',next.revision);
   if(selected?.kind==='Selection'&&!selected.inspectionTarget&&selected.anchor?.domain!=='reference'&&selected.domain!=='reference'&&(!selected.genome||selected.genome===before.genome)&&(!selected.chrom||selected.chrom===before.chrom)){
    // Generic view records carry absolute displayed endpoints, unlike the typed
    // project-local anchor above. Never mistake their kind or id for annotation.
    const mapped=mapSelectionAfterEdit({start:selected.start,end:selected.end},before,event);
    selected=mapped?{...selected,start:mapped.start,end:mapped.end}:null;
   }
   else if(selected?.kind==='Base pair')selected=null; // Do not preserve stale literal base labels after an edit.
   before=applyAction(before,event);
  }
  return {...record,selection,selected,revision:next.revision,lastEventId:next.events.at(-1)?.id??null,sequenceRevision:sequenceRevision(next.state).id};
 }catch{return unavailable(record,'The previous working target could not be mapped safely.');}
}
export function resolveWorkingTarget(record,work,userId){
 if(!record)return {status:'absent'};
 if(record.workspaceId!==work?.id||record.userId!==userId)return {status:'unavailable',reason:'The previous working target belongs to a different user or workspace.'};
 const current=advanceWorkingTarget(record,null,work);
 if(current.status!=='available')return current;
 const selection=current.selection;
 if(!Number.isInteger(selection?.start)||!Number.isInteger(selection?.end)||selection.start<0||selection.end<selection.start||selection.end>work.state.sequence.length)return unavailable(current,'The previous working target is outside this construct.');
 if(selection.end>selection.start){
  let pieces;try{pieces=joinAnnotationRanges(annotationProjectPieces({start:selection.start,end:selection.end,anchor:selection},work.state).map(piece=>({start:piece.projectStart,end:piece.projectStart+piece.length})));}catch{return unavailable(current,'The previous working coverage cannot be mapped safely.');}
  if(pieces.length!==1||pieces[0].start!==selection.start||pieces[0].end!==selection.end)return unavailable(current,'The previous working target is now disjoint; choose an explicit new interval before editing.');
 }
 let selected=current.selected;
 if(selected?.inspectionTarget?.type==='saved-annotation'){
  const annotation=work.state.annotations.find(item=>item.id===selected.inspectionTarget.annotationId);
  if(annotation){const reference=annotation.anchor?.domain==='reference';selected={...annotation,inspectionTarget:selected.inspectionTarget,kind:'Annotation',genome:reference?annotation.anchor.assembly:work.state.genome,chrom:reference?annotation.anchor.contig:work.state.chrom,start:reference?annotation.anchor.start:work.state.start+annotation.start,end:reference?annotation.anchor.end:work.state.start+annotation.end};}
 }
 return {...current,selected,range:{start:selection.start,end:selection.end}};
}
