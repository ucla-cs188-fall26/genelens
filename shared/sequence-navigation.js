import {readReferenceSequenceCoverage} from './reference-sequence-store.js';
/** Sequence scenes map one visible genomic window to 22 world units. */
export function genomicPan(worldX, span, strand = '+') {
  return worldX * span / 22 * (strand === '-' ? -1 : 1);
}

export function referenceTile(center, span, chromosomeSize = 1e12) {
  if (!Number.isFinite(center) || !Number.isFinite(span) || span <= 0 || span > 100000) return null;
  const size = Math.min(100000, 2 ** Math.ceil(Math.log2(Math.max(512, span * 4))));
  const step = Math.max(1, Math.min(Math.floor(size / 4), Math.floor((size - span) / 2)));
  const start = Math.max(0, Math.min(Math.max(0, chromosomeSize - size),
    Math.floor((center - size / 2) / step) * step));
  return { start, end: Math.min(chromosomeSize, start + size) };
}

/** Validate each immutable sequence input once, not once per displayed base. */
export function createSequenceBaseLookup(project,reference,{actorId}={}){
 const dna=value=>typeof value==='string'&&/^[ACGTRYSWKMBDHVN]*$/i.test(value);
 const working=Number.isSafeInteger(project?.start)&&project.start>=0&&dna(project?.sequence)&&!project.browsingReference;
 const compatible=!!project&&['genome','chrom'].every(key=>typeof project[key]==='string'&&project[key].length&&reference?.[key]===project[key]);
 const declared=compatible&&Number.isSafeInteger(reference.start)&&Number.isSafeInteger(reference.end)&&reference.start>=0&&reference.end>=reference.start;
 const ready=declared&&dna(reference.sequence)&&reference.sequence.length===reference.end-reference.start;
 return coordinate=>{
  if(!Number.isFinite(coordinate))return {status:'unloaded',reason:'No exact coordinate.'};
  const position=Math.floor(coordinate),local=position-project?.start;
  if(working&&local>=0&&local<project.sequence.length)return {status:'ready',base:project.sequence[local].toUpperCase(),domain:'project'};
  if(reference&&Object.hasOwn(reference,'referenceCoverage')){
   const covered=compatible?readReferenceSequenceCoverage(reference.referenceCoverage,{genome:project?.genome,chrom:project?.chrom,actorId}):null;
   if(!covered||reference.start!==covered.snapshot.start||reference.end!==covered.snapshot.end)return {status:'unloaded',reason:'No compatible current coverage authority.'};
   const slice=covered?.snapshot.slices.find(slice=>slice.start<=position&&position<slice.end);
   return slice?{status:'ready',base:slice.sequence[position-slice.start],domain:'reference',isCurrent:covered.isCurrent}:{status:'unloaded',reason:'No current verified reference slice at this coordinate.'};
  }
  if(compatible&&Number.isSafeInteger(reference.chromosomeSize)&&reference.chromosomeSize>=0&&(position<0||position>=reference.chromosomeSize))return {status:'out-of-bounds'};
  if(declared&&position>=reference.start&&position<reference.end){
   if(reference.sequenceStatus==='failed')return {status:'failed',reason:reference.sequenceError||'Sequence request failed.'};
   if(ready)return {status:'ready',base:reference.sequence[position-reference.start].toUpperCase(),domain:'reference'};
  }
  return {status:'unloaded',reason:'Exact sequence is not loaded for this source and coordinate.'};
 };
}
export function lookupSequenceBase(coordinate,project,reference,options){return createSequenceBaseLookup(project,reference,options)(coordinate);}
/** Legacy callers receive a real source base or null, never invented ambiguity. */
export function sequenceBase(coordinate,project,reference,options){return lookupSequenceBase(coordinate,project,reference,options).base??null;}

/** Reference interval authority does not depend on filling missing bases. */
export function referenceCoordinateAvailable(coordinate,project,reference,{actorId}={}){
 if(!Number.isFinite(coordinate)||!['genome','chrom'].every(key=>typeof project?.[key]==='string'&&project[key].length>0)||reference?.start<0||reference?.end<reference?.start)return false;
 if(reference?.genome==='custom'||reference?.genome!==project?.genome||reference?.chrom!==project?.chrom||!Number.isSafeInteger(reference?.start)||!Number.isSafeInteger(reference?.end)||coordinate<reference.start||coordinate>=reference.end)return false;
 if(Object.hasOwn(reference,'referenceCoverage')){const covered=readReferenceSequenceCoverage(reference.referenceCoverage,{genome:project.genome,chrom:project.chrom,actorId});return !!covered&&covered.snapshot.start===reference.start&&covered.snapshot.end===reference.end;}
 return typeof reference.sequence==='string'&&reference.sequence.length===reference.end-reference.start;
}

/** Bounded reference excerpt for the genomic viewport, never an editable target. */
export function referenceExcerpt(reference, view, limit = 200) {
  if(!reference?.sequence || !Number.isFinite(view.center) || !Number.isFinite(view.span))return null;
  // Use the integer base interval within the molecular detail safety cap.
  // This matches detailed instances; intermediate non-detailed views still
  // show sampled geometry rather than one instance for every excerpt base.
  // Wider views retain the original centered, bounded excerpt contract.
  const detailed=view.span>0&&view.span<=180&&view.span<=limit;
  const count=detailed?Math.max(1,Math.ceil(view.center+view.span/2)-Math.ceil(view.center-view.span/2)):Math.max(1,Math.min(limit,Math.ceil(view.span)));
  const start=Math.max(reference.start,detailed?Math.ceil(view.center-view.span/2):Math.floor(view.center-count/2));
  const end=Math.min(reference.start+reference.sequence.length,detailed?Math.ceil(view.center-view.span/2)+count:start+count);
  if(end<=start || view.center<reference.start || view.center>=reference.start+reference.sequence.length)return null;
  return {start,end,sequence:reference.sequence.slice(start-reference.start,end-reference.start),excerpt:view.span>limit};
}
