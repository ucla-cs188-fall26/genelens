import {reviseSequence} from './coordinate-model.js';
import {localConsequences} from './automatic-analysis.js';

/** Adapter for explicitly normalized imported variants, not a VCF parser.
 * start is zero-based reference coordinate. genotype.alleles are REF=0/ALT=1+
 * indexes. Only a declared sample + phaseSet + phased allele slot composes rows.
 * No inferred phasing, phenotype, source replacement, or document mutation. */
export function importedVariantConsequences(state,transcripts,variants,{maxInterpretations=200}={}){
  if(!state||typeof state.reference!=='string'||state.reference.length>100000||/[^ACGTRYSWKMBDHVN]/i.test(state.reference)||!Number.isSafeInteger(state.start)||state.start<0||typeof state.genome!=='string'||typeof state.chrom!=='string')throw new Error('Variant consequences require a bounded pinned reference sequence and explicit reference locus.');
  if(!Array.isArray(variants)||variants.length>100||!Array.isArray(transcripts)||transcripts.length>50||!Number.isInteger(maxInterpretations)||maxInterpretations<1||maxInterpretations>200)throw new Error('Variant preview supports at most100 variants,50 transcripts and200 interpretations.');
  const groups=new Map(),unresolved=[],blockedPhaseGroups=new Set();
  const phaseKey=(variant,g,slot)=>JSON.stringify(['phased',g.phaseSource||variant.sourceVersion||'declared-normalized-source',g.sample,String(g.phaseSet),g.alleles.length,slot]);
  for(const [index,variant] of variants.entries()){
    if(!variant||typeof variant!=='object'){unresolved.push({variantId:`variant-${index}`,status:'unresolved',reason:'Variant record is missing.'});continue;}
    const id=variant.id||`variant-${index}`,g=variant.genotype,offset=variant.start-state.start;
    const invalid=variant.genome!==state.genome||variant.chrom!==state.chrom?'Variant reference locus differs from baseline.':!Number.isInteger(variant.start)||typeof variant.reference!=='string'||!/^[ACGT]+$/i.test(variant.reference)||!Array.isArray(variant.alternates)||variant.alternates.some(alt=>typeof alt!=='string'||!/^[ACGT]*$/i.test(alt))?'Unsupported or symbolic allele geometry.':offset<0||offset+variant.reference.length>state.reference.length?'Variant lies outside the pinned baseline.':state.reference.slice(offset,offset+variant.reference.length).toUpperCase()!==variant.reference.toUpperCase()?'Reference allele mismatch; baseline is not rewritten.':!Array.isArray(g?.alleles)||!g.alleles.length||g.alleles.length>8||g.alleles.some(allele=>!Number.isInteger(allele)||allele<0||allele>variant.alternates.length)?'Genotype allele indexes are missing or unresolved.':null;
    const phaseKnown=g?.phased===true&&typeof g.sample==='string'&&g.sample.length>0&&g.phaseSet!==undefined&&g.phaseSet!==null&&String(g.phaseSet).length>0;
    if(invalid){unresolved.push({variantId:id,status:'unresolved',reason:invalid});if(phaseKnown&&Array.isArray(g.alleles))g.alleles.forEach((_,slot)=>blockedPhaseGroups.add(phaseKey(variant,g,slot)));continue;}
    for(const [slot,allele] of g.alleles.entries()){
      if(!phaseKnown&&g.alleles.indexOf(allele)!==slot)continue;
      const key=phaseKnown?phaseKey(variant,g,slot):JSON.stringify(['unphased',index,allele]);
      const group=groups.get(key)||{id:key,phase:{status:phaseKnown?'explicitly-phased':'separate-unphased-alternative',sample:g.sample||null,phaseSet:phaseKnown?String(g.phaseSet):null,haplotypeSlot:phaseKnown?slot:null},alleles:[]};
      group.alleles.push({variantId:id,start:offset,end:offset+variant.reference.length,sequence:allele===0?variant.reference.toUpperCase():variant.alternates[allele-1].toUpperCase(),alleleIndex:allele});groups.set(key,group);
    }
  }
  const interpretations=[];
  for(const group of [...groups.values()].slice(0,maxInterpretations)){
    if(blockedPhaseGroups.has(group.id)){interpretations.push({...group,status:'unresolved',reason:'Another allele in this declared phase set is unresolved; a partial haplotype is not substituted.'});continue;}
    const edits=group.alleles.filter(allele=>allele.alleleIndex!==0).sort((a,b)=>a.start-b.start);
    if(state.reference.length+edits.reduce((sum,edit)=>sum+edit.sequence.length-(edit.end-edit.start),0)>100000){interpretations.push({...group,status:'unresolved',reason:'Constructed interpretation exceeds the 100 kb local sequence limit.'});continue;}
    if(edits.some((edit,i)=>i&&edit.start<edits[i-1].end)){interpretations.push({...group,status:'unresolved',reason:'Overlapping alleles cannot be composed without an explicit normalized joint allele.'});continue;}
    let draft={...state,sequence:state.reference,sequenceRevision:null,draftMappingUnknown:false};
    for(const [index,edit] of edits.slice().reverse().entries()){const revision=reviseSequence(draft,edit,`variant-interpretation:${group.id}:${index}`);draft={...draft,sequence:draft.sequence.slice(0,edit.start)+edit.sequence+draft.sequence.slice(edit.end),sequenceRevision:revision};}
    interpretations.push({...group,status:'evaluated',source:{genome:state.genome,chrom:state.chrom,start:state.start,baseline:'immutable loaded reference',constructRevision:state.sequenceRevision?.id||'initial'},transcripts:transcripts.map(transcript=>({transcriptId:transcript.id,transcriptVersion:transcript.version,geneticCode:transcript.geneticCode,readingFramePhase:transcript.phasePolicy||transcript.cdsSegments?.map(segment=>segment.phase)||'declared transcript model',consequences:localConsequences(draft,transcript)}))});
  }
  return {status:'ready',interpretations,unresolved,totalInterpretations:groups.size,capped:groups.size>maxInterpretations,baseline:'immutable loaded reference; existing working edits are NOT combined with imported alternatives',interpretation:'Annotation-based possible consequences, not measured function. Haplotype phase is independent of CDS reading-frame phase.'};
}
