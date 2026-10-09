/** Display offsets are in the strand-oriented string; coordinates remain canonical. */
export function editorWindowStart({ center, start = 0, length = 0, strand = '+', size = 200 }) {
  const canonicalCenter = Math.max(0, Math.min(length, Number.isFinite(center) ? center - start : 0));
  const displayCenter = strand === '-' ? length - canonicalCenter : canonicalCenter;
  return Math.max(0, Math.min(Math.max(0, length - size), Math.floor(displayCenter - size / 2)));
}

export function editorWindowBounds({ windowStart, visibleLength, length, start = 0, strand = '+' }) {
  const low = strand === '-' ? length - windowStart - visibleLength : windowStart;
  const high = strand === '-' ? length - windowStart : windowStart + visibleLength;
  return { start: start + low, end: start + high };
}
