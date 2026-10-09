/** Display categories inferred from common UCSC names, never an exclusion rule. */
export function referenceSequenceCategory(name) {
  if (/_alt$/i.test(name)) return 'alternate';
  if (/^(chr)?Un(?:_|$)/i.test(name)) return 'unplaced';
  if (/_random$/i.test(name)) return 'unlocalized';
  if (/^chr(?:\d+|X|Y|M|MT)$/i.test(name)) return 'chromosome';
  return 'other';
}

export function referenceSequenceCatalog(entries) {
  return Object.entries(entries || {})
    .filter(([name, size]) => name && Number.isSafeInteger(size) && size > 0)
    .map(([name, size]) => ({name, size, category: referenceSequenceCategory(name)}))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}));
}

export function filterReferenceSequences(sequences, query = '', category = 'all') {
  const text = query.trim().toLowerCase();
  return sequences.filter(sequence => (category === 'all' || (sequence.category || referenceSequenceCategory(sequence.name)) === category)
    && sequence.name.toLowerCase().includes(text));
}
