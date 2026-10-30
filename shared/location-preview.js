// Displayed coordinates are 1-based inclusive; suggestions use half-open ranges.
// Known reference lengths or the actual custom working interval bound a preview.
// Names alone never establish an assembly, gene index or sequence provenance.
function knownLocation(query, chromosomes, state) {
  const text = String(query).trim();
  let known = chromosomes, lower = 0;
  if (state?.genome === 'custom' && typeof state.sequence === 'string') {
    const end = state.start + state.sequence.length;
    if (typeof state.chrom !== 'string' || !Number.isSafeInteger(state.start) || state.start < 0 || !Number.isSafeInteger(end)) return null;
    lower = state.start;
    known = [{name:state.chrom,size:end}];
  }
  if (!Array.isArray(known)) return null;
  const find = name => known.find(item => typeof item?.name === 'string' && item.name.toLowerCase() === name.toLowerCase());
  // Match a known literal name before parsing a trailing coordinate suffix.
  // In particular, commas in a contig name are not numeric separators.
  let chromosome = find(text), coordinates = null;
  if (!chromosome) {
    coordinates = text.match(/^(.*):([0-9,]+)-([0-9,]+)$/);
    if (!coordinates) return null;
    chromosome = find(coordinates[1]);
    if (!chromosome) return null;
  }
  const start = coordinates ? Number(coordinates[2].replaceAll(',', '')) - 1 : lower;
  const end = coordinates ? Number(coordinates[3].replaceAll(',', '')) : chromosome.size;
  return {chromosome,start,end,lower,valid:!(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<lower||end<=start||end>chromosome.size)};
}
// Preserve the original null/[] sentinel contract and missing-size predicate.
export function locationPreviewIssue(query,chromosomes,state){
  const location=knownLocation(query,chromosomes,state);
  return location&&!location.valid?{chrom:location.chromosome.name,...(Number.isSafeInteger(location.chromosome.size)&&location.chromosome.size>location.lower?{size:location.chromosome.size}:{}),...(location.lower>0?{start:location.lower}:{})}:null;
}
export function locationPreview(query, chromosomes, state) {
  const location=knownLocation(query,chromosomes,state);
  if(!location)return null;
  if(!location.valid)return [];
  const {chromosome,start,end}=location;
  return [{ name: chromosome.name, chrom: chromosome.name, start, end, source: 'Local coordinate preview', description: state?.genome==='custom'?'Working construct coordinates · locally validated preview':'Genomic coordinates · locally validated preview' }];
}
