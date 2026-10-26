const declared=value=>typeof value==='string'&&value.length?value.length<=160?value:value.slice(0,160)+`… (160 of ${value.length} characters shown; complete value remains in Advanced JSON)`:'not declared';
const count=value=>Array.isArray(value)?String(value.length):'unavailable';
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)?value:'not declared in SHA-256 format';
/** Bounded read-only declaration review. It never validates, edits or infers DNA. */
export function ancestryInputPresentation(kind,input){
 if(!['ancestry-classifier','ancestry'].includes(kind))return {status:'unavailable',rows:[]};
 if(!input||typeof input!=='object'||Array.isArray(input))return {status:'incomplete',rows:[],reason:'The current input is not a complete object. Original text remains in Advanced JSON.'};
 const rows=[];const add=(label,value)=>rows.push({label,value});
 if(kind==='ancestry-classifier'){
  const ordered=input.encoding==='ordered-dosages';add('Sample declared in current input',declared(input.sample));add('Declared assembly',declared(input.assembly));
  add('Genotype representation',ordered?'Ordered dosages':input.encoding==null||input.encoding==='raw-genotypes'?'Raw genotypes':'Unrecognized encoding; existing classifier QC determines availability');
  add(ordered?'Ordered dosage entries':'Raw genotype entries',count(ordered?input.dosages:input.genotypes));add('Declared model ID',declared(input.model?.id));add('Declared model version',declared(input.model?.version));add('Declared model artifact SHA-256',digest(input.model?.artifactSha256));
  if(ordered){add('Declared marker-order SHA-256',digest(input.markerOrderSha256));add('Declared source-record SHA-256',digest(input.provenance?.sourceRecordsSha256));}
 }else{
  add('Observed marker entries',count(input.variants));add('Reference populations',count(input.populations));add('Sample declared in preparation',declared(input.provenance?.sample));add('Declared panel ID',declared(input.provenance?.panel?.id));add('Declared panel version',declared(input.provenance?.panel?.version));add('Declared panel assembly',declared(input.provenance?.panel?.assembly));add('Declared panel source',declared(input.provenance?.panel?.source));add('Declared marker policy',declared(input.provenance?.panel?.markerPolicy));
 }
 return {status:'review',rows,reason:kind==='ancestry-classifier'?'These are current input declarations, not independent validation. Existing immutable-model, allele, assembly, provenance and call-rate QC still control Run. Classifier confidence is not an ancestry percentage.':'These are current input declarations, not independent validation. Representative pruned markers and reference frequencies remain supplied assumptions. This tool computes relative population likelihoods, not ancestry percentages or admixture.'};
}
