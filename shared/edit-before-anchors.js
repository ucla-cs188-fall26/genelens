import {createAnchor,sequenceRevision} from './coordinate-model.js';
import {JOURNAL_LIMITS} from './recovery-journal-limits.js';

const unavailable=reason=>Object.freeze({status:'unavailable',reason});
const text=value=>typeof value==='string'&&value.length>0;
function freeze(value){
  if(value&&typeof value==='object'){
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

/** Capture presentation evidence BEFORE the exact splice. This does not prove
 * canonical ownership, persistence, or that a local identity exists in a scene. */
export function captureEditBeforeAnchors({beforeState,beforeSequence,beforeRevision,splice,strand,affinity}={}){
  try{
    if(typeof beforeSequence!=='string'||beforeSequence.length>100000
      ||!/^[ACGTRYSWKMBDHVN]*$/.test(beforeSequence)
      ||beforeState?.sequence!==beforeSequence||!text(beforeRevision)
      ||!beforeState.sequenceRevision||beforeState.sequenceRevision.id!==beforeRevision)
      return unavailable('The exact before-splice working revision is unavailable.');
    if(!text(beforeState.genome)||!text(beforeState.chrom)
      ||!Number.isSafeInteger(beforeState.start)||beforeState.start<0
      ||!['+','-'].includes(strand)||affinity!==undefined&&!['left','right'].includes(affinity))
      return unavailable('The exact before-splice source, strand or affinity is unavailable.');
    if(!splice||!Number.isSafeInteger(splice.start)||!Number.isSafeInteger(splice.end)
      ||splice.start<0||splice.end<splice.start||splice.end>beforeSequence.length
      ||typeof splice.sequence!=='string'||!/^[ACGTRYSWKMBDHVN]*$/.test(splice.sequence)
      ||beforeSequence.length+splice.sequence.length-(splice.end-splice.start)>100000
      ||splice.start===splice.end&&!splice.sequence.length)
      return unavailable('The exact before-splice target is unavailable.');

    const revision=sequenceRevision(beforeState);
    if(!Array.isArray(revision.segments))return unavailable('Before-splice identities are unavailable.');
    let length=0;
    const seen=new Map();
    const segments=[];
    for(let index=0;index<revision.segments.length;index++){
      if(!Object.hasOwn(revision.segments,index))return unavailable('Before-splice identities are incomplete.');
      const segment=revision.segments[index];
      if(!segment||!text(segment.id)||!Number.isSafeInteger(segment.offset)||segment.offset<0
        ||!Number.isSafeInteger(segment.length)||segment.length<=0
        ||!Number.isSafeInteger(segment.offset+segment.length)
        ||segment.referenceStart!=null&&(!Number.isSafeInteger(segment.referenceStart)||segment.referenceStart<0)
        ||segment.orientation!==undefined&&!['+','-'].includes(segment.orientation))
        return unavailable('Before-splice identities are malformed.');
      const ranges=seen.get(segment.id)||[];
      const end=segment.offset+segment.length;
      ranges.push({start:segment.offset,end});seen.set(segment.id,ranges);
      segments.push({id:segment.id,offset:segment.offset,length:segment.length,
        referenceStart:segment.referenceStart??null,orientation:segment.orientation??'+'});
      length+=segment.length;
      if(!Number.isSafeInteger(length)||length>beforeSequence.length)
        return unavailable('Before-splice identity coverage is invalid.');
    }
    if(length!==beforeSequence.length)return unavailable('Before-splice identity coverage is incomplete.');
    for(const ranges of seen.values()){
      ranges.sort((a,b)=>a.start-b.start);
      for(let index=1;index<ranges.length;index++)
        if(ranges[index].start<ranges[index-1].end)
          return unavailable('Before-splice identities are ambiguous.');
    }
    const anchorState={genome:beforeState.genome,chrom:beforeState.chrom,start:beforeState.start,
      sequence:beforeSequence,sequenceRevision:{id:beforeRevision,segments}};
    const chosenAffinity=affinity??(splice.start===0?'right':'left');
    const boundary=createAnchor(anchorState,{kind:'boundary',boundary:splice.start,strand,affinity:chosenAffinity});
    if(!(chosenAffinity==='right'?boundary.rightNeighbor:boundary.leftNeighbor))
      return unavailable('The chosen before-splice boundary has no stable neighbor.');
    const removedTarget=splice.end>splice.start
      ?createAnchor(anchorState,{start:splice.start,end:splice.end,strand}):null;
    const result={status:'available',schema:'biolens-edit-before-anchors/1',revision:beforeRevision,removedTarget,boundary};
    const encoded=JSON.stringify(result);
    if(new TextEncoder().encode(encoded).length>JOURNAL_LIMITS.bytes)
      return unavailable('Before-splice anchor evidence exceeds the existing recovery metadata budget.');
    // Detach nested segments from the producer revision before freezing them.
    return freeze(JSON.parse(encoded));
  }catch{
    return unavailable('Exact before-splice identity evidence could not be captured.');
  }
}
