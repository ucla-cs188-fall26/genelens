/** Capture on deliberate export; do not infer query identity from retrieved evidence. */
export function structureCorrespondenceExport({record, coordinateMap, mapping, evidence = null, context = null, workspaceId = null}) {
  return structuredClone({
    entryId:record?.entryId ?? null,
    record:record ?? null,
    coordinateMap:coordinateMap ?? null,
    mapping:mapping ?? null,
    evidence,
    queryContext:context,
    queryWorkspaceId:typeof workspaceId === 'string' && workspaceId.length ? workspaceId : null,
    queryIdentityStatus:context?.origin ? 'recorded-query-context' : 'unavailable',
    provenanceRoles:{
      queryContext:'Current query transcript/CDS interpretation used to compute this correspondence; not the structure retrieval origin.',
      evidence:'Immutable retrieved evidence and its original workspace/source identity; not substituted for missing current query provenance.',
    },
    coordinateConventions:{
      residueIndex:'One-based query protein residue index; targetIndex, when present, is one-based target protein residue index.',
      working:'Zero-based base offset in the query working construct; null means no working-construct position is available (for example external reference context).',
      source:'Zero-based genomic reference base position in the query context assembly/contig; null means no mapped source position (for example inserted DNA).',
      identity:'Stable base identity retained verbatim; null or absent is unavailable, never inferred.',
      transcriptIntervals:'Zero-based half-open genomic intervals in the retained transcript interpretation.',
      structure:'Coordinate-map label/auth chain, sequence and insertion-code identifiers retain their original structure-file conventions; missing coordinates are distinct from unavailable correspondence.',
      missingContext:'Null queryContext or missing origin means query genomic provenance is unavailable; evidence.origin must not be used as a fallback.',
    },
  });
}
