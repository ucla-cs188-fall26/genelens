import {coordinateBoundaryDescription} from '../shared/advanced-coordinate-draft.js';

export function annotationCoordinates(annotation,{sequenceLength}={}){
 const reference=annotation.anchor?.domain==='reference';
 if(annotation.anchor?.kind==='boundary'||annotation.kind==='pin'){
  const description=coordinateBoundaryDescription(annotation.start,reference?undefined:sequenceLength);
  const scope=reference?`${annotation.anchor.assembly} ${annotation.anchor.contig} · Reference`:'Project';
  return `${scope} boundary · ${description??'position unavailable'}`;
 }
 return reference
  ? `${annotation.anchor.assembly} ${annotation.anchor.contig}:${annotation.start+1}–${annotation.end} · Reference`
  : `Project ${annotation.start+1}–${annotation.end}`;
}
