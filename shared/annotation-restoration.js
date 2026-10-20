import {createReferenceAnchor,sequenceRevision,anchoredPieces} from './coordinate-model.js';

const integer=value=>Number.isSafeInteger(value)&&value>=0;
const identity=value=>typeof value==='string'&&value.length>0&&value.length<=1024&&!/[\u0000-\u001f]/.test(value);
const fail=message=>{throw new Error(message);};
function assertDisjoint(ranges,message){ranges.sort((a,b)=>a.start-b.start||a.end-b.end);for(let index=1;index<ranges.length;index++)if(ranges[index].start<ranges[index-1].end)fail(message);}
/** Historical coordinates need not fit today's DNA. Validate their shape,
 * never manufacture current mapping authority from their numeric endpoints. */
export function validateAnnotationTombstone(annotation){
 if(!annotation||typeof annotation!=='object'||Array.isArray(annotation)||!identity(annotation.id)||!integer(annotation.start)||!integer(annotation.end)||annotation.end<annotation.start)fail('Invalid deleted annotation identity or historical interval.');
 if(annotation.label!==undefined&&(typeof annotation.label!=='string'||annotation.label.length>2000))fail('Invalid deleted annotation text.');
 if(annotation.status!==undefined&&!['open','resolved','deleted'].includes(annotation.status))fail('Invalid deleted annotation status.');
 if(annotation.kind!==undefined&&!['highlight','text','pin','locus-sketch'].includes(annotation.kind))fail('Invalid deleted annotation kind.');
 if(annotation.kind==='locus-sketch'&&(!Array.isArray(annotation.points)||annotation.points.length<2||annotation.points.length>4096||!annotation.points.every(point=>Array.isArray(point)&&point.length>=2&&point.length<=3&&point.every(Number.isFinite))||!annotation.plane||!Array.isArray(annotation.plane.origin)||annotation.plane.origin.length!==3||!annotation.plane.origin.every(Number.isFinite)||!Array.isArray(annotation.plane.quaternion)||annotation.plane.quaternion.length!==4||!annotation.plane.quaternion.every(Number.isFinite)))fail('Invalid deleted locus sketch.');
 const anchor=annotation.anchor;if(!anchor)return annotation; // Retain legacy evidence, without claiming it is restorable.
 if(anchor.domain==='reference'){
  createReferenceAnchor(anchor);if(annotation.kind!=='highlight'||annotation.start!==anchor.start||annotation.end!==anchor.end)fail('Invalid deleted reference annotation.');return annotation;
 }
 if(anchor.domain!=='project'||!identity(anchor.assembly)||!identity(anchor.contig)||!identity(anchor.revision)||!['interval','boundary'].includes(anchor.kind)||!['+','-'].includes(anchor.strand)||anchor.start!==annotation.start||anchor.end!==annotation.end||!Array.isArray(anchor.segments)||anchor.segments.length>200000)fail('Invalid deleted project annotation anchor.');
 if(annotation.kind==='pin'&&anchor.kind!=='boundary')fail('Invalid deleted annotation pin anchor.');
 if(anchor.kind==='boundary'&&(anchor.end!==anchor.start||anchor.boundary!==anchor.start||anchor.segments.length!==0||!['left','right'].includes(anchor.affinity)))fail('Invalid deleted annotation boundary.');
 if(anchor.kind==='interval'&&anchor.end===anchor.start&&annotation.mappingStatus!=='deleted-target')fail('Invalid deleted annotation interval.');
 const byId=new Map();
 for(const segment of anchor.segments){
  if(!segment||!identity(segment.id)||!integer(segment.offset)||!Number.isSafeInteger(segment.length)||segment.length<=0||!Number.isSafeInteger(segment.offset+segment.length)||segment.orientation!==undefined&&segment.orientation!=='+'||segment.referenceStart!=null&&!integer(segment.referenceStart))fail('Invalid deleted annotation stable segment.');
  const ranges=byId.get(segment.id)||[];ranges.push({start:segment.offset,end:segment.offset+segment.length});byId.set(segment.id,ranges);
 }
 for(const ranges of byId.values())assertDisjoint(ranges,'Overlapping deleted annotation stable identities.');
 for(const name of ['leftNeighbor','rightNeighbor']){const neighbor=anchor[name];if(neighbor!=null&&(!identity(neighbor.segmentId)||!integer(neighbor.offset)))fail('Invalid deleted annotation boundary identity.');}
 return annotation;
}

