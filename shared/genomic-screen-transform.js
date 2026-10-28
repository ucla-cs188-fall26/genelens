/** Presentation only: canonical intervals remain increasing on either displayed strand. */
export function genomicScreenTransform({view,strand='+',left=144,right=980}){
 const min=view.center-view.span/2,max=view.center+view.span/2,reverse=strand==='-',width=right-left;
 const x=coordinate=>left+(reverse?(max-coordinate):(coordinate-min))/view.span*width;
 const coordinateAt=pixel=>reverse?max-(pixel-left)/width*view.span:min+(pixel-left)/width*view.span;
 const interval=(start,end)=>{const a=x(Math.max(min,start)),b=x(Math.min(max,end)),low=Math.max(left,Math.min(a,b)),high=Math.min(right,Math.max(a,b));return {x:low,width:Math.max(0,high-low)};};
 const arrow=sourceStrand=>['+','-'].includes(sourceStrand)?((sourceStrand==='-')!==reverse?'\u2190':'\u2192'):null;
 return {x,coordinateAt,interval,arrow,reverse,min,max};
}
