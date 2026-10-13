import {sketchPoints,localXAtCoordinate} from '../src/scene-targets.js';

export function numericSketchPayload({state,view,range,strand='+',shape='pen',text,color='#66dfb1',camera}){
 if(state.browsingReference)throw new Error('Open this reference region as a working construct before creating a locus sketch.');
 const points=String(text).split(/[;\n]+/).filter(row=>row.trim()).map(row=>{
  // Keep comma boundaries: an omitted coordinate is not a numeric zero.
  const trimmed=row.trim(),tokens=(trimmed.includes(',')?trimmed.split(','):trimmed.split(/\s+/)).map(token=>token.trim());
  if(tokens.length!==2||tokens.some(token=>!token))throw new Error('Enter two finite scene coordinates per point, between -1000 and 1000.');
  const values=tokens.map(Number);
  if(!values.every(Number.isFinite)||values.some(value=>Math.abs(value)>1000))throw new Error('Enter two finite scene coordinates per point, between -1000 and 1000.');return [...values,.5];
 });
 if(points.length<2||points.length>1024)throw new Error('Enter 2–1024 points.');
 if(!['pen','rectangle','ellipse','arrow'].includes(shape))throw new Error('Choose a supported sketch shape.');
 if(!range||!Number.isSafeInteger(range.start)||!Number.isSafeInteger(range.end)||range.start<0||range.end<=range.start||range.end>state.sequence.length)throw new Error('Choose one interval in the working construct before creating a sketch.');
 if(!camera||!Array.isArray(camera.quaternion)||camera.quaternion.length!==4||!camera.quaternion.every(Number.isFinite))throw new Error('The current 3D authoring plane is unavailable.');
 return {anchor:{start:range.start,end:range.end},points:sketchPoints(points,shape),shape,style:{color,width:2},plane:{origin:[localXAtCoordinate(state.start+(range.start+range.end)/2,view)*(strand==='-'?-1:1),0,0],quaternion:[...camera.quaternion]}};
}
