/** Project each spliced segment independently. Never use a genomic envelope as
 * an amplicon: intervening introns and unmapped insertions are not template DNA.
 * project coordinates are working offsets; reference coordinates are absolute. */
export function projectTranscriptPrimer(candidate,template,{domain='project',expectedSource}={}){
  const unavailable=reason=>({status:'unresolved',reason,segments:[],parts:{}});
  if(!['project','reference'].includes(domain)||candidate?.coordinateDomain!=='transcript'||template?.status!=='ready'||!Array.isArray(template.templateBaseMap)||!['+','-'].includes(template.strand))return unavailable('A ready mapped transcript template and explicit display domain are required.');
  if(expectedSource&&['genome','chrom','revision'].some(key=>expectedSource[key]!==template.source?.[key]))return unavailable('Transcript template provenance no longer matches the displayed source.');
  const step=template.strand==='-'?-1:1,parts={},segments=[];
  for(const part of ['forward','reverse','amplicon']){
    const interval=candidate[part];if(!interval||!Number.isInteger(interval.start)||!Number.isInteger(interval.end)||interval.start<0||interval.end>template.templateBaseMap.length||interval.end<=interval.start)return unavailable('Primer template interval is outside its mapped sequence.');
    const grouped=[];let omittedBases=0,last=null;
    for(let index=interval.start;index<interval.end;index++){
      const base=template.templateBaseMap[index],coordinate=domain==='project'?base.working:base.source;
      if(!Number.isInteger(coordinate)||coordinate<0){omittedBases++;last=null;continue;}
      if(last&&last.exonIndex===base.exonIndex&&coordinate===last.previous+step){last.start=Math.min(last.start,coordinate);last.end=Math.max(last.end,coordinate+1);last.templateEnd=index+1;last.previous=coordinate;}
      else{last={start:coordinate,end:coordinate+1,templateStart:index,templateEnd:index+1,exonIndex:base.exonIndex,previous:coordinate};grouped.push(last);}
    }
    const strand=part==='reverse'?(template.strand==='+'?'-':'+'):template.strand;
    const mapped=grouped.map(({previous,...segment},index)=>({...segment,id:`${candidate.id}:${part}:segment:${index}`,candidateId:candidate.id,part,name:part==='amplicon'?'Spliced amplicon segment':`${part==='forward'?'Forward':'Reverse'} primer segment`,strand,coordinateDomain:domain,genome:template.source.genome,chrom:template.source.chrom,revision:template.source.revision,anchor:domain==='reference'?{domain:'reference',kind:'interval',assembly:template.source.genome,contig:template.source.chrom,start:segment.start,end:segment.end}:undefined,workingRange:domain==='project'?{start:segment.start,end:segment.end}:undefined,templateInterval:{start:segment.templateStart,end:segment.templateEnd}}));
    parts[part]={segments:mapped,omittedBases,totalBases:interval.end-interval.start,complete:omittedBases===0};segments.push(...mapped);
  }
  return {status:segments.length?'ready':'unavailable',domain,segments,parts,candidateId:candidate.id,transcriptId:template.transcriptId,selectionPolicy:'Select one mapped segment; no continuous range spans an intron or an unmapped template base.'};
}
