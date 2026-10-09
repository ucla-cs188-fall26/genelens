import {declaredSourceVersion} from './local-layer-state.js';

/** Async reference fetches must not reuse an earlier release or scope. */
export function localReferenceRequestIdentities({state,owner,domain,models,fullExons=false}) {
  const sourceVersion=declaredSourceVersion(state);
  return {
    halo:JSON.stringify([owner,domain,state.genome,state.chrom,state.start,state.sequence,sourceVersion]),
    transcript:JSON.stringify({owner,domain,genome:state.genome,chrom:state.chrom,start:state.start,end:state.start+state.reference.length,sourceVersion,models,fullExons})
  };
}

/** Missing immutable reference intervals, not edited working offsets. */
export function transcriptReferenceIntervals(models,state,{fullExons=false,maxSegments=64,maxBases=100000}={}) {
  const intervals=[];
  const start=state.start,end=start+state.reference.length;
  for(const model of models) {
    if(model.chrom&&model.chrom!==state.chrom||model.genome&&model.genome!==state.genome)continue;
    const coding=model.cdsSegments||model.exons.map(exon=>({start:Math.max(exon.start,model.cdsStart),end:Math.min(exon.end,model.cdsEnd)})).filter(segment=>segment.end>segment.start);
    for(const segment of [...(fullExons?model.exons:coding),...(model.stopCodonSegments||[])]) {
      if(!Number.isSafeInteger(segment.start)||!Number.isSafeInteger(segment.end)||segment.start<0||segment.end<segment.start)return {intervals:[],error:'Transcript reference coordinates are invalid.'};
      if(segment.end===segment.start)continue;
      for(const missing of [{start:segment.start,end:Math.min(segment.end,start)},{start:Math.max(segment.start,end),end:segment.end}])if(missing.end>missing.start)intervals.push(missing);
    }
  }
  intervals.sort((a,b)=>a.start-b.start||a.end-b.end);
  const merged=[];
  for(const interval of intervals){const previous=merged.at(-1);if(previous&&interval.start<=previous.end)previous.end=Math.max(previous.end,interval.end);else merged.push({...interval});}
  const totalBases=merged.reduce((sum,interval)=>sum+interval.end-interval.start,0);
  if(merged.length>maxSegments||totalBases>maxBases)return {intervals:[],totalBases,error:`Reference transcript completion exceeds the ${maxSegments}-segment / ${maxBases}-base local limit.`};
  return {intervals:merged,totalBases};
}
