/** Capture only an existing validated map; never synthesize legacy provenance. */
export function captureRunCoordinateMap(state){
 const revision=state?.sequenceRevision,reference=revision?.reference,segments=revision?.segments;
 const unavailable=reason=>({status:'unavailable',reason});
 if(!revision||!reference||!Array.isArray(segments))return unavailable('No declared coordinate map was captured.');
 if(typeof state.sequence!=='string'||state.sequence.length>100000||typeof revision.id!=='string'||!revision.id||revision.schema!=null&&revision.schema!=='biolens-run-coordinate-map/1')return unavailable('Coordinate map schema, revision identity or sequence bound is invalid.');
 if(segments.length>10000)return unavailable('Coordinate map exceeds the 10,000-segment run snapshot bound.');
 if(reference.assembly!==state.genome||reference.contig!==state.chrom||!['reference','project-source'].includes(reference.domain)||!Number.isSafeInteger(reference.start)||reference.start<0||!Number.isSafeInteger(reference.length)||reference.length<0||!Number.isSafeInteger(reference.start+reference.length))return unavailable('Coordinate map source identity is unresolved.');
 if(segments.some(s=>!s||typeof s.id!=='string'||!Number.isSafeInteger(s.offset)||s.offset<0||!Number.isSafeInteger(s.length)||s.length<=0||s.orientation!=='+'||s.referenceStart!=null&&(!Number.isSafeInteger(s.referenceStart)||s.referenceStart<reference.start||s.referenceStart+s.length>reference.start+reference.length))||segments.reduce((n,s)=>n+s.length,0)!==state.sequence.length)return unavailable('Coordinate map geometry is invalid or unsupported.');
 return {schema:'biolens-run-coordinate-map/1',status:'available',id:revision.id,reference:{assembly:reference.assembly,contig:reference.contig,domain:reference.domain,start:reference.start,length:reference.length},segments:segments.map(({id,offset,length,referenceStart,orientation})=>({id,offset,length,referenceStart:referenceStart??null,orientation}))};
}
