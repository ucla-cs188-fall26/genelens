import {reverseComplement,dna} from './model.js';
import {translateCodon} from './local-orfs.js';
import {declaredSourceVersion} from './local-layer-state.js';
import {transcriptContext} from './transcript-consequences.js';
import {verifiedPopulationSource} from './population-source.js';

const sameDNA=(a,b)=>{try{return dna(a)===b;}catch{return false;}};
export function optimizationExecutionContext(state){return {genome:state.genome,chrom:state.chrom,start:state.start,sequence:state.sequence,reference:state.reference??state.sequence,sequenceRevision:structuredClone(state.sequenceRevision??null),sourceVersion:declaredSourceVersion(state),draftMappingUnknown:!!state.draftMappingUnknown,source:state.source};}
function sourceIdentity(state){return {assembly:state.genome,contig:state.chrom,start:state.start,sequence:state.sequence,reference:state.reference??state.sequence,sourceVersion:declaredSourceVersion(state),revision:state.sequenceRevision?.id??'initial'};}

/** Persist actual interpreted CDS evidence, not a guessed protein/genomic link. */
export function declaredCodonSourceContext(context,state){
 if(!state||context?.status!=='ready'||context.incompleteCodon||!context.transcript||!Array.isArray(context.residues)||context.residues.length>33334)return null;
 const origin=context.origin;
 if(!origin||origin.genome!==state.genome||origin.chrom!==state.chrom||origin.start!==state.start||origin.revision!==(state.sequenceRevision?.id??'initial'))return null;
 const model={...structuredClone(context.transcript),genome:context.transcript.genome??state.genome,chrom:context.transcript.chrom??state.chrom},flanks=new Map();
 for(const residue of context.residues)for(const base of residue.bases||[]){
  if(base.working!==null)continue;
  if(base.provenance!=='reference-derived'||!Number.isSafeInteger(base.source)||base.source<0||typeof base.base!=='string'||!/^[ACGT]$/.test(base.base))return null;
  if(!(context.referenceSegments||[]).some(segment=>segment.genome===state.genome&&segment.chrom===state.chrom&&Number.isSafeInteger(segment.start)&&Number.isSafeInteger(segment.end)&&segment.start<=base.source&&base.source<segment.end))return null;
  const letter=model.strand==='-'?reverseComplement(base.base):base.base;
  if(flanks.has(base.source)&&flanks.get(base.source)!==letter)return null;
  flanks.set(base.source,letter);
 }
 const referenceSegments=[];
 for(const [position,base] of [...flanks].sort((a,b)=>a[0]-b[0])){
  const previous=referenceSegments.at(-1);
  if(previous?.end===position){previous.end++;previous.sequence+=base;}
  else referenceSegments.push({genome:state.genome,chrom:state.chrom,start:position,end:position+1,sequence:base,sourceVersion:declaredSourceVersion(state),provenance:'pinned reference-derived CDS bases from interpreted transcript'});
 }
 if(referenceSegments.length>64||flanks.size>100000)return null;
 const evidence={schema:'biolens-codon-source/1',source:sourceIdentity(state),transcript:structuredClone(model),referenceSegments};
 return verifiedCodonSource({sequence:context.cds,protein:context.protein,geneticCode:model.geneticCode??1,codonSourceContext:evidence},state)?evidence:null;
}

