import {sequenceRevision} from './coordinate-model.js';
import {annotationProjectPieces,joinAnnotationRanges} from './annotation-projection.js';

export function markAnnotationInspection(record,workspaceId){
 return typeof workspaceId==='string'&&typeof record?.id==='string'?{...record,inspectionTarget:{type:'saved-annotation',workspaceId,annotationId:record.id}}:record;
}
export function annotationInspectionId(selection,workspaceId){
 const target=selection?.inspectionTarget;
 return target?.type==='saved-annotation'&&target.workspaceId===workspaceId&&typeof target.annotationId==='string'?target.annotationId:null;
}
const interval=(assembly,contig,start,end)=>typeof assembly==='string'&&assembly!=='custom'&&typeof contig==='string'&&Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>start?{assembly,contig,start,end}:null;
function projectReferenceTarget(state,start,end,boundary,pieces){
 if(state.genome==='custom')return null;
 const revision=sequenceRevision(state),assembly=revision.reference?.assembly??state.genome,contig=revision.reference?.contig??state.chrom;
 if(boundary){
  let cursor=0;const positions=[];
  for(const segment of revision.segments){if(start>=cursor&&start<=cursor+segment.length&&Number.isSafeInteger(segment.referenceStart)&&segment.orientation!=='-')positions.push(segment.referenceStart+start-cursor);cursor+=segment.length;}
  const unique=[...new Set(positions)];if(unique.length!==1)return null;
  // Adjacent unmapped inserted sequence makes a boundary's reference identity
  // ambiguous even if only one neighboring source piece supplies a number.
  cursor=0;for(const segment of revision.segments){if(start>=cursor&&start<=cursor+segment.length&&segment.referenceStart==null)return null;cursor+=segment.length;}
  const b=unique[0];return interval(assembly,contig,b>0?b-1:0,b>0?b:1);
 }
 let cursor=null,first=null;
 for(const piece of pieces){if(!Number.isSafeInteger(piece.referenceStart)||piece.orientation==='-'||cursor!==null&&piece.referenceStart!==cursor)return null;first??=piece.referenceStart;cursor=piece.referenceStart+piece.length;}
 return pieces.length?interval(assembly,contig,first,cursor):null;
}
export function resolveAnnotationInspection(selection,{workspaceId,documentState}){
 const target=selection?.inspectionTarget;if(target?.type!=='saved-annotation')return null;
 if(!documentState||typeof documentState.sequence!=='string'||typeof documentState.genome!=='string'||typeof documentState.chrom!=='string'||!Number.isSafeInteger(documentState.start)||documentState.start<0||!Number.isSafeInteger(documentState.start+documentState.sequence.length)||!Array.isArray(documentState.annotations)||documentState.deletedAnnotations!=null&&!Array.isArray(documentState.deletedAnnotations))return {status:'unavailable',reason:'The annotation document is unavailable or malformed.'};
 if(target.workspaceId!==workspaceId)return {status:'unavailable',reason:'This annotation belongs to another workspace.'};
 const annotation=documentState.annotations.find(item=>item?.id===target.annotationId);
 const deleted=documentState.deletedAnnotations?.find(item=>item?.id===target.annotationId);
 if(!annotation)return {status:deleted?'deleted':'unavailable',annotation:deleted,reason:deleted?'Deleted annotation. Former coordinates are not an active target.':'This annotation is not available in this document version.'};
 const reference=annotation.anchor?.domain==='reference',anchor=annotation.anchor;
 const start=reference?anchor.start:annotation.start,end=reference?anchor.end:annotation.end,boundary=anchor?.kind==='boundary'||annotation.kind==='pin'&&start===end;
 const assembly=reference?anchor.assembly:documentState.genome,contig=reference?anchor.contig:documentState.chrom;
 const valid=Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&(boundary?end===start:end>start)&&(reference||end<=documentState.sequence.length);
 if(!valid)return {status:'unavailable',annotation,reason:'This annotation has no valid target in this document version.'};
 let pieces=[],fragments=[];
 if(!reference&&!boundary){try{pieces=annotationProjectPieces(annotation,documentState);if(pieces.some(piece=>!Number.isSafeInteger(piece.projectStart)||!Number.isSafeInteger(piece.length)||piece.projectStart<0||piece.length<=0||piece.projectStart+piece.length>documentState.sequence.length))throw Error('Invalid annotation pieces');fragments=joinAnnotationRanges(pieces.map(piece=>({start:piece.projectStart,end:piece.projectStart+piece.length})));}catch{return {status:'unavailable',annotation,reason:'The annotation coordinate mapping is unavailable or malformed.'};}
  if(!fragments.length)return {status:'unavailable',annotation,reason:'No surviving project bases remain for this annotation.'};
 }
 let referenceTarget;try{referenceTarget=reference?interval(assembly,contig,start,end):projectReferenceTarget(documentState,start,end,boundary,pieces);}catch{return {status:'unavailable',annotation,reason:'The annotation reference mapping is unavailable or malformed.'};}
 const boundaryLabel=boundary?(start===0?'Before the first base':start===documentState.sequence.length?'After the final base '+start:`Between ${start} and ${start+1}`):null;
 return {status:'active',annotation,domain:reference?'reference':'project',assembly,contig,start,end,boundary,boundaryLabel,
  fragments,coveredBases:fragments.reduce((sum,fragment)=>sum+fragment.end-fragment.start,0),
  localTarget:reference?null:{start,end,fragments,absoluteStart:documentState.start+start,absoluteEnd:documentState.start+end},referenceTarget,
  referenceReason:referenceTarget?'':'No single unambiguous reference interval maps this target; use its working-construct coordinates.',
  ucscUrl:referenceTarget?'https://genome.ucsc.edu/cgi-bin/hgTracks?'+new URLSearchParams({db:referenceTarget.assembly,position:`${referenceTarget.contig}:${referenceTarget.start+1}-${referenceTarget.end}`}):null};
}
