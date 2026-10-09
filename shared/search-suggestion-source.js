// A missing provider is unknown, not inferred from a gene name or description.
export function searchSuggestionSource(suggestion) {
  const text = value => typeof value === 'string' ? value.trim() : '';
  const source = text(suggestion?.source), track = text(suggestion?.track);
  return [source, track && track !== source ? track : ''].filter(Boolean).join(' · ') || 'Source unspecified';
}
