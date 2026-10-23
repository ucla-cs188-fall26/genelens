import {sequenceRevision,IUPAC_COMPLEMENT} from './coordinate-model.js';
function unresolved(reason){return {status:'unresolved',reason,candidates:[]};}
function drain(work){let step;do{step=work.next();}while(!step.done);return step.value;}
function workControl({workQuantum=2048,isCurrent=()=>true}={}){
  if(!Number.isSafeInteger(workQuantum)||workQuantum<1)throw Error('Work quantum must be a positive safe integer.');
  const check=()=>{if(isCurrent()!==true)throw new DOMException('Transcript primer work retired.','AbortError');};
  let units=0,phase;return {check,tick(next){phase=next;if(++units<workQuantum)return null;check();const receipt={phase,units};units=0;return receipt;},finish(){check();return units?{phase,units}:null;}};
}
function* complete(work,control){control.check();const result=yield* work;const receipt=control.finish();if(receipt){yield receipt;control.check();}return result;}
export function assembleTranscriptTemplate(state,transcript){return drain(assembleTranscriptTemplateWork(state,transcript));}
export function* assembleTranscriptTemplateWork(state,transcript,options={}){const control=workControl(options);return yield* complete(assembleWork(state,transcript,control),control);}
function* assembleWork(state,transcript,control){
  if(transcript?.status==='unresolved'||transcript?.exonCompleteness==='coding-segments-only')return unresolved('Full transcript exon geometry is unresolved or contains coding segments only; UTRs cannot be inferred.');
  if(!transcript||!Array.isArray(transcript.exons)||!transcript.exons.length||!['+','-'].includes(transcript.strand))return unresolved('Choose a transcript with explicit exon intervals and strand.');
  if(transcript.chrom&&transcript.chrom!==state.chrom||transcript.genome&&transcript.genome!==state.genome)return unresolved('Transcript and sequence belong to different reference loci.');
  if(state.draftMappingUnknown)return unresolved('Recovered draft mapping is unknown; transcript template cannot be assigned.');
  const exons=transcript.exons.slice().sort((a,b)=>a.start-b.start);
  if(exons.length>1000||exons.some((exon,i)=>!Number.isInteger(exon.start)||!Number.isInteger(exon.end)||exon.end<=exon.start||i&&exon.start<exons[i-1].end)||exons.reduce((sum,exon)=>sum+exon.end-exon.start,0)>100000)return unresolved('Transcript exon geometry is invalid, overlapping, or exceeds the 100 kb template limit.');
  const working=[];let index=0;
  for(const segment of sequenceRevision(state).segments)for(let j=0;j<segment.length;j++){
    working.push({working:index++,source:segment.referenceStart==null?null:segment.referenceStart+j,identity:`${segment.id}:${segment.offset+j}`});
    const receipt=control.tick('template-map');if(receipt){yield receipt;control.check();}
  }
  let previous=null;for(const base of working){base.left=previous;if(base.source!=null)previous=base.source;const receipt=control.tick('template-left');if(receipt){yield receipt;control.check();}}
  let next=null;for(let i=working.length-1;i>=0;i--){working[i].right=next;if(working[i].source!=null)next=working[i].source;const receipt=control.tick('template-right');if(receipt){yield receipt;control.check();}}
  const template=[];
  for(const [exonIndex,exon] of exons.entries()){
    const external=[];
    for(let source=exon.start;source<exon.end;source++){
      let receipt=control.tick('template-external');if(receipt){yield receipt;control.check();}
      if(source<state.start||source>=state.start+state.reference.length){
        let segment;
        for(const candidate of state.analysisReferenceSegments||[]){
          const matches=candidate.genome===state.genome&&candidate.chrom===state.chrom&&candidate.start<=source&&candidate.end>source;
          receipt=control.tick('template-external');if(receipt){yield receipt;control.check();}
          if(matches){segment=candidate;break;}
        }
        const base=segment?.sequence?.[source-segment.start];if(!base)return unresolved('Complete exon/UTR reference flanks are unavailable; a CDS-only template is not substituted.');
        external.push({working:null,source,identity:null,base,exonIndex,provenance:'reference-derived'});
      }
    }
    const local=[];
    for(const base of working){
      if(base.source!=null?base.source>=exon.start&&base.source<exon.end:base.left!=null&&base.right!=null&&base.left>=exon.start&&base.right<exon.end)local.push({...base,base:state.sequence[base.working],exonIndex,provenance:'working'});
      const receipt=control.tick('template-local');if(receipt){yield receipt;control.check();}
    }
    for(const base of external){if(base.source<state.start)template.push(base);const receipt=control.tick('template-combine');if(receipt){yield receipt;control.check();}}
    for(const base of local){template.push(base);const receipt=control.tick('template-combine');if(receipt){yield receipt;control.check();}}
    for(const base of external){if(base.source>=state.start+state.reference.length)template.push(base);const receipt=control.tick('template-combine');if(receipt){yield receipt;control.check();}}
  }
  if(!template.length)return unresolved('No remaining exonic template bases.');
  if(template.length>100000)return unresolved('Edited transcript exceeds the 100 kb template limit.');
  let oriented=template;
  if(transcript.strand==='-'){
    oriented=[];for(let i=template.length-1;i>=0;i--){const base=template[i];oriented.push({...base,base:IUPAC_COMPLEMENT[base.base]||'N'});const receipt=control.tick('template-orient');if(receipt){yield receipt;control.check();}}
  }
  const junctions=[];for(let i=1;i<oriented.length;i++){if(oriented[i].exonIndex!==oriented[i-1].exonIndex)junctions.push(i);const receipt=control.tick('template-junction');if(receipt){yield receipt;control.check();}}
  const letters=[];for(const base of oriented){letters.push(base.base);const receipt=control.tick('template-sequence');if(receipt){yield receipt;control.check();}}
  return {status:'ready',sequence:letters.join(''),templateBaseMap:oriented,junctions,transcriptId:transcript.id,strand:transcript.strand,scope:'Full annotated spliced exons, including UTRs; constructed draft, not measured RNA',source:{genome:state.genome,chrom:state.chrom,revision:state.sequenceRevision?.id||'initial'}};
}
export function transcriptIntervalMapping(template,start,end){return drain(transcriptIntervalMappingWork(template,start,end));}
export function* transcriptIntervalMappingWork(template,start,end,options={}){const control=workControl(options);return yield* complete(mappingWork(template,start,end,control),control);}
function* mappingWork(template,start,end,control){
  const segments=[];
  for(let i=start;i<end;i++){const base=template.templateBaseMap[i],last=segments.at(-1),step=template.strand==='-'?-1:1;
    if(last&&last.exonIndex===base.exonIndex&&base.source!=null&&last.lastSource!=null&&base.source===last.lastSource+step){last.templateEnd=i+1;last.sourceStart=Math.min(last.sourceStart,base.source);last.sourceEnd=Math.max(last.sourceEnd,base.source+1);last.lastSource=base.source;}
    else segments.push({templateStart:i,templateEnd:i+1,exonIndex:base.exonIndex,sourceStart:base.source,sourceEnd:base.source==null?null:base.source+1,lastSource:base.source,working:base.working});
    const receipt=control.tick('primer-mapping');if(receipt){yield receipt;control.check();}
  }
  const mapped=[];for(const {lastSource,...segment}of segments){mapped.push(segment);const receipt=control.tick('primer-mapping');if(receipt){yield receipt;control.check();}}
  const junctions=[];for(const junction of template.junctions){if(junction>start&&junction<end)junctions.push(junction);const receipt=control.tick('primer-mapping');if(receipt){yield receipt;control.check();}}
  return {start,end,segments:mapped,junctions};
}
function* complementWork(text,control){const bases=[...text],letters=[];for(let i=bases.length-1;i>=0;i--){letters.push(IUPAC_COMPLEMENT[bases[i]]||'N');const receipt=control.tick('primer-pair');if(receipt){yield receipt;control.check();}}return letters.join('');}
export function transcriptPrimerCandidates(state,transcript,workingTarget,options={}){return drain(transcriptPrimerCandidatesWork(state,transcript,workingTarget,options));}
export function* transcriptPrimerCandidatesWork(state,transcript,workingTarget,options={},workOptions={}){const control=workControl(workOptions);return yield* complete(candidatesWork(state,transcript,workingTarget,options,control),control);}
function* candidatesWork(state,transcript,workingTarget,{length=20,flank=100,cap=100},control){
  const template=yield* assembleWork(state,transcript,control);if(template.status!=='ready')return template;
  if(!workingTarget||!Number.isInteger(workingTarget.start)||!Number.isInteger(workingTarget.end)||workingTarget.start<0||workingTarget.end>state.sequence.length||workingTarget.end<=workingTarget.start)return unresolved('Select an exact working-sequence target to map into the transcript.');
  if(!Number.isInteger(length)||length<15||length>35||!Number.isInteger(flank)||flank<1||flank>1000||!Number.isInteger(cap)||cap<1||cap>1000)return unresolved('Primer geometry requires length 15–35, flank 1–1,000 and cap 1–1,000.');
  const positions=[];for(let i=0;i<template.templateBaseMap.length;i++){const base=template.templateBaseMap[i];if(base.working!=null&&base.working>=workingTarget.start&&base.working<workingTarget.end)positions.push(i);const receipt=control.tick('primer-target');if(receipt){yield receipt;control.check();}}
  if(!positions.length)return unresolved('Selected working interval contains no bases in this spliced transcript.');
  const target={start:positions[0],end:positions.at(-1)+1},candidates=[];let total=0;
  for(let left=Math.max(0,target.start-flank);left+length<=target.start;left++)for(let right=target.end;right+length<=Math.min(template.sequence.length,target.end+flank);right++){
    const receipt=control.tick('primer-pair');if(receipt){yield receipt;control.check();}
    const forward=template.sequence.slice(left,left+length),reverse=yield* complementWork(template.sequence.slice(right,right+length),control);if(/[^ACGT]/.test(forward+reverse))continue;total++;
    if(candidates.length<cap)candidates.push({id:`transcript-primer:${transcript.id}:${left}:${right}`,start:left,end:right+length,coordinateDomain:'transcript',coordinateSpace:'transcript',forward:{sequence:forward,strand:'+',...yield* mappingWork(template,left,left+length,control)},reverse:{sequence:reverse,strand:'-',...yield* mappingWork(template,right,right+length,control)},amplicon:yield* mappingWork(template,left,right+length,control)});
  }
  return {status:total?'ready':'insufficient-flanks',candidates,total,capped:total>cap,target,workingTarget,template:'spliced-transcript',templateContext:template,assumptions:'Geometry only on full annotated exons including UTRs. Intronic selected bases are excluded. No thermodynamic, specificity, or experimental validation.'};
}
