/** Original Automatic selection mapping. Preserve every original item field and
 * the exact original result.source pointer; this mapping itself grants no source
 * identity, allocation admission, applicability or current-selection authority. */
export function automaticFeatureSelection(item,kind,{state,domain,result}){
 return {...item,kind,name:item.name||item.id,start:state.start+item.start,end:state.start+item.end,genome:state.genome,chrom:state.chrom,localAnalysis:true,domain,workingRange:domain==='project'?{start:item.start,end:item.end}:undefined,anchor:domain==='reference'?{domain:'reference',kind:'interval',assembly:state.genome,contig:state.chrom,start:state.start+item.start,end:state.start+item.end}:undefined,provenance:{engine:result.engine,source:result.source}};
}
