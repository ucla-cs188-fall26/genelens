/** The existing optimizer emits Standard-code DNA only; metadata is not conversion. */
export function codonOptimizerEligibility(input){
 if(!input||typeof input!=='object'||Array.isArray(input))return {available:false,reason:'Finish a codon input object before running optimization.'};
 for(const key of ['geneticCode','translationTable'])if(Object.hasOwn(input,key)&&input[key]!==1)return {available:false,reason:'Codon optimization supports Standard genetic code (1) only. The supplied interpretation is nonstandard or unresolved; retain it for inspection or use a compatible optimizer.'};
 const transcript=input.codonSourceContext?.transcript;
 if(transcript&&Object.hasOwn(transcript,'geneticCode')&&transcript.geneticCode!==1)return {available:false,reason:'Codon optimization supports Standard genetic code (1) only. The retained transcript interpretation is nonstandard or unresolved.'};
 return {available:true,reason:'This optimizer emits Standard genetic code (1) DNA. Input and biological suitability still require review; running remains explicit.'};
}
export function assertCodonOptimizerEligibility(input){const eligibility=codonOptimizerEligibility(input);if(!eligibility.available)throw Object.assign(Error(eligibility.reason),{status:400});}
