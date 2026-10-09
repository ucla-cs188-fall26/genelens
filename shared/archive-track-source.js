// A context window describes where a snapshot was displayed/stored, not inferred
// source coverage. Mixed record identities never inherit that window as scope.
export function archiveTrackSource(track, context, origin) {
  const text = value => typeof value === 'string' && value.length ? value : null;
  const scope = track.scope;
  const declaredAssembly = text(track.assembly) || text(track.genome) || text(scope?.assembly) || text(scope?.genome);
  const declaredContig = text(track.contig) || text(track.chrom) || text(scope?.contig) || text(scope?.chrom);
  const assemblies = new Set(), contigs = new Set();
  const features = track.features == null ? [] : Array.isArray(track.features) ? track.features : typeof track.features === 'object' ? [track.features] : [];
  let malformed = (track.features != null && !Array.isArray(track.features) && typeof track.features !== 'object') ||
    (scope != null && (typeof scope !== 'object' || Array.isArray(scope)));
  for (const feature of features) {
    if (!feature || typeof feature !== 'object' || Array.isArray(feature)) { malformed=true; continue; }
    for (const value of [feature.anchor?.assembly,feature.assembly,feature.genome].map(text).filter(Boolean)) assemblies.add(value);
    for (const value of [feature.anchor?.contig,feature.contig,feature.chrom,feature.details?.chrom].map(text).filter(Boolean)) contigs.add(value);
  }
  const mixed = assemblies.size > 1 || contigs.size > 1;
  const recordAssembly = assemblies.size === 1 ? [...assemblies][0] : null;
  const recordContig = contigs.size === 1 ? [...contigs][0] : null;
  const assembly = declaredAssembly || recordAssembly || (assemblies.size > 1 || (declaredContig || recordContig) && (declaredContig || recordContig) !== context?.chrom ? null : text(context?.genome));
  const contig = declaredContig || recordContig || (contigs.size > 1 || (declaredAssembly || recordAssembly) && (declaredAssembly || recordAssembly) !== context?.genome ? null : text(context?.chrom));
  const declarationConflict = [track.assembly,track.genome,scope?.assembly,scope?.genome].map(text).filter(Boolean).some(value=>value!==assembly) || [track.contig,track.chrom,scope?.contig,scope?.chrom].map(text).filter(Boolean).some(value=>value!==contig);
  const conflict = declarationConflict || [...assemblies].some(value => value !== assembly) || [...contigs].some(value => value !== contig);
  const compatible = !malformed && !mixed && !conflict && assembly && contig && assembly === context?.genome && contig === context?.chrom;
  const contextInterval = compatible && Number.isSafeInteger(context?.start) && Number.isSafeInteger(context?.end) && context.start >= 0 && context.end >= context.start ? {start:context.start,end:context.end} : null;
  return {
    id:track.id ?? null, catalogId:track.catalogId??null, sourceTrack:track.sourceTrack??null, origin, source:track.source ?? null,
    version:track.sourceVersion ?? track.compatibility?.sourceVersion ?? 'not supplied',
    assembly, contig, interval:scope ?? contextInterval,
    intervalBasis:scope != null ? conflict || mixed || malformed ? 'declared-scope-with-unresolved-identity' : 'declared-track-scope' : contextInterval ? 'owner-context-window-not-source-coverage' : 'unknown',
    identityStatus:malformed ? 'malformed-record-identities' : mixed || conflict ? 'mixed-or-conflicting-record-identities' : declaredAssembly || declaredContig || assemblies.size || contigs.size ? 'declared-record-or-track-identity' : 'owner-context-only',
    status:track.status ?? 'unknown', completeness:track.completeness ?? null, truncated:track.truncated ?? null,
    resolver:track.url || track.sourceUrl || (assembly && /ucsc/i.test(String(track.source || track.compatibility?.adapter || '')) ? `https://genome.ucsc.edu/cgi-bin/hgTracks?db=${encodeURIComponent(assembly)}&${encodeURIComponent(track.sourceTrack||track.catalogId||track.id)}=full${track.hubUrl?'&hubUrl='+encodeURIComponent(track.hubUrl):''}` : null),
    availability:'recorded-snapshot-only',
  };
}
