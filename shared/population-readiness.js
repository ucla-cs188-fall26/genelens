import {canonicalInput} from './analysis-run.js';
import {eligibleCoverGuide} from './guide-eligibility.js';

export function populationGuideIdentity(guide){
 if(!guide||typeof guide!=='object')return null;
 return {id:guide.id,sequence:guide.sequence??null,pam:guide.pam??null,strand:guide.strand??null,position:guide.position??null,chrom:guide.chrom??null};
}
export function populationCompatibilityReview(input,context=null){
 return canonicalInput({context,declaredGuideContext:input?.populationGuideContext??null,guides:(Array.isArray(input?.candidates)?input.candidates:[]).map(guide=>({...populationGuideIdentity(guide),compatibleIndividuals:guide?.compatibleIndividuals??null})),individuals:(Array.isArray(input?.individuals)?input.individuals:[]).map(person=>({id:person?.id,compatibility:person?.compatibility??null,sequence:person?.sequence??null,chrom:person?.chrom??null,start:person?.start??null}))});
}
export function populationCompatibilityReadiness(input,review=null,context=null){
 if(!Array.isArray(input?.candidates)||!input.candidates.length)return {ready:false,reason:'Prepare or supply guide candidates before running population CRISPR.'};
 if(!Array.isArray(input.individuals)||!input.individuals.length)return {ready:false,reason:'Supply a declared cohort before running population CRISPR.'};
 if(input.candidates.some(guide=>!guide||typeof guide!=='object')||input.individuals.some(person=>!person||typeof person!=='object'))return {ready:false,reason:'Guide candidates and individuals must be structured records.'};
 if(!Number.isFinite(input.minEfficiency??0.5))return {ready:false,reason:'Minimum efficiency must be a finite number.'};
 let maps=false,candidates;try{candidates=input.candidates.filter(guide=>eligibleCoverGuide(guide,input,'population-crispr'));}catch(error){return {ready:false,reason:error.message};}
 for(const guide of candidates){
  if(!Number.isFinite(guide.efficiency))continue; // compatibility() returns false before inspecting cohort data.
  for(const person of input.individuals){
   if(Array.isArray(guide.compatibleIndividuals)||typeof person.compatibility?.[guide.id]==='boolean'){maps=true;continue;}
   if(typeof person.sequence!=='string')return {ready:false,reason:'Cohort compatibility is incomplete for the current guides. Supply per-individual sequences or complete compatibility data; old guide IDs are not remapped.'};
  }
 }
 if(maps&&review!==populationCompatibilityReview(input,context))return {ready:false,reason:'Compatibility maps require explicit review for these exact guide identities. Guide IDs alone do not identify a sequence, PAM or locus.'};
 return {ready:true,reason:maps?'Compatibility maps explicitly reviewed for the current guide identities; supplied assertions are not measured validation.':'Per-individual sequences will be evaluated against the current guide sequence, strand, PAM and locus.'};
}
export function editedPopulationReview(previous,next,review,{imported=false,context=null}={}){
 // Only a complete explicit dataset import reviews all assertions. A partial
 // map edit cannot bless other stale associations; use the explicit review UI.
 if(imported)return populationCompatibilityReview(next,context);
 return review;
}
export function syntheticPopulationExample(input){
 return {...structuredClone(input),provenance:{kind:'synthetic-example',source:'BioLens declared synthetic population-CRISPR example',limitations:'Simulated compatibility and candidate scores; no genomic placement or measured efficacy.'}};
}
export const isSyntheticPopulation=input=>input?.provenance?.kind==='synthetic-example';
