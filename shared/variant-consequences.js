import {reviseSequence} from './coordinate-model.js';
import {localConsequencesWork} from './transcript-consequences.js';

function drain(work){let step;do{step=work.next();}while(!step.done);return step.value;}
function workControl({workQuantum=2048,isCurrent=()=>true}={}){
  if(!Number.isSafeInteger(workQuantum)||workQuantum<1)throw Error('Work quantum must be a positive safe integer.');
  const check=()=>{if(isCurrent()!==true)throw new DOMException('Analysis retired','AbortError');};
  let units=0;
  function* flush(phase){
    if(!units)return;
    check();const receipt={phase,units};units=0;
    yield receipt;check();
  }
  function* tick(phase){if(++units>=workQuantum)yield* flush(phase);}
  check();return {check,tick,flush};
}

/** Collect only explicitly enabled imported evidence; never infer a sample. */
const EMPTY_IMPORTED_VARIANTS=Object.freeze({records:Object.freeze([]),samples:Object.freeze([])});
export function collectImportedVariants(tracks=[],overlays={}) {
  const records=[],declaredSamples=new Set();let compactRecordCount=0,materializedCompactCount=0;
  for(const track of tracks) {
    if(track.enabled===false||track.visible===false||overlays[track.id]===false||overlays[track.kind]===false)continue;
    if(track.vcfDataset){for(const sample of track.vcfDataset.samples)declaredSamples.add(sample);compactRecordCount+=track.vcfDataset.variantCount;}
    for(const feature of track.features||[])for(const record of feature.details?.variantRecords||[]){records.push({...record,sourceTrack:track.id});if(track.vcfDataset)materializedCompactCount++;}
  }
  return records.length||declaredSamples.size?{records,recordCount:records.length-materializedCompactCount+compactRecordCount,samples:[...new Set([...declaredSamples,...records.map(record=>record.genotype?.sample).filter(sample=>typeof sample==='string'&&sample.length)])].sort()}:EMPTY_IMPORTED_VARIANTS;
}

export function prepareVariantRequest(state,records=[],sample='') {
  const selected=records.filter(record=>record.genotype?.sample===sample),locus=selected.filter(record=>record.genome===state.genome&&record.chrom===state.chrom);
  const inside=locus.filter(record=>Number.isInteger(record.start)&&typeof record.reference==='string'&&record.start>=state.start&&record.start+record.reference.length<=state.start+state.reference.length);
  const scope={sample,totalEnabledRecords:records.length,sampleRecords:selected.length,otherLocus:selected.length-locus.length,insideBaseline:inside.length,outsideBaseline:locus.length-inside.length,variantLimit:100,transcriptLimit:50,baseline:{genome:state.genome,chrom:state.chrom,start:state.start,end:state.start+state.reference.length},policy:'All selected-sample records on this locus participate in phase validation, including unavailable baseline members. Other loci are excluded. No phase set is truncated to meet a cap.'};
  const refuse=(reason,capped=false)=>({schema:'biolens-variant-request/1',scope,records:[],reason,capped,omittedForLimit:capped?locus.length:0});
  if(!sample)return refuse('Choose an explicit imported sample; no sample or phasing is inferred.');
  if(!selected.length)return refuse('The selected sample is absent from enabled imported evidence.');
  if(locus.length>100)return refuse('Scope exceeds 100 locus records; no partial phase set was evaluated. Narrow enabled evidence.',true);
  const compact=locus.map(({id,genome,chrom,start,reference,alternates,sourceVersion,sourceTrack,filter,quality,genotype})=>({id,genome,chrom,start,reference,alternates,sourceVersion,sourceTrack,filter,quality,genotype:genotype?{sample:genotype.sample,alleles:genotype.alleles,phased:genotype.phased,phaseSet:genotype.phaseSet,phaseSource:genotype.phaseSource,rawGT:genotype.rawGT,rawPS:genotype.rawPS}:undefined}));
  if(new TextEncoder().encode(JSON.stringify(compact)).length>131072)return refuse('Selected literal alleles or metadata exceed the 128 KiB worker request limit; no partial phase set was evaluated.',true);
  return {schema:'biolens-variant-request/1',scope,records:compact,capped:false};
}

