const guide=['targets','candidates'];
const definitions={
 'population-crispr':[...guide,'individuals'],crispr:guide,'minimal-guides':guide,'multiplex-crispr':guide,
 primer:['targets','candidates'], 'multiplex-pcr':['targets','candidates'],codon:['protein','sequence'],assembly:['reads'],haplotype:['reads'],breeding:['parents','target'],knockout:['genes','pathways'],metabolic:['metabolites','reactions','product'],sequencing:['individuals','depths'],'variant-panel':['samples','snps'],regulatory:['nodes','edges','target'],motif:['sequence','pattern'],'ancestry-classifier':['sample','genotypes','assembly'],ancestry:['variants','populations'],
};
const guidance={
 'population-crispr':'Supply the actual cohort compatibility dataset and explicitly review it for these exact guides. Coverage and efficiency objectives remain in Advanced JSON.',
 crispr:'Review guide coverage, budget, spacing and efficiency/off-target penalties in Advanced JSON.',
 'minimal-guides':'Review required target coverage, maximum guide count and spacing in Advanced JSON.',
 'multiplex-crispr':'Review guide conflicts, coverage and interaction penalties in Advanced JSON.',
 primer:'Use the selected-target primer search form or supply candidates. Search parameters and candidate costs/coverage are separate.',
 'multiplex-pcr':'Use the selected-target primer search form or supply candidates. Review pools, tmTolerance and requireAll as pool constraints in Advanced JSON.',
 codon:'Supply a standard protein or an explicit coding DNA interpretation. Review frequencies, GC bounds and avoided motifs in Advanced JSON.',
 assembly:'Import or enter experimental reads; review minimum overlap and required-overlap constraints in Advanced JSON. Open DNA does not supply read evidence.',
 haplotype:'Import or enter partial observed reads; review loci and ploidy in Advanced JSON.',
 breeding:'Supply parental haplotypes and target; review recombination, horizon, seed and objective weights in Advanced JSON.',
 knockout:'Supply genes and pathways; review pathway logic and desired active states in Advanced JSON.',
 metabolic:'Supply metabolites, reactions and product; review stoichiometry and reaction bounds in Advanced JSON.',
 sequencing:'Supply individuals and depth choices; review budget, coverage weights, relatedness and quality assumptions in Advanced JSON.',
 'variant-panel':'Supply samples and SNP genotypes; review costs and linkage conflicts in Advanced JSON.',
 regulatory:'Supply the regulatory network and target; review time steps, transitions and intervention costs in Advanced JSON.',
 motif:'Supply the sequence and pattern. Pattern matching does not establish biological activity or statistical significance.',
 'ancestry-classifier':'Choose an imported sample and prepare the exact declared model. Use the existing marker/QC readiness; categorical confidence is not an ancestry percentage.',
 ancestry:'Supply genotype observations and an explicit reference frequency panel. Use the existing sample/panel QC; biological calibration is a separate requirement.',
};

// Bounded advisory metadata only. It does not validate values or authorize Run.
export function optimizerPreparationPresentation(kind,input){
 const fields=definitions[kind];
 if(!fields)return {status:'unavailable',rows:[],guidance:'Choose a registered optimizer mode.'};
 const object=input!==null&&typeof input==='object'&&!Array.isArray(input);
 return {status:object?'review':'incomplete',rows:fields.map(key=>{
   const value=object?input[key]:undefined;
   return {key,status:!object||!Object.hasOwn(input,key)?'omitted':Array.isArray(value)?value.length?'present array':'empty array':value===null?'null':typeof value==='string'&&!value.length?'empty string':'present'};
 }),guidance:guidance[kind],scope:'Presence is not validation. Omitted values may use existing solver defaults or alternate inputs; review the actual input and server feedback. No data or defaults are added by this checklist.'};
}
