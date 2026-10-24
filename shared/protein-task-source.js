const text=value=>typeof value==='string'&&value.trim()?value.trim():typeof value==='number'&&Number.isFinite(value)?String(value):null;
const identity=value=>{
 const locus=[text(value?.genome),text(value?.chrom)].filter(Boolean).join(' / ')||'location unavailable';
 return `${locus}; source: ${text(value?.source)||'unavailable'}; version: ${text(value?.sourceVersion)||'unavailable'}`;
};

// Presentation only: declared linkage and metadata, never sequence equality,
// scientific eligibility, transport authority or reconstructed job provenance.
export function proteinTaskSourceSummary({task,historical=false,accession,accessionLinked,verifiedAccession=false,accessionProvenance,mainType,sequenceLinked,translationStatus,translationIdentity,workingIdentity,hasSequence=false}={}){
 if(historical)return `Replay-local ${task==='predict'?(text(mainType)||'input')+' ':''}preparation; not recorded job input. Original input source is not inferred.`;
 if(task==='existing'){
  if(!text(accession))return 'Existing structure lookup · No accession specified.';
  if(accessionLinked===true&&verifiedAccession===true)return `Existing structure lookup · Source-declared linked accession ${text(accession)}; source: ${text(accessionProvenance?.source)||'unavailable'}; version: ${text(accessionProvenance?.version)||'unavailable'}.`;
  if(accessionLinked===false)return 'Existing structure lookup · User-entered accession; no linked source identity is claimed.';
  return 'Existing structure lookup · Accession source unavailable; no verified linked identity is claimed.';
 }
 if(task==='similarity')return `Local protein query · ${hasSequence?'Origin not recorded.':'No sequence specified; origin not recorded.'} Similarity is not confirmed identity or function.`;
 if(task==='predict'){
  if(sequenceLinked===false)return `User-supplied ${text(mainType)||'input'} preparation · Original source not recorded.`;
  if(sequenceLinked===true||sequenceLinked==='dna'){
   if(mainType==='dna')return `Linked working DNA · ${identity(workingIdentity)}.`;
   if(mainType==='protein'&&translationStatus==='ready')return `Linked annotated translation · ${identity(translationIdentity)}.`;
   return 'Linked input interpretation unavailable · A definitive annotated translation is not established.';
  }
  return 'Local input preparation · Source linkage unavailable.';
 }
 return 'Preparation source unavailable.';
}
