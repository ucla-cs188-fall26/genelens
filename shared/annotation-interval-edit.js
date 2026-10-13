import {sequenceRevision} from './coordinate-model.js';

export function annotationIntervalBounds(annotation,state,chromosomes=[]){
 if(!['highlight','text'].includes(annotation.kind)||annotation.anchor?.kind==='boundary'||annotation.end<=annotation.start)throw new Error('Only interval highlights and interval notes have editable endpoints.');
 if(annotation.mappingStatus==='deleted-target'||annotation.status==='deleted')throw new Error('Restore this deleted target before editing endpoints.');
 const reference=annotation.anchor?.domain==='reference';
 if(reference){
  if(annotation.anchor.assembly!==state.genome)throw new Error('Switch to this annotation assembly before editing endpoints.');
  const chromosome=chromosomes.find(item=>item.name===annotation.anchor.contig);
  if(!Number.isSafeInteger(chromosome?.size)||chromosome.size<=0)throw new Error('Chromosome bounds are unavailable.');
  return {min:0,max:chromosome.size,domain:'reference'};
 }
 if(annotation.anchor&&(annotation.anchor.assembly!==state.genome||annotation.anchor.contig!==state.chrom))throw new Error('This interval belongs to another working construct.');
 return {min:0,max:state.sequence.length,domain:'project'};
}
export function annotationIntervalUpdate(annotation,state,chromosomes,start,end){
 const bounds=annotationIntervalBounds(annotation,state,chromosomes);
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<bounds.min||end>bounds.max||end<=start)throw new Error('Use a nonempty integer interval within the declared coordinate bounds.');
 return {id:annotation.id,anchor:{...annotation.anchor,kind:'interval',start,end}};
}
export function draggedAnnotationInterval(annotation,endpoint,coordinate,bounds){
 if(!['start','end'].includes(endpoint)||!Number.isFinite(coordinate))return null;
 const boundary=Math.max(bounds.min,Math.min(bounds.max,Math.round(coordinate)));
 const fixed=endpoint==='start'?annotation.end:annotation.start;
 if(boundary===fixed)return null;
 return {start:Math.min(boundary,fixed),end:Math.max(boundary,fixed)};
}
export function annotationBoundaryDisplay(annotation,state,endpoint){
 const coordinate=annotation[endpoint];
 if(annotation.anchor?.domain!=='reference')return state.start+coordinate;
 const revision=sequenceRevision(state),reference=revision.reference;
 if(!state.sequence.length)return coordinate;
 if(coordinate<reference.start||coordinate>reference.start+reference.length)return coordinate;
 let cursor=0;const candidates=[];
 for(const segment of revision.segments){if(segment.referenceStart!=null&&coordinate>=segment.referenceStart&&coordinate<=segment.referenceStart+segment.length)candidates.push(state.start+cursor+coordinate-segment.referenceStart);cursor+=segment.length;}
 return candidates.length?(endpoint==='start'?Math.max(...candidates):Math.min(...candidates)):null;
}
export function annotationCoordinateAtDisplay(annotation,state,displayCoordinate){
 const coordinate=Math.round(displayCoordinate);
 if(annotation.anchor?.domain!=='reference')return coordinate-state.start;
 if(!state.sequence.length)return coordinate;
 if(coordinate<state.start||coordinate>state.start+state.sequence.length)return coordinate;
 let cursor=0;const candidates=[];
 for(const segment of sequenceRevision(state).segments){if(segment.referenceStart!=null&&coordinate>=state.start+cursor&&coordinate<=state.start+cursor+segment.length)candidates.push(segment.referenceStart+coordinate-state.start-cursor);cursor+=segment.length;}
 const unique=[...new Set(candidates)];return unique.length===1?unique[0]:null;
}
