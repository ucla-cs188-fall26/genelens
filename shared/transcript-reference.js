import {declaredSourceVersion} from './local-layer-state.js';
import {transcriptSelectionKey} from './transcript-selection.js';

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

const dependencyPlans=new WeakMap();
// Scheduling partitions only. This never grants reference coverage authority or
// changes the original all-model scientific interval/cap calculation.
export function transcriptDependencyPlan(models,state,{fullExons=false,selectedModelKey}={}){
 const original=transcriptReferenceIntervals(models,state,{fullExons});
 let selectionStatus=selectedModelKey==null||selectedModelKey===''?'none':'unavailable',reason=selectionStatus==='unavailable'?'The requested transcript identity is unavailable or ambiguous.':null,chosen=[];
 if(selectionStatus!=='none'&&typeof selectedModelKey==='string'){
  const matches=models.filter(model=>transcriptSelectionKey(model)===selectedModelKey);
  const model=matches.length===1?matches[0]:null;
  if(model&&typeof model.id==='string'&&model.id&&model.genome===state.genome&&model.chrom===state.chrom&&['+','-'].includes(model.strand)){
   const selected=transcriptReferenceIntervals([model],state,{fullExons});
   if(!selected.error){chosen=selected.intervals;selectionStatus='selected';reason=null;}
  }
 }
 const parts=[];
 if(!original.error)for(const interval of original.intervals){
  const cuts=[...new Set([interval.start,interval.end,...chosen.flatMap(part=>[Math.max(interval.start,part.start),Math.min(interval.end,part.end)]).filter(value=>value>interval.start&&value<interval.end)])].sort((a,b)=>a-b);
  for(let index=0;index<cuts.length-1;index++){
   const start=cuts[index],end=cuts[index+1],context=chosen.some(part=>part.start<=start&&part.end>=end)?'transcript-tool':null,last=parts.at(-1);
   if(last&&last.end===start&&last.context===context)last.end=end;else parts.push({start,end,context});
  }
 }
 if(parts.length>192)throw RangeError('Reference dependency partition exceeds its proven transport bound.');
 const intervals=Object.freeze(original.intervals.map(value=>Object.freeze({...value}))),frozenParts=Object.freeze(parts.map(value=>Object.freeze(value)));
 const plan=Object.freeze({...original,intervals,parts:frozenParts,acquisitionOrder:Object.freeze([...frozenParts.filter(part=>part.context),...frozenParts.filter(part=>!part.context)]),selectionStatus,reason});
 dependencyPlans.set(plan,{genome:state.genome,chrom:state.chrom});return plan;
}

export function reconstructTranscriptDependencySegments(plan,segments){
 const source=dependencyPlans.get(plan);if(!source||plan.error||!Array.isArray(segments)||segments.length!==plan.parts.length)throw Error('Exact complete dependency partition required.');
 const remaining=new Map(plan.parts.map(part=>[`${part.start}:${part.end}`,part])),received=new Map();
 for(const segment of segments){
  const key=`${segment?.start}:${segment?.end}`,part=remaining.get(key);
  if(!part||segment.genome!==source.genome||segment.chrom!==source.chrom||typeof segment.sequence!=='string'||segment.sequence.length!==part.end-part.start)throw Error('Reference dependency partition identity or sequence mismatch.');
  remaining.delete(key);received.set(key,segment.sequence);
 }
 if(remaining.size)throw Error('Reference dependency partition is incomplete.');
 return plan.intervals.map(interval=>({genome:source.genome,chrom:source.chrom,start:interval.start,end:interval.end,sequence:plan.parts.filter(part=>part.start>=interval.start&&part.end<=interval.end).map(part=>received.get(`${part.start}:${part.end}`)).join('')}));
}