/** Exact current projection of recorded identities; never fills bounding gaps. */
export function restoredAnnotationTarget(annotation,state){
 validateAnnotationTombstone(annotation);
 const anchor=annotation.anchor;
 const review=()=>fail('The original annotation target is unresolved. Deleted target requires an explicit new anchor; review its historical context and restore at a current selection.');
 if(!anchor)review();
 if(anchor.domain==='reference')return annotation;
 if(anchor.assembly!==state.genome||anchor.contig!==state.chrom)review();
 const revision=sequenceRevision(state);
 if(anchor.kind==='boundary'){
  const neighbor=anchor.affinity==='right'?anchor.rightNeighbor:anchor.leftNeighbor;
  if(!neighbor){if(anchor.revision===revision.id&&state.sequence.length===0&&anchor.boundary===0)return annotation;review();}
  let position=0;const matches=[];
  for(const segment of revision.segments){if(segment.id===neighbor.segmentId&&neighbor.offset>=segment.offset&&neighbor.offset<segment.offset+segment.length)matches.push(position+neighbor.offset-segment.offset+(anchor.affinity==='left'?1:0));position+=segment.length;}
  if(matches.length!==1)review();const boundary=matches[0];
  if(anchor.revision===revision.id&&annotation.start===boundary&&annotation.end===boundary&&annotation.mappingStatus!=='deleted-target')return annotation;
  return {...annotation,start:boundary,end:boundary,anchor:{...anchor,start:boundary,end:boundary,boundary,revision:revision.id,sourceAnchor:anchor.sourceAnchor||{...anchor}},mappingStatus:annotation.mappingStatus==='deleted-target'?'mapped':annotation.mappingStatus};
 }
 if(!anchor.segments.length)review();
 const pieces=anchoredPieces(anchor.segments,revision).map(({start,segment})=>({...segment,projectStart:start})).sort((a,b)=>a.projectStart-b.projectStart);if(!pieces.length)review();
 const seen=new Map();
 for(const piece of pieces){
  if(!integer(piece.projectStart)||!Number.isSafeInteger(piece.length)||piece.length<=0||piece.projectStart+piece.length>state.sequence.length||piece.orientation==='-')review();
  const ranges=seen.get(piece.id)||[];ranges.push({start:piece.offset,end:piece.offset+piece.length});seen.set(piece.id,ranges);
 }
 for(const ranges of seen.values())assertDisjoint(ranges,'The original annotation target is unresolved: stable identities have multiple current locations.');
 const start=pieces[0].projectStart,end=pieces.at(-1).projectStart+pieces.at(-1).length;
 const lost=pieces.reduce((sum,piece)=>sum+piece.length,0)<anchor.segments.reduce((sum,piece)=>sum+piece.length,0);
 if(!lost&&anchor.revision===revision.id&&annotation.start===start&&annotation.end===end&&annotation.mappingStatus!=='deleted-target'&&anchor.segments.length===pieces.length&&anchor.segments.every((segment,index)=>['id','offset','length'].every(key=>segment[key]===pieces[index][key])))return annotation;
 return {...annotation,start,end,anchor:{...anchor,start,end,revision:revision.id,sourceAnchor:anchor.sourceAnchor||{...anchor},segments:pieces.map(({projectStart,...segment})=>segment)},mappingStatus:lost?'partially-mapped':annotation.mappingStatus==='deleted-target'?'mapped':annotation.mappingStatus};
}
