// Literal pre-work f99dd7c helper; only relative import path is relocated.
import {sequenceRevision,IUPAC_COMPLEMENT} from '../../shared/coordinate-model.js';
const reverseComplement=text=>[...text].reverse().map(base=>IUPAC_COMPLEMENT[base]||'N').join('');
function unresolved(reason){return {status:'unresolved',reason,candidates:[]};}
export function assembleTranscriptTemplate(state,transcript){
  if(transcript?.status==='unresolved'||transcript?.exonCompleteness==='coding-segments-only')return unresolved('Full transcript exon geometry is unresolved or contains coding segments only; UTRs cannot be inferred.');
  if(!transcript||!Array.isArray(transcript.exons)||!transcript.exons.length||!['+','-'].includes(transcript.strand))return unresolved('Choose a transcript with explicit exon intervals and strand.');
  if(transcript.chrom&&transcript.chrom!==state.chrom||transcript.genome&&transcript.genome!==state.genome)return unresolved('Transcript and sequence belong to different reference loci.');
  if(state.draftMappingUnknown)return unresolved('Recovered draft mapping is unknown; transcript template cannot be assigned.');
  const exons=transcript.exons.slice().sort((a,b)=>a.start-b.start);
  if(exons.length>1000||exons.some((exon,i)=>!Number.isInteger(exon.start)||!Number.isInteger(exon.end)||exon.end<=exon.start||i&&exon.start<exons[i-1].end)||exons.reduce((sum,exon)=>sum+exon.end-exon.start,0)>100000)return unresolved('Transcript exon geometry is invalid, overlapping, or exceeds the 100 kb template limit.');
  const working=[];let index=0;
  for(const segment of sequenceRevision(state).segments)for(let j=0;j<segment.length;j++)working.push({working:index++,source:segment.referenceStart==null?null:segment.referenceStart+j,identity:`${segment.id}:${segment.offset+j}`});
  let previous=null;for(const base of working){base.left=previous;if(base.source!=null)previous=base.source;}
  let next=null;for(let i=working.length-1;i>=0;i--){working[i].right=next;if(working[i].source!=null)next=working[i].source;}
  const template=[];
  for(const [exonIndex,exon] of exons.entries()){
    const external=[];
    for(let source=exon.start;source<exon.end;source++)if(source<state.start||source>=state.start+state.reference.length){const segment=(state.analysisReferenceSegments||[]).find(segment=>segment.genome===state.genome&&segment.chrom===state.chrom&&segment.start<=source&&segment.end>source);const base=segment?.sequence?.[source-segment.start];if(!base)return unresolved('Complete exon/UTR reference flanks are unavailable; a CDS-only template is not substituted.');external.push({working:null,source,identity:null,base,exonIndex,provenance:'reference-derived'});}
    const local=working.filter(base=>base.source!=null?base.source>=exon.start&&base.source<exon.end:base.left!=null&&base.right!=null&&base.left>=exon.start&&base.right<exon.end).map(base=>({...base,base:state.sequence[base.working],exonIndex,provenance:'working'}));
    const combined=[...external.filter(base=>base.source<state.start),...local,...external.filter(base=>base.source>=state.start+state.reference.length)];template.push(...combined);
  }
  if(!template.length)return unresolved('No remaining exonic template bases.');
  if(template.length>100000)return unresolved('Edited transcript exceeds the 100 kb template limit.');
  const oriented=transcript.strand==='-'?template.reverse().map(base=>({...base,base:IUPAC_COMPLEMENT[base.base]||'N'})):template;
  const junctions=[];for(let i=1;i<oriented.length;i++)if(oriented[i].exonIndex!==oriented[i-1].exonIndex)junctions.push(i);
  return {status:'ready',sequence:oriented.map(base=>base.base).join(''),templateBaseMap:oriented,junctions,transcriptId:transcript.id,strand:transcript.strand,scope:'Full annotated spliced exons, including UTRs; constructed draft, not measured RNA',source:{genome:state.genome,chrom:state.chrom,revision:state.sequenceRevision?.id||'initial'}};
}
export function transcriptIntervalMapping(template,start,end){
  const segments=[];
  for(let i=start;i<end;i++){const base=template.templateBaseMap[i],last=segments.at(-1),step=template.strand==='-'?-1:1;
    if(last&&last.exonIndex===base.exonIndex&&base.source!=null&&last.lastSource!=null&&base.source===last.lastSource+step){last.templateEnd=i+1;last.sourceStart=Math.min(last.sourceStart,base.source);last.sourceEnd=Math.max(last.sourceEnd,base.source+1);last.lastSource=base.source;}
    else segments.push({templateStart:i,templateEnd:i+1,exonIndex:base.exonIndex,sourceStart:base.source,sourceEnd:base.source==null?null:base.source+1,lastSource:base.source,working:base.working});
  }
  return {start,end,segments:segments.map(({lastSource,...segment})=>segment),junctions:template.junctions.filter(junction=>junction>start&&junction<end)};
}
export function transcriptPrimerCandidates(state,transcript,workingTarget,{length=20,flank=100,cap=100}={}){
  const template=assembleTranscriptTemplate(state,transcript);if(template.status!=='ready')return template;
  if(!workingTarget||!Number.isInteger(workingTarget.start)||!Number.isInteger(workingTarget.end)||workingTarget.start<0||workingTarget.end>state.sequence.length||workingTarget.end<=workingTarget.start)return unresolved('Select an exact working-sequence target to map into the transcript.');
  if(!Number.isInteger(length)||length<15||length>35||!Number.isInteger(flank)||flank<1||flank>1000||!Number.isInteger(cap)||cap<1||cap>1000)return unresolved('Primer geometry requires length 15–35, flank 1–1,000 and cap 1–1,000.');
  const positions=template.templateBaseMap.flatMap((base,i)=>base.working!=null&&base.working>=workingTarget.start&&base.working<workingTarget.end?[i]:[]);
  if(!positions.length)return unresolved('Selected working interval contains no bases in this spliced transcript.');
  const target={start:positions[0],end:positions.at(-1)+1},candidates=[];let total=0;
  for(let left=Math.max(0,target.start-flank);left+length<=target.start;left++)for(let right=target.end;right+length<=Math.min(template.sequence.length,target.end+flank);right++){
    const forward=template.sequence.slice(left,left+length),reverse=reverseComplement(template.sequence.slice(right,right+length));if(/[^ACGT]/.test(forward+reverse))continue;total++;
    if(candidates.length<cap)candidates.push({id:`transcript-primer:${transcript.id}:${left}:${right}`,start:left,end:right+length,coordinateDomain:'transcript',coordinateSpace:'transcript',forward:{sequence:forward,strand:'+',...transcriptIntervalMapping(template,left,left+length)},reverse:{sequence:reverse,strand:'-',...transcriptIntervalMapping(template,right,right+length)},amplicon:transcriptIntervalMapping(template,left,right+length)});
  }
  return {status:total?'ready':'insufficient-flanks',candidates,total,capped:total>cap,target,workingTarget,template:'spliced-transcript',templateContext:template,assumptions:'Geometry only on full annotated exons including UTRs. Intronic selected bases are excluded. No thermodynamic, specificity, or experimental validation.'};
}


