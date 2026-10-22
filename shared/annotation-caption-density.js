const intersects=(a,b)=>a.left<b.left+b.width&&a.left+a.width>b.left&&a.top<b.top+b.height&&a.top+a.height>b.top;
/** Screen-space presentation only. No source records or coordinates are changed. */
export function planAnnotationCaptions(candidates,{bounds,limit,obstacles=[]}){
 const admitted=[],rectangles=[],occupied=[...obstacles];
 const cap=Number.isSafeInteger(limit)&&limit>=0?Math.min(50,limit):0;
 for(const candidate of candidates.slice(0,50)){
  if(admitted.length>=cap)break;
  const {id,x,y,z,width,height}=candidate;
  if(![x,y,z,width,height].every(Number.isFinite)||z< -1||z>1||width<=0||height<=0)continue;
  const rect={left:x-width/2-3,top:y-height/2-3,width:width+6,height:height+6};
  if(rect.left<bounds.left||rect.top<bounds.top||rect.left+rect.width>bounds.right||rect.top+rect.height>bounds.bottom||occupied.some(other=>intersects(rect,other)))continue;
  admitted.push(id);rectangles.push({id,...rect});occupied.push(rect);
 }
 return {ids:admitted,rectangles};
}
