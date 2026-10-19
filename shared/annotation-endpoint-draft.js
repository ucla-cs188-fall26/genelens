export function endpointBaseline(annotation,state){
 const reference=annotation.anchor?.domain==='reference';
 return {domain:reference?'reference':'project',assembly:annotation.anchor?.assembly??state.genome,contig:annotation.anchor?.contig??state.chrom,start:annotation.start,end:annotation.end,sequenceRevision:reference?null:state.sequenceRevision?.id??'initial'};
}
export const sameEndpointBaseline=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function readEndpointDraft(value){
 if(value===null)return {status:'absent'};
 if(value?.version===1&&typeof value.first==='string'&&typeof value.last==='string'&&value.first.length<=100&&value.last.length<=100&&value.baseline&&['project','reference'].includes(value.baseline.domain)&&typeof value.baseline.assembly==='string'&&typeof value.baseline.contig==='string'&&Number.isSafeInteger(value.baseline.start)&&Number.isSafeInteger(value.baseline.end)&&value.baseline.start>=0&&value.baseline.end>value.baseline.start&&(value.baseline.sequenceRevision===null||typeof value.baseline.sequenceRevision==='string'))return {status:'known',record:value};
 return {status:'unknown',raw:JSON.stringify(value,null,2)};
}
export function endpointDraft(first,last,baseline){return {version:1,first,last,baseline};}
