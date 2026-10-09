// Transcript names are not globally unique across annotation sources/releases.
export function transcriptSelectionKey(model) {
  return JSON.stringify([model.genome ?? null, model.chrom ?? null, model.id,
    model.sourceVersion ?? null, model.version ?? null, model.strand,
    model.exons, model.cdsSegments ?? null, model.cdsStart, model.cdsEnd,
    model.geneticCode, model.status ?? null, model.partial ?? false]);
}

export function overlappingTranscripts(models, { genome, chrom, start, end }) {
  const unique = new Map();
  for (const model of models) {
    if (!model || model.genome && model.genome !== genome || model.chrom && model.chrom !== chrom) continue;
    const exons = model.exons || [];
    const lower = model.start ?? Math.min(...exons.map(exon => exon.start));
    const upper = model.end ?? Math.max(...exons.map(exon => exon.end));
    if (!Number.isFinite(lower) || !Number.isFinite(upper) || upper <= start || lower >= end) continue;
    unique.set(transcriptSelectionKey(model), model);
  }
  return [...unique.values()];
}
