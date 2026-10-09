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

export function sequenceBase(coordinate, project, reference) {
  const local = Math.floor(coordinate - project.start);
  if (local >= 0 && local < project.sequence.length) return project.sequence[local];
  return reference?.sequence?.[Math.floor(coordinate - reference.start)] || 'N';
}

/** Bounded reference excerpt for the genomic viewport, never an editable target. */
export function referenceExcerpt(reference, view, limit = 200) {
  if(!reference?.sequence || !Number.isFinite(view.center) || !Number.isFinite(view.span))return null;
  const count=Math.max(1,Math.min(limit,Math.ceil(view.span)));
  const start=Math.max(reference.start,Math.floor(view.center-count/2));
  const end=Math.min(reference.start+reference.sequence.length,start+count);
  if(end<=start || view.center<reference.start || view.center>=reference.start+reference.sequence.length)return null;
  return {start,end,sequence:reference.sequence.slice(start-reference.start,end-reference.start),excerpt:view.span>limit};
}
