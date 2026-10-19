/** Exact document payload shared by claim hashing and the App action callback. */
export function locusSketchAnnotationPayload(payload,strand){
 return {kind:'locus-sketch',start:payload.anchor.start,end:payload.anchor.end,label:'Locus sketch',strand,color:payload.style.color,points:payload.points,plane:payload.plane,style:payload.style};
}
