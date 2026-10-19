import {sliceSegments,sequenceRevision} from './coordinate-model.js';
/** Canonical anchor-segment intersections shared by BED export and inspection. */
export function annotationProjectPieces(annotation,state){
 const revision=sequenceRevision(state);let local=0;const anchored=annotation.anchor?.segments;
 return anchored?revision.segments.flatMap(segment=>{const origin=local;local+=segment.length;return anchored.filter(anchor=>anchor.id===segment.id).flatMap(anchor=>{
  const a=Math.max(anchor.offset,segment.offset),b=Math.min(anchor.offset+anchor.length,segment.offset+segment.length);
  return b>a?[{...segment,length:b-a,referenceStart:segment.referenceStart==null?null:segment.referenceStart+a-segment.offset,projectStart:origin+a-segment.offset}]:[];
 });}):sliceSegments(revision.segments,annotation.start,annotation.end).map(piece=>{const result={...piece,projectStart:annotation.start+local};local+=piece.length;return result;});
}
export function joinAnnotationRanges(ranges){
 const joined=[];for(const range of ranges){const last=joined.at(-1);if(last&&last.end===range.start)last.end=range.end;else joined.push({...range});}return joined;
}
