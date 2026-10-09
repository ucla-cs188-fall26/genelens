// Displayed coordinates are 1-based inclusive; suggestions use half-open ranges.
// Only locally known chromosome lengths can validate a preview. Otherwise the
// caller delegates to the source adapter rather than guessing a chromosome size.
export function locationPreview(query, chromosomes) {
  const match = String(query).trim().replaceAll(',', '').match(/^(chr[\w]+)(?::(\d+)-(\d+))?$/i);
  if (!match) return null;
  const chromosome = chromosomes.find(item => item.name.toLowerCase() === match[1].toLowerCase());
  if (!chromosome) return null;
  const start = match[2] ? Number(match[2]) - 1 : 0, end = match[3] ? Number(match[3]) : chromosome.size;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end > chromosome.size) return [];
  return [{ name: chromosome.name, chrom: chromosome.name, start, end, source: 'Local coordinate preview', description: 'Genomic coordinates · locally validated preview' }];
}
