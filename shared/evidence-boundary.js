/** Coordinates stay zero-width. A display marker's pixel width is not coverage. */
export const isEvidenceBoundary=feature=>Number.isFinite(feature?.start)&&feature.start===feature.end;
export function evidenceOverlaps(feature,start,end,sourceEnd=null){
 if(!feature||!Number.isFinite(feature.start)||!Number.isFinite(feature.end)||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return false;
 if(isEvidenceBoundary(feature))return feature.start>=start&&(!Number.isSafeInteger(sourceEnd)||sourceEnd<0||feature.start<=sourceEnd)&&(feature.start<end||Number.isSafeInteger(sourceEnd)&&sourceEnd>=0&&feature.start===sourceEnd&&end===sourceEnd);
 return feature.end>feature.start&&feature.end>start&&feature.start<end;
}
export function evidenceCoordinateLabel(feature,sourceEnd=null){
 if(!isEvidenceBoundary(feature))return `${feature.start+1}–${feature.end}`;
 if(feature.start===0)return 'before base 1 (boundary 0)';
 if(Number.isSafeInteger(sourceEnd)&&feature.start===sourceEnd)return `after base ${sourceEnd} (terminal boundary ${sourceEnd})`;
 return `inter-base boundary ${feature.start} (0-based)`;
}