export function verifiedCodonSource(input,state){
 try{
 const evidence=input?.codonSourceContext;
 if(!evidence){
  if(!sameDNA(input?.sequence,state?.sequence)||state.sequence.length%3||/[^ACGT]/.test(state.sequence)||(input.geneticCode??input.translationTable??1)!==1)return false;
  const protein=Array.from({length:state.sequence.length/3},(_,index)=>translateCodon(state.sequence.slice(index*3,index*3+3),1)).join('');
  return !input.protein||input.protein===protein;
 }
 if(evidence.schema!=='biolens-codon-source/1'||!state||typeof state.sequence!=='string'||!evidence.source||!evidence.transcript||!Array.isArray(evidence.referenceSegments)||evidence.referenceSegments.length>64)return false;
 const current=sourceIdentity(state),source=evidence.source;
 if(['assembly','contig','start','sequence','sourceVersion','revision'].some(key=>source[key]!==current[key]))return false;
 if(typeof source.reference!=='string'||source.reference.length>100000||/[^ACGTRYSWKMBDHVN]/.test(source.reference)||state.reference!==undefined&&source.reference!==state.reference)return false;
 const revisionReference=state.sequenceRevision?.reference;
 if(revisionReference&&(!Number.isSafeInteger(revisionReference.length)||source.reference.length!==revisionReference.length))return false;
 const model=evidence.transcript;
 if((input.geneticCode??input.translationTable??1)!==(model.geneticCode??1))return false;
 if(model.genome!==state.genome||model.chrom!==state.chrom||!['+','-'].includes(model.strand)||!Array.isArray(model.exons)||!model.exons.length||model.exons.length>1000)return false;
 if(model.exons.some((exon,index)=>!exon||!Number.isSafeInteger(exon.start)||!Number.isSafeInteger(exon.end)||exon.start<0||exon.end<=exon.start||index>0&&model.exons[index-1].end>exon.start))return false;
 if(model.cdsSegments!==undefined&&(!Array.isArray(model.cdsSegments)||!model.cdsSegments.length||model.cdsSegments.length>1000||model.cdsSegments.some(segment=>!segment||segment.phase!==undefined&&(!Number.isInteger(segment.phase)||segment.phase<0||segment.phase>2))))return false;
 const intervals=model.cdsSegments||model.exons.map(exon=>({start:Math.max(exon.start,model.cdsStart),end:Math.min(exon.end,model.cdsEnd)})).filter(interval=>interval.end>interval.start);
 if(!Array.isArray(intervals)||!intervals.length||intervals.length>1000||intervals.some((interval,index)=>!Number.isSafeInteger(interval.start)||!Number.isSafeInteger(interval.end)||interval.start<0||interval.end<=interval.start||index>0&&intervals[index-1].end>interval.start))return false;
 let bases=0,lastEnd=-1;
 for(const segment of evidence.referenceSegments){
  if(!segment||segment.genome!==state.genome||segment.chrom!==state.chrom||segment.sourceVersion!==current.sourceVersion||!Number.isSafeInteger(segment.start)||!Number.isSafeInteger(segment.end)||segment.start<0||segment.start<lastEnd||segment.end<=segment.start||typeof segment.sequence!=='string'||segment.sequence.length!==segment.end-segment.start||/[^ACGT]/.test(segment.sequence))return false;
  if(segment.start<state.start+source.reference.length&&segment.end>state.start)return false;
  bases+=segment.sequence.length;if(bases>100000)return false;lastEnd=segment.end;
 }
 try{
  const interpreted=transcriptContext({...state,reference:source.reference,analysisReferenceSegments:evidence.referenceSegments},model);
  return interpreted.status==='ready'&&!interpreted.incompleteCodon&&sameDNA(input.sequence,interpreted.cds)&&typeof input.protein==='string'&&input.protein===interpreted.protein;
 }catch{return false;}
 }catch{return false;}
}

/** Scientific input ownership is independent of current target/inspection UI. */
export function verifiedOptimizationSource(kind,input,state){
 if(!state||typeof state.sequence!=='string'||!state.sequence.length)return false;
 if(kind==='population-crispr')return verifiedPopulationSource(input,state);
 if(kind==='motif')return sameDNA(input?.sequence,state.sequence);
 if(['primer','multiplex-pcr'].includes(kind)){
  if(!sameDNA(input?.sequence,state.sequence))return false;
  if(input.candidates===undefined)return true;
  if(!Array.isArray(input.candidates)||!input.candidates.length)return false;
  return input.candidates.every(pair=>{
   if(!pair||!Number.isSafeInteger(pair.start)||!Number.isSafeInteger(pair.end)||pair.start<0||pair.end>state.sequence.length||pair.end<=pair.start)return false;
   try{const forward=dna(pair.forward),reverse=dna(pair.reverse),forwardEnd=pair.start+forward.length,reverseStart=pair.end-reverse.length;return forwardEnd<=reverseStart&&state.sequence.slice(pair.start,forwardEnd)===forward&&reverseComplement(state.sequence.slice(reverseStart,pair.end))===reverse;}catch{return false;}
  });
 }
 if(kind==='codon')return verifiedCodonSource(input,state);
 if(!['crispr','minimal-guides','multiplex-crispr'].includes(kind)||!Array.isArray(input?.candidates)||!input.candidates.length)return false;
 return input.candidates.every(guide=>{
  if(guide?.chrom!==state.chrom||!Number.isSafeInteger(guide.position)||!['+','-'].includes(guide.strand)||!/^[ACGT]{20}$/i.test(guide.sequence||'')||!/^[ACGT]GG$/i.test(guide.pam||''))return false;
  const offset=guide.position-state.start;if(offset<0||offset+23>state.sequence.length)return false;
  const site=state.sequence.slice(offset,offset+23),oriented=guide.strand==='-'?reverseComplement(site):site;
  return oriented.toUpperCase()===(guide.sequence+guide.pam).toUpperCase();
 });
}
