const descriptor=value=>value&&typeof value==='object'&&typeof value.name==='string'&&value.name.length>0&&Number.isSafeInteger(value.size)&&value.size>0;
export function validChromosomeMetadata(records){return Array.isArray(records)&&records.every(descriptor)&&new Set(records.map(record=>record.name)).size===records.length;}
/** Reference sizes require matching assembly provenance; custom DNA is local. */
export function matchingChromosomeMetadata(state,records,assembly){
 if(state.genome==='custom')return state.sequence?.length?[{name:state.chrom,size:state.sequence.length}]:[];
 return assembly===state.genome&&validChromosomeMetadata(records)?records:[];
}
export function ownsChromosomeDescriptor(record,scope,assembly,token){return !!token&&scope?.token===token&&scope.assembly===assembly&&scope.records?.includes(record)===true&&descriptor(record);}