export function scopedVariantConsequences(state,transcripts,records=[],sample='',prepared=null) {
  return drain(scopedVariantConsequencesWork(state,transcripts,records,sample,prepared));
}
export function* scopedVariantConsequencesWork(state,transcripts,records=[],sample='',prepared=null,options={}){
  const work=workControl(options);
  const request=prepared||prepareVariantRequest(state,records,sample),{scope}=request,locus=request.records;
  const unavailable=reason=>({status:'unresolved',reason,scope,interpretations:[],unresolved:[],totalInterpretations:0,capped:!!request.capped,omittedForLimit:request.omittedForLimit||0});
  if(scope.baseline.genome!==state.genome||scope.baseline.chrom!==state.chrom||scope.baseline.start!==state.start||scope.baseline.end!==state.start+state.reference.length)return unavailable('Prepared variant scope no longer matches the reference locus.');
  if(request.reason)return unavailable(request.reason);
  if(transcripts.length>50)return {...unavailable('Scope exceeds 50 transcripts; no partial transcript set was evaluated.'),capped:true};
  if(!transcripts.length)return unavailable('No loaded annotated transcript is available for consequence interpretation.');
  const result=yield* importedVariantConsequencesWork(state,transcripts,locus,{},options);
  work.check();
  return {...result,scope,records:locus.map(({id,sourceVersion,sourceTrack,filter,quality,genotype,start,reference,alternates})=>({id,sourceVersion,sourceTrack,filter,quality,genotype,start,reference,alternates}))};
}

/** Adapter for explicitly normalized imported variants, not a VCF parser.
 * start is zero-based reference coordinate. genotype.alleles are REF=0/ALT=1+
 * indexes. Only a declared sample + phaseSet + phased allele slot composes rows.
 * No inferred phasing, phenotype, source replacement, or document mutation. */
