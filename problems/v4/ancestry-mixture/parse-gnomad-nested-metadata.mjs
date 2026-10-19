// Pure interpretation of the observed official v3.1.2 sample-metadata schema.
// No network/filesystem/whole-table execution. Source sample IDs are NOT donor
// identity bridges, and these flags are NOT BioLens split/QC eligibility.
const REQUIRED=['s','hgdp_tgp_meta','relatedness_inference','high_quality'];
export function parseGnomadNestedMetadataRow(headers,cells){
  if(!Array.isArray(headers)||!Array.isArray(cells)||headers.length!==cells.length)throw Error('Metadata row/header width mismatch.');
  if(new Set(headers).size!==headers.length)throw Error('Duplicate metadata columns.');
  if(headers.some(name=>/^(GT|AD|PL|GQ|DP|locus|alleles|CHROM|POS)$/i.test(name)))throw Error('Genotype/variant columns are outside metadata scope.');
  for(const name of REQUIRED)if(!headers.includes(name))throw Error(`Missing observed source column ${name}.`);
  const source=Object.fromEntries(headers.map((name,index)=>[name,cells[index]]));
  const jsonObject=(text,name)=>{
    if(typeof text!=='string')throw Error(`${name} must be a source string cell.`);
    if(text==='NA')return null;
    let value;try{value=JSON.parse(text);}catch{throw Error(`${name} is not valid JSON.`);}
    if(value!==null&&(typeof value!=='object'||Array.isArray(value)))throw Error(`${name} must contain a JSON object or null.`);
    return value;
  };
  const optionalString=(value,name)=>{if(value===undefined||value===null)return null;if(typeof value!=='string')throw Error(`${name} must be a string or null.`);return value;};
  const optionalBoolean=(value,name)=>{if(value===undefined||value===null)return null;if(typeof value!=='boolean')throw Error(`${name} must be a JSON boolean or null.`);return value;};
  const meta=jsonObject(source.hgdp_tgp_meta,'hgdp_tgp_meta'),kinship=jsonObject(source.relatedness_inference,'relatedness_inference');
  if(typeof source.s!=='string'||!source.s||source.s==='NA')throw Error('s must identify an explicit source sample.');
  let highQuality=null;
  if(source.high_quality==='true')highQuality=true;
  else if(source.high_quality==='false')highQuality=false;
  else if(source.high_quality!=='NA')throw Error('high_quality must be exactly true, false or NA.');
  const related=optionalBoolean(kinship?.related,'relatedness_inference.related');
  const relatedSamples=kinship?.related_samples??null;
  if(relatedSamples!==null&&!Array.isArray(relatedSamples))throw Error('related_samples must be a JSON array or null.');
  const technicalMetadata=meta?.hgdp_technical_meta??null;
  if(technicalMetadata!==null&&(typeof technicalMetadata!=='object'||Array.isArray(technicalMetadata)))throw Error('hgdp_technical_meta must be a JSON object or null.');
  return {sourceSampleId:source.s,
    project:optionalString(meta?.project,'hgdp_tgp_meta.project'),
    population:optionalString(meta?.population,'hgdp_tgp_meta.population'),
    geneticRegion:optionalString(meta?.genetic_region,'hgdp_tgp_meta.genetic_region'),
    highQuality,related,relatedSamples,technicalMetadata,
    sourceFields:{sample:'s',project:'hgdp_tgp_meta.project',population:'hgdp_tgp_meta.population',geneticRegion:'hgdp_tgp_meta.genetic_region',highQuality:'high_quality',related:'relatedness_inference.related',relatedSamples:'relatedness_inference.related_samples',technicalMetadata:'hgdp_tgp_meta.hgdp_technical_meta'}};
}
