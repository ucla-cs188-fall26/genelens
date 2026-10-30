// Browsing identity is deliberately independent of the editable construct.
export function browseLocation(value, workingState) {
  // A current custom construct can have a literal FASTA/source name. This is
  // identity matching against the actual working state, not reference naming.
  const currentCustom = workingState?.genome === 'custom' && value?.genome === 'custom' && typeof workingState.chrom === 'string' && workingState.chrom.length > 0 && value.chrom === workingState.chrom;
  if (!value || !['genome','chrom'].every(key => typeof value[key] === 'string' && (key === 'chrom' && currentCustom || /^[\w.-]{1,80}$/.test(value[key]))) || !Number.isSafeInteger(value.start) || !Number.isSafeInteger(value.end) || value.start < 0 || value.end <= value.start || value.end > 5e9) throw new Error('Invalid browsing location.');
  return { genome: value.genome, chrom: value.chrom, start: value.start, end: value.end };
}
export function browsingState(state) {
  const location = state.browseLocation;
  if (!location || location.genome === state.genome && location.chrom === state.chrom && location.start < state.end && location.end > state.start) return { ...state, browsingReference: false };
  return { ...state, ...location, browsingReference: true, workingLocation: { genome: state.genome, chrom: state.chrom, start: state.start, end: state.end }, sequence: '', reference: '', sequenceRevision: null, source: 'UCSC', tracks: [], selection: null, annotations: state.annotations.filter(annotation => annotation.anchor?.domain === 'reference'), deletedAnnotations: [] };
}
export function enabledTrackIntents(state, assembly) {
  return (state.trackIntents?.length ? state.trackIntents : state.tracks || []).filter(track => state.overlays?.[track.id] !== false && state.overlays?.[track.kind] !== false).map(({ features,vcfDataset, ...track }) => track);
}
