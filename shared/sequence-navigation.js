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
export function createSequenceBaseLookup(project,reference){
 const dna=value=>typeof value==='string'&&/^[ACGTRYSWKMBDHVN]*$/i.test(value);
 const working=Number.isSafeInteger(project?.start)&&project.start>=0&&dna(project?.sequence)&&!project.browsingReference;
 const compatible=!!project&&['genome','chrom'].every(key=>typeof project[key]==='string'&&project[key].length&&reference?.[key]===project[key]);
 const declared=compatible&&Number.isSafeInteger(reference.start)&&Number.isSafeInteger(reference.end)&&reference.start>=0&&reference.end>=reference.start;
 const ready=declared&&dna(reference.sequence)&&reference.sequence.length===reference.end-reference.start;
 return coordinate=>{
  if(!Number.isFinite(coordinate))return {status:'unloaded',reason:'No exact coordinate.'};
  const position=Math.floor(coordinate),local=position-project?.start;
  if(working&&local>=0&&local<project.sequence.length)return {status:'ready',base:project.sequence[local].toUpperCase(),domain:'project'};
  if(compatible&&Number.isSafeInteger(reference.chromosomeSize)&&reference.chromosomeSize>=0&&(position<0||position>=reference.chromosomeSize))return {status:'out-of-bounds'};
  if(declared&&position>=reference.start&&position<reference.end){
   if(reference.sequenceStatus==='failed')return {status:'failed',reason:reference.sequenceError||'Sequence request failed.'};
   if(ready)return {status:'ready',base:reference.sequence[position-reference.start].toUpperCase(),domain:'reference'};
  }
  return {status:'unloaded',reason:'Exact sequence is not loaded for this source and coordinate.'};
 };
}
export function lookupSequenceBase(coordinate,project,reference){return createSequenceBaseLookup(project,reference)(coordinate);}
/** Legacy callers receive a real source base or null, never invented ambiguity. */
export function sequenceBase(coordinate,project,reference){return lookupSequenceBase(coordinate,project,reference).base??null;}

/** Bounded reference excerpt for the genomic viewport, never an editable target. */
export function referenceExcerpt(reference, view, limit = 200) {
  if(!reference?.sequence || !Number.isFinite(view.center) || !Number.isFinite(view.span))return null;
  const count=Math.max(1,Math.min(limit,Math.ceil(view.span)));
  const start=Math.max(reference.start,Math.floor(view.center-count/2));
  const end=Math.min(reference.start+reference.sequence.length,start+count);
  if(end<=start || view.center<reference.start || view.center>=reference.start+reference.sequence.length)return null;
  return {start,end,sequence:reference.sequence.slice(start-reference.start,end-reference.start),excerpt:view.span>limit};
}
