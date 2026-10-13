import {reverseComplement} from './model.js';
import {declaredSourceVersion} from './local-layer-state.js';
export function populationGuideContext(state){return {assembly:state.genome,contig:state.chrom,start:state.start,sequence:state.sequence,sourceVersion:declaredSourceVersion(state),sequenceRevision:state.sequenceRevision?.id??null};}
export function verifiedPopulationSource(input,state){
 if(input?.provenance?.kind==='synthetic-example'||!state||typeof state.sequence!=='string'||!input?.populationGuideContext||!Array.isArray(input.candidates)||!input.candidates.length)return false;
 const context=input.populationGuideContext;
 if(context.assembly!==state.genome||context.contig!==state.chrom||context.start!==state.start||context.sequence!==state.sequence||(context.sourceVersion??null)!==declaredSourceVersion(state)||(context.sequenceRevision??null)!==(state.sequenceRevision?.id??null))return false;
 return input.candidates.every(guide=>{
  if(guide?.chrom!==state.chrom||!Number.isSafeInteger(guide.position)||!['+','-'].includes(guide.strand)||!/^[ACGT]{20}$/i.test(guide.sequence||'')||!/^[ACGT]GG$/i.test(guide.pam||''))return false;
  const start=guide.position-state.start;if(start<0||start+23>state.sequence.length)return false;
  const segment=state.sequence.slice(start,start+23),oriented=guide.strand==='-'?reverseComplement(segment):segment;
  return oriented.toUpperCase()===(guide.sequence+guide.pam).toUpperCase();
 });
}
