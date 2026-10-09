/** Canonical project coordinates are zero-based half-open; reference coordinates never change. */
export const IUPAC_COMPLEMENT = { A:'T', T:'A', C:'G', G:'C', R:'Y', Y:'R', S:'S', W:'W', K:'M', M:'K', B:'V', V:'B', D:'H', H:'D', N:'N' };
export function displayedEdit(sequence, { start, end = start, sequence: input, strand = '+' }) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > sequence.length || !['+','-'].includes(strand)) throw new Error('Invalid displayed edit target.');
  if (typeof input !== 'string' || /[^ACGTRYSWKMBDHVN]/i.test(input)) throw new Error('Use IUPAC DNA symbols; U and alignment gaps are not DNA input.');
  const text = input.toUpperCase();
  const replacement = strand === '-' ? [...text].reverse().map(base => IUPAC_COMPLEMENT[base]).join('') : text;
  return { payload: { start, end, sequence: replacement }, caret: strand === '-' ? start : start + text.length };
}
export function sequenceRevision(state, id = 'initial') {
  return state.sequenceRevision || { id, parentId: null, reference: { assembly: state.genome, contig: state.chrom, domain: state.genome === 'custom' ? 'project-source' : 'reference', start: state.start, length: state.reference?.length ?? state.sequence.length }, segments: state.sequence.length ? [{ id: `${id}:source`, offset: 0, length: state.sequence.length, referenceStart: state.start, orientation: '+' }] : [] };
}
export function sliceSegments(segments, start, end) {
  let position = 0;
  return segments.flatMap(segment => {
    const left = Math.max(start, position), right = Math.min(end, position + segment.length), delta = left - position;
    position += segment.length;
    return right > left ? [{ ...segment, offset: segment.offset + delta, length: right - left, referenceStart: segment.referenceStart == null ? null : segment.referenceStart + delta }] : [];
  });
}
export function reviseSequence(state, edit, id) {
  const old = sequenceRevision(state), removed = edit.end - edit.start;
  if (edit.restoreSegments && (!Array.isArray(edit.restoreSegments) || edit.restoreSegments.some(segment => !segment || typeof segment.id !== 'string' || !Number.isSafeInteger(segment.offset) || segment.offset < 0 || !Number.isSafeInteger(segment.length) || segment.length <= 0 || segment.referenceStart != null && (!Number.isSafeInteger(segment.referenceStart) || segment.referenceStart < 0)) || edit.restoreSegments.reduce((sum, segment) => sum + segment.length, 0) !== edit.sequence.length)) throw new Error('Invalid inverse sequence segments.');
  const middle = edit.restoreSegments || (removed === edit.sequence.length ? sliceSegments(old.segments, edit.start, edit.end) : edit.sequence.length ? [{ id: `${id}:insert`, offset: 0, length: edit.sequence.length, referenceStart: null, orientation: '+' }] : []);
  return { ...old, id, parentId: old.id, workingCopy: true, segments: [...sliceSegments(old.segments, 0, edit.start), ...middle, ...sliceSegments(old.segments, edit.end, state.sequence.length)], edit: { ...edit, removed: state.sequence.slice(edit.start, edit.end) } };
}
export function stableNeighbor(revision, index) {
  if (index < 0) return null;
  let position = 0;
  for (const segment of revision.segments) {
    if (index < position + segment.length) return { segmentId: segment.id, offset: segment.offset + index - position };
    position += segment.length;
  }
  return null;
}
export function createAnchor(state, target = {}) {
  if (target.strand !== undefined && !['+','-'].includes(target.strand) || target.assembly !== undefined && target.assembly !== state.genome || target.contig !== undefined && target.contig !== state.chrom || target.domain !== undefined && target.domain !== 'project') throw new Error('Annotation target does not match this sequence identity.');
  const boundary = target.boundary ?? target.start, kind = target.kind === 'boundary' ? 'boundary' : 'interval';
  const start = kind === 'boundary' ? boundary : target.start, end = kind === 'boundary' ? boundary : target.end;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > state.sequence.length || (kind === 'interval' && end === start)) throw new Error('Choose an exact loaded sequence target.');
  const revision = sequenceRevision(state);
  return { kind, domain: 'project', assembly: state.genome, contig: state.chrom, revision: revision.id, strand: target.strand === '-' ? '-' : '+', start, end, ...(kind === 'boundary' ? { boundary } : {}), affinity: target.affinity === 'right' ? 'right' : 'left', segments: sliceSegments(revision.segments, start, end), leftNeighbor: stableNeighbor(revision, start - 1), rightNeighbor: stableNeighbor(revision, kind === 'boundary' ? start : end) };
}
export function mapAnnotation(annotation, state, edit, revision) {
  const anchor = annotation.anchor || createAnchor(state, annotation), { start: a, end: b } = anchor, { start: x, end: y, sequence } = edit;
  const length = sequence.length, delta = length - (y - x), equal = x !== y && length === y - x;
  let start = a, end = b, deleted = false, changed = false;
  if (anchor.kind === 'boundary') {
    const attached = anchor.affinity === 'right' ? a : a - 1;
    deleted = !equal && x <= attached && attached < y;
    changed = x <= attached && attached < y;
    if (x === y && x === a) start = anchor.affinity === 'right' ? a + length : a;
    else start = a >= y ? a + delta : a > x ? x : a;
    end = start;
  } else if (equal) changed = a < y && b > x;
  else if (x === y) {
    start = a >= x ? a + length : a;
    end = b > x ? b + length : b;
    changed = a < x && x < b;
  } else {
    deleted = a >= x && b <= y;
    changed = a < y && b > x;
    start = a >= y ? a + delta : a >= x ? x + length : a;
    end = b >= y ? b + delta : b > x ? x : b;
    if (deleted) start = end = x;
  }
  const next = { ...anchor, start, end, revision: revision.id, ...(anchor.kind === 'boundary' ? { boundary: start } : {}) };
  // The original stable identities remain available even for deleted targets.
  next.sourceAnchor = anchor.sourceAnchor || { ...anchor };
  if (!deleted) next.segments = sliceSegments(revision.segments, start, end).filter(segment => equal || x === y || segment.id !== `${revision.id}:insert`);
  return { ...annotation, start, end, anchor: next, mappingStatus: deleted ? 'deleted-target' : changed ? equal ? 'sequence-changed' : 'partially-mapped' : annotation.mappingStatus || 'mapped' };
}
export function projectReferenceInterval(revision, start, end) {
  let position = 0;
  return revision.segments.flatMap(segment => {
    const projectStart = position;
    position += segment.length;
    if (segment.referenceStart == null) return [];
    const a = Math.max(start, segment.referenceStart), b = Math.min(end, segment.referenceStart + segment.length);
    return b > a ? [{ start: projectStart + a - segment.referenceStart, end: projectStart + b - segment.referenceStart, referenceStart: a, referenceEnd: b, segmentId: segment.id }] : [];
  });
}