export function importedVariantConsequences(state,transcripts,variants,{maxInterpretations=200}={}){
  return drain(importedVariantConsequencesWork(state,transcripts,variants,{maxInterpretations}));
}
export function* importedVariantConsequencesWork(state,transcripts,variants,{maxInterpretations=200}={},options={}){
  const work=workControl(options);
  if(!state||typeof state.reference!=='string'||state.reference.length>100000||/[^ACGTRYSWKMBDHVN]/i.test(state.reference)||!Number.isSafeInteger(state.start)||state.start<0||typeof state.genome!=='string'||typeof state.chrom!=='string')throw new Error('Variant consequences require a bounded pinned reference sequence and explicit reference locus.');
  if(!Array.isArray(variants)||variants.length>100||!Array.isArray(transcripts)||transcripts.length>50||!Number.isInteger(maxInterpretations)||maxInterpretations<1||maxInterpretations>200)throw new Error('Variant preview supports at most100 variants,50 transcripts and200 interpretations.');
  const groups=new Map(),unresolved=[],blockedPhaseGroups=new Set();
  const phaseKey=(variant,g,slot)=>JSON.stringify(['phased',g.phaseSource||variant.sourceVersion||'declared-normalized-source',g.sample,String(g.phaseSet),g.alleles.length,slot]);
  for(const [index,variant] of variants.entries()){
    yield* work.tick('variant-record');
    if(!variant||typeof variant!=='object'){unresolved.push({variantId:`variant-${index}`,status:'unresolved',reason:'Variant record is missing.'});continue;}
    const id=variant.id||`variant-${index}`,g=variant.genotype,offset=variant.start-state.start;
    const invalid=variant.genome!==state.genome||variant.chrom!==state.chrom?'Variant reference locus differs from baseline.':!Number.isInteger(variant.start)||typeof variant.reference!=='string'||!/^[ACGT]+$/i.test(variant.reference)||!Array.isArray(variant.alternates)||variant.alternates.some(alt=>typeof alt!=='string'||!/^[ACGT]*$/i.test(alt))?'Unsupported or symbolic allele geometry.':offset<0||offset+variant.reference.length>state.reference.length?'Variant lies outside the pinned baseline.':state.reference.slice(offset,offset+variant.reference.length).toUpperCase()!==variant.reference.toUpperCase()?'Reference allele mismatch; baseline is not rewritten.':!Array.isArray(g?.alleles)||!g.alleles.length||g.alleles.length>8||g.alleles.some(allele=>!Number.isInteger(allele)||allele<0||allele>variant.alternates.length)?'Genotype allele indexes are missing or unresolved.':null;
    const phaseKnown=g?.phased===true&&typeof g.sample==='string'&&g.sample.length>0&&g.phaseSet!==undefined&&g.phaseSet!==null&&String(g.phaseSet).length>0;
    if(invalid){
      unresolved.push({variantId:id,status:'unresolved',reason:invalid});
      if(phaseKnown&&Array.isArray(g.alleles))for(let slot=0;slot<g.alleles.length;slot++)if(slot in g.alleles){
        blockedPhaseGroups.add(phaseKey(variant,g,slot));yield* work.tick('variant-blocked-allele');
      }
      continue;
    }
    for(const [slot,allele] of g.alleles.entries()){
      yield* work.tick('variant-allele');
      if(!phaseKnown&&g.alleles.indexOf(allele)!==slot)continue;
      const key=phaseKnown?phaseKey(variant,g,slot):JSON.stringify(['unphased',index,allele]);
      const group=groups.get(key)||{id:key,phase:{status:phaseKnown?'explicitly-phased':'separate-unphased-alternative',sample:g.sample||null,phaseSet:phaseKnown?String(g.phaseSet):null,haplotypeSlot:phaseKnown?slot:null},alleles:[]};
      group.alleles.push({variantId:id,start:offset,end:offset+variant.reference.length,sequence:allele===0?variant.reference.toUpperCase():variant.alternates[allele-1].toUpperCase(),alleleIndex:allele});groups.set(key,group);
    }
  }
  const planned=[...groups.values()].slice(0,maxInterpretations);
  let codingBases=0;
  for(let index=0;index<transcripts.length;index++)if(index in transcripts){
    const transcript=transcripts[index],segments=transcript.cdsSegments||transcript.exons||[];
    let subtotal=0;
    if(!Array.isArray(segments)){
      // Keep the original non-array reduce behavior, including malformed input
      // errors. No new normalization/validation changes scientific admission.
      subtotal=(transcript.cdsSegments||transcript.exons||[]).reduce((n,segment)=>n+Math.max(0,Math.min(segment.end,transcript.cdsEnd)-Math.max(segment.start,transcript.cdsStart)),0);
    }else for(let i=0;i<segments.length;i++)if(i in segments){
      const segment=segments[i];subtotal+=Math.max(0,Math.min(segment.end,transcript.cdsEnd)-Math.max(segment.start,transcript.cdsStart));
      yield* work.tick('variant-workload-segment');
    }
    codingBases+=subtotal;
  }
  let predictedCodingBases=0;
  for(const group of planned){
    let inserted=0;
    for(const allele of group.alleles){inserted+=Math.max(0,allele.sequence.length-(allele.end-allele.start));yield* work.tick('variant-workload-allele');}
    // Preserve the original reduce's floating-point grouping exactly.
    predictedCodingBases=predictedCodingBases+codingBases+transcripts.length*inserted;
    yield* work.tick('variant-workload-group');
  }
  const workload={interpretations:planned.length,transcripts:transcripts.length,predictedCodingBases,referenceBases:planned.length*state.reference.length,maxCodingBases:30000,maxReferenceBases:2000000,maxResultBytes:524288};
  const refused=reason=>({status:'unresolved',reason,interpretations:[],unresolved,totalInterpretations:groups.size,capped:true,omittedForLimit:groups.size,workload,baseline:'immutable loaded reference; no interpretations evaluated or retained for this over-budget request'});
  if(!Number.isFinite(predictedCodingBases)||predictedCodingBases>workload.maxCodingBases||workload.referenceBases>workload.maxReferenceBases)return refused('Aggregate variant/transcript workload exceeds the bounded preview budget; no partial haplotype or partial transcript set was substituted. Narrow enabled evidence or annotations.');
  const compactContext=context=>context?{status:context.status,reason:context.reason,proteinLength:context.protein?.length,...(context.protein?.length<=300?{protein:context.protein}:{}),revision:context.revision}:undefined;
  const compactConsequences=consequences=>{const {current,baseline,annotatedStop,...summary}=consequences;return {...summary,current:compactContext(current),baseline:compactContext(baseline),...(annotatedStop?{annotatedStop:{status:annotatedStop.status,interpretation:annotatedStop.interpretation,current:compactContext(annotatedStop.current),baseline:compactContext(annotatedStop.baseline)}}:{}),mappingPolicy:'Summary only; full CDS/residue/base maps are omitted. Original variant and transcript inputs reproduce this interpretation.'};};
  const interpretations=[];let resultBytes=0;
  for(const group of planned){
    yield* work.tick('variant-group');
    if(blockedPhaseGroups.has(group.id)){interpretations.push({...group,status:'unresolved',reason:'Another allele in this declared phase set is unresolved; a partial haplotype is not substituted.'});continue;}
    const edits=group.alleles.filter(allele=>allele.alleleIndex!==0).sort((a,b)=>a.start-b.start);
    if(state.reference.length+edits.reduce((sum,edit)=>sum+edit.sequence.length-(edit.end-edit.start),0)>100000){interpretations.push({...group,status:'unresolved',reason:'Constructed interpretation exceeds the 100 kb local sequence limit.'});continue;}
    if(edits.some((edit,i)=>i&&edit.start<edits[i-1].end)){interpretations.push({...group,status:'unresolved',reason:'Overlapping alleles cannot be composed without an explicit normalized joint allele.'});continue;}
    let draft={...state,sequence:state.reference,sequenceRevision:null,draftMappingUnknown:false};
    for(const [index,edit] of edits.slice().reverse().entries()){
      const revision=reviseSequence(draft,edit,`variant-interpretation:${group.id}:${index}`);
      draft={...draft,sequence:draft.sequence.slice(0,edit.start)+edit.sequence+draft.sequence.slice(edit.end),sequenceRevision:revision};
      yield* work.tick('variant-edit');
      // Native revision/string operations remain atomic. Yield their completed
      // work before starting another edit, even below the maximum quantum.
      yield* work.flush('variant-edit');
    }
    const interpretation={...group,status:'evaluated',source:{genome:state.genome,chrom:state.chrom,start:state.start,baseline:'immutable loaded reference',interpretationRevision:draft.sequenceRevision?.id||'reference-initial'},transcripts:new Array(transcripts.length)};
    for(let index=0;index<transcripts.length;index++)if(index in transcripts){
      const transcript=transcripts[index];
      const identity={transcriptId:transcript.id,transcriptVersion:transcript.version,geneticCode:transcript.geneticCode,readingFramePhase:transcript.phasePolicy||transcript.cdsSegments?.map(segment=>segment.phase)||'declared transcript model'};
      identity.consequences=compactConsequences(yield* localConsequencesWork(draft,transcript,options));
      interpretation.transcripts[index]=identity;
      yield* work.tick('variant-transcript');
      // Many individually short transcript helpers must not accumulate into
      // one uninterruptible task merely because each is below its own quantum.
      yield* work.flush('variant-transcript');
    }
    resultBytes+=new TextEncoder().encode(JSON.stringify(interpretation)).length;
    yield* work.tick('variant-bytes');
    if(resultBytes>workload.maxResultBytes)return refused('Variant result exceeds the 512 KiB summary budget; all interpretations are withheld rather than presenting an incomplete haplotype/transcript set.');
    interpretations.push(interpretation);
  }
  if(new TextEncoder().encode(JSON.stringify({interpretations,unresolved})).length>workload.maxResultBytes)return refused('Variant result exceeds the 512 KiB summary budget; all interpretations are withheld rather than presenting incomplete results.');
  work.check();
  return {status:'ready',workload,interpretations,unresolved,totalInterpretations:groups.size,capped:groups.size>maxInterpretations,baseline:'immutable loaded reference; existing working edits are NOT combined with imported alternatives',interpretation:'Annotation-based possible consequences, not measured function. Haplotype phase is independent of CDS reading-frame phase.'};
}
