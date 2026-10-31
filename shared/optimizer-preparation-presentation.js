const guide=['targets','candidates'];
const definitions={
 'population-crispr':[...guide,'individuals'],crispr:guide,'minimal-guides':guide,'multiplex-crispr':guide,
 primer:['targets','candidates'], 'multiplex-pcr':['targets','candidates'],codon:['protein','sequence'],assembly:['reads'],haplotype:['reads'],breeding:['parents','target'],knockout:['genes','pathways'],metabolic:['metabolites','reactions','product'],sequencing:['individuals','depths'],'variant-panel':['samples','snps'],regulatory:['nodes','edges','target'],motif:['sequence','pattern'],'ancestry-classifier':['sample','genotypes','assembly'],ancestry:['variants','populations'],
};
const guidance={
 'population-crispr':'Supply the actual cohort compatibility dataset and explicitly review it for these exact guides. Use structured coverage, guide controls and supplied candidate-target links; cohort assertions remain in Advanced JSON under original explicit compatibility review.',
 crispr:'Use structured guide constraints, target coverage, supplied candidate scores and original candidate-target links. Review conflicts and new dataset rows in Advanced JSON.',
 'minimal-guides':'Use structured target coverage, maximum guide count, spacing and original candidate-target links. Review conflicts and new dataset rows in Advanced JSON.',
 'multiplex-crispr':'Use structured guide constraints, coverage, supplied scores and original candidate-target links. Review conflicts and shared off-target identities in Advanced JSON.',
 primer:'Use the selected-target primer search form or supply candidates. Search parameters and candidate costs/coverage are separate.',
 'multiplex-pcr':'Use the selected-target primer search form or supply candidates. Pools, melting tolerance and requireAll have structured controls; supplied candidate conflicts/costs remain in Advanced JSON.',
 codon:'Supply a standard protein or an explicit coding DNA interpretation. Use protein/GC, supplied codon preference and exact literal forbidden-string controls. Original standard-code eligibility remains required.',
 assembly:'Import or enter experimental reads, then use oriented-read fields, explicit append/remove and overlap controls. Open DNA does not supply read evidence or infer orientation/error correction.',
 haplotype:'Use observed-read/weight, locus-count and ploidy controls. Paired membership retains complete positional weights; sparse or non-array weight configurations remain in Advanced JSON. Missing alleles are not inferred.',
 breeding:'Use explicit parental haplotypes, initial-parent append/removal, deliberate recombination-map replacement and search controls. Bulk imports remain in Advanced JSON; phased genotypes and recombination are not inferred.',
 knockout:'Use gene-cost, pathway-logic/activity and original pathway/gene membership controls. Add whole genes/pathways in Advanced JSON; supplied Boolean relationships are not experimental validation.',
 metabolic:'Use product, reaction-bound/objective, original stoichiometry and existing linear-constraint controls. Define new metabolites/reactions/constraints in Advanced JSON; supplied coefficients are not measured biological fluxes.',
 sequencing:'Use sample/depth/budget/quality, supplied variant-probability/objective-weight and alias-specific expected-coverage controls. Relatedness and whole dataset rows remain supplied Advanced JSON data; expected observations are not guaranteed outcomes.',
 'variant-panel':'Use marker-cost and explicit sample allele-dosage controls, including marking individual calls missing. Supply sample/marker identities, other genotype encodings and linkage conflicts in Advanced JSON; working DNA does not establish sample genotypes.',
 regulatory:'Use node, edge-weight, time-step and final-target controls. Define network membership and new target nodes in Advanced JSON.',
 motif:'Use explicit sequence and IUPAC-pattern fields. Pattern matching does not establish biological activity or statistical significance.',
 'ancestry-classifier':'Choose an imported sample and prepare the exact declared model. Use the existing marker/QC readiness; categorical confidence is not an ancestry percentage.',
 ancestry:'Supply genotype observations and an explicit reference frequency panel. Use the existing sample/panel QC; biological calibration is a separate requirement.',
};

// Bounded advisory metadata only. It does not validate values or authorize Run.
export function optimizerPreparationPresentation(kind,input){
 const fields=kind==='ancestry-classifier'&&input?.encoding==='ordered-dosages'?['sample','dosages','assembly']:definitions[kind];
 if(!fields)return {status:'unavailable',rows:[],guidance:'Choose a registered optimizer mode.'};
 const object=input!==null&&typeof input==='object'&&!Array.isArray(input);
 return {status:object?'review':'incomplete',rows:fields.map(key=>{
   const value=object?input[key]:undefined;
   return {key,status:!object||!Object.hasOwn(input,key)?'omitted':Array.isArray(value)?value.length?'present array':'empty array':value===null?'null':typeof value==='string'&&!value.length?'empty string':'present'};
 }),guidance:kind==='ancestry-classifier'&&input?.encoding==='ordered-dosages'?'Review the prepared ordered dosages. Exact declared model, marker order, source provenance and existing call-rate QC remain required; categorical confidence is not an ancestry percentage.':guidance[kind],scope:'Presence is not validation. Omitted values may use existing solver defaults or alternate inputs; review the actual input and server feedback. No data or defaults are added by this checklist.'};
}
