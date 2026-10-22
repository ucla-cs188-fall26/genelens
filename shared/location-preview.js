// Displayed coordinates are 1-based inclusive; suggestions use half-open ranges.
// Only locally known chromosome lengths can validate a preview. Otherwise the
// caller delegates to the source adapter rather than guessing a chromosome size.
function knownLocation(query, chromosomes) {
  const match = String(query).trim().replaceAll(',', '').match(/^(chr[\w]+)(?::(\d+)-(\d+))?$/i);
  if (!match) return null;
  const chromosome = chromosomes.find(item => item.name.toLowerCase() === match[1].toLowerCase());
  if (!chromosome) return null;
  const start = match[2] ? Number(match[2]) - 1 : 0, end = match[3] ? Number(match[3]) : chromosome.size;
  return {chromosome,start,end,valid:!(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>chromosome.size)};
}
// Exposes only the bounds already used for local validation; no guessing or
// service lookup for unknown contigs. locationPreview's null/[] contract stays.
export function locationPreviewIssue(query,chromosomes){
  const location=knownLocation(query,chromosomes);
  return location&&!location.valid?{chrom:location.chromosome.name,...(Number.isSafeInteger(location.chromosome.size)&&location.chromosome.size>0?{size:location.chromosome.size}:{})}:null;
}
export function locationPreview(query, chromosomes) {
  const location=knownLocation(query,chromosomes);
  if(!location)return null;
  if(!location.valid)return [];
  const {chromosome,start,end}=location;
  return [{ name: chromosome.name, chrom: chromosome.name, start, end, source: 'Local coordinate preview', description: 'Genomic coordinates · locally validated preview' }];
}
