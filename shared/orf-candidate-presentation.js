// Presentation only: retain the scanner's candidate and coordinate semantics.
export function orfCandidateDisclosure(candidate) {
  const frame=[1,2,3].includes(candidate.frame)?candidate.frame:'unavailable';
  const code=Number.isSafeInteger(candidate.geneticCode)?candidate.geneticCode:'unavailable';
  const termination=candidate.uncertainEnd?'uncertain end at ambiguous triplet':
    candidate.circuitLimit?'partial end at circular circuit limit':
    candidate.partial===true?'partial end at supplied sequence boundary':
    candidate.partial===false?'observed in-frame stop':'termination not recorded';
  const strand=candidate.strand==='-'?'reverse strand':candidate.strand==='+'?'forward strand':'strand unavailable';
  return `Frame ${frame} (${strand}) · genetic code ${code} · ${termination}`;
}
