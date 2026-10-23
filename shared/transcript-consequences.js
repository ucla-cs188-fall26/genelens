import {IUPAC_COMPLEMENT,sequenceRevision} from './coordinate-model.js';
import {translateCodon,resolveGeneticCode,GENETIC_CODES} from './local-orfs.js';
export function transcriptContext(state,transcript) {
  return drain(transcriptContextWork(state,transcript));
}
function drain(work){let step;do{step=work.next();}while(!step.done);return step.value;}
function workControl({workQuantum=2048,isCurrent=()=>true}={}){
  if(!Number.isSafeInteger(workQuantum)||workQuantum<1)throw Error('Work quantum must be a positive safe integer.');
  const check=()=>{if(isCurrent()!==true)throw new DOMException('Analysis retired','AbortError');};
  let units=0;
  function* tick(phase){
    if(++units<workQuantum)return;
    check();const receipt={phase,units};units=0;
    yield receipt;check();
  }
  check();return {check,tick};
}
export function* transcriptContextWork(state,transcript,options={}){
  return yield* contextWork(state,transcript,workControl(options));
}
function* contextWork(state,transcript,work){
  const result=yield* deriveTranscriptContextWork(state,transcript,work);
  work.check();
  const identityCompatible=transcript&&(!transcript.chrom||transcript.chrom===state.chrom)&&(!transcript.genome||transcript.genome===state.genome);
  return {...result,...(identityCompatible&&transcript.verifiedAccession?{accession:transcript.accession,verifiedAccession:true,accessionProvenance:transcript.accessionProvenance}:{}),origin:{genome:state.genome,chrom:state.chrom,start:state.start,revision:state.sequenceRevision?.id||'initial',transcriptId:transcript?.id||null}};
}
function* deriveTranscriptContextWork(state,transcript,work) {
  if(!transcript)return {status:'unresolved',reason:'Select an annotated transcript with CDS and exon coordinates.'};
  if(transcript.status==='unresolved')return {status:'unresolved',reason:(transcript.diagnostics||[]).join(' ')||'Transcript model is unresolved.',transcript};
  if(state.draftMappingUnknown)return {status:'unresolved',reason:'Recovered draft base mapping is unresolved; sequence summaries are available but definitive transcript consequences are withheld.',transcript};
  if(transcript.chrom&&transcript.chrom!==state.chrom||transcript.genome&&transcript.genome!==state.genome)return {status:'unresolved',reason:'Selected transcript belongs to a different assembly or chromosome than this working construct.',transcript};
  if(transcript.cdsStart===transcript.cdsEnd)return {status:'noncoding',transcript};
  if(transcript.partial||!resolveGeneticCode({},transcript.geneticCode).supported||!['+','-'].includes(transcript.strand))return {status:'unresolved',reason:'Partial CDS, missing strand, or unsupported genetic code.',transcript};
  const intervals=(transcript.cdsSegments||transcript.exons.map(exon=>({start:Math.max(exon.start,transcript.cdsStart),end:Math.min(exon.end,transcript.cdsEnd)}))).filter(exon=>exon.end>exon.start).sort((a,b)=>a.start-b.start);
  if(!intervals.length || intervals.some((exon,i)=>!Number.isInteger(exon.start)||!Number.isInteger(exon.end)||i>0&&intervals[i-1].end>exon.start))return {status:'unresolved',reason:'Invalid or overlapping CDS segments.',transcript};
  const revision=sequenceRevision(state),mapping=[];let position=0;
  for(const segment of revision.segments)for(let i=0;i<segment.length;i++){
    mapping.push({working:position++,source:segment.referenceStart==null?null:segment.referenceStart+i,identity:`${segment.id}:${segment.offset+i}`});
    yield* work.tick('tx-map');
  }
  const coding=[];
  const referenceSegments=state.analysisReferenceSegments||[];
  function* appendReference(start,end){
    for(let source=start;source<end;source++){
      let segment;
      for(const candidate of referenceSegments){
        const matches=candidate.genome===state.genome&&candidate.chrom===state.chrom&&candidate.start<=source&&candidate.end>source;
        yield* work.tick('tx-flank-lookup');
        if(matches){segment=candidate;break;}
      }
      if(!segment||!segment.sequence[source-segment.start])return false;
      coding.push({working:null,source,identity:null,base:segment.sequence[source-segment.start],provenance:'reference-derived'});
      yield* work.tick('tx-flank');
    }
    return true;
  }
  let lastSource=null;for(const base of mapping){base.leftSource=lastSource;if(base.source!=null)lastSource=base.source;yield* work.tick('tx-neighbor-left');}
  let nextSource=null;for(let i=mapping.length-1;i>=0;i--){mapping[i].rightSource=nextSource;if(mapping[i].source!=null)nextSource=mapping[i].source;yield* work.tick('tx-neighbor-right');}
  for(const interval of intervals) {
    if(!(yield* appendReference(interval.start,Math.min(interval.end,state.start))))return {status:'unresolved',reason:'CDS requires reference flanks not present in this pinned sequence snapshot; no missing sequence has been fabricated.',transcript};
    for(let i=0;i<mapping.length;i++) {
      const base=mapping[i];
      // An insertion belongs to a CDS only when both surviving source neighbors are inside that same exon.
      let inside=base.source!=null&&base.source>=interval.start&&base.source<interval.end;
      if(base.source==null) {
        let left=base.leftSource,right=base.rightSource;
        const originalEnd=state.start+state.reference.length;
        // Only the original construct edges can borrow an adjacent pinned base.
        // Never infer a missing neighbor across deleted source or an exon edge.
        if(left==null&&right===state.start&&state.start>interval.start)left=state.start-1;
        if(right==null&&left===originalEnd-1&&originalEnd<interval.end)right=originalEnd;
        const insideInterval=source=>source!=null&&source>=interval.start&&source<interval.end;
        if((left==null&&right==null&&state.start<interval.end&&originalEnd>interval.start)||(left==null&&insideInterval(right)&&!(right===state.start&&state.start===interval.start))||(right==null&&insideInterval(left)&&!(left===originalEnd-1&&originalEnd===interval.end)))
          return {status:'unresolved',reason:'Insertion membership cannot be resolved from retained source neighbors at the construct edge.',transcript};
        inside=left!=null&&right!=null&&left>=interval.start&&right<interval.end;
      }
      if(inside)coding.push({...base,base:state.sequence[i]});
      yield* work.tick('tx-membership');
    }
    if(!(yield* appendReference(Math.max(interval.start,state.start+state.reference.length),interval.end)))return {status:'unresolved',reason:'CDS requires reference flanks not present in this pinned sequence snapshot; no missing sequence has been fabricated.',transcript};
  }
  if(transcript.strand==='-') {coding.reverse();for(const base of coding){base.base=IUPAC_COMPLEMENT[base.base];yield* work.tick('tx-strand');}}
  const cds=coding.map(base=>base.base).join(''),residues=[];
  const codeTable=GENETIC_CODES.find(table=>table.id===Number(transcript.geneticCode));
  for(let i=0;i+3<=cds.length;i+=3){
    const codon=cds.slice(i,i+3),codonIndex=[...codon].reduce((index,base)=>index*4+'TCAG'.indexOf(base),0);
    const initiation=i===0&&transcript.translationRole!=='stop-codon'&&/^[ACGT]{3}$/.test(codon)&&codeTable?.starts[codonIndex]==='M';
    residues.push({index:i/3+1,codon,aminoAcid:initiation?'M':translateCodon(codon,transcript.geneticCode),initiation,bases:coding.slice(i,i+3)});
    yield* work.tick('tx-translate');
  }
  return {status:/[^ACGT]/.test(cds)||residues.some(residue=>residue.aminoAcid==='X')?'partial':'ready',transcript,cds,protein:residues.map(residue=>residue.aminoAcid).join(''),residues,incompleteCodon:cds.length%3,input:referenceSegments.length?'Composite working sequence plus pinned reference-derived CDS flanks; not a measured sample transcript.':'working sequence; immutable source positions retained; insertions have no source coordinate',referenceSegments:referenceSegments.map(({sequence,...metadata})=>metadata),revision:revision.id};
}
/** Compare retained source bases in transcript order, not merely net CDS length.
 * A compensating indel may restore the final frame while intervening bases were
 * translated in a different codon phase. Inserted bases have no source phase. */
export function codingFrameDisruptions(current,baseline) {
  return drain(frameDisruptionsWork(current,baseline,workControl()));
}
function* frameDisruptionsWork(current,baseline,work){
  const original=new Map();let index=0;
  for(const residue of baseline.residues||[])for(const base of residue.bases){if(base.source!=null)original.set(base.source,index);index++;yield* work.tick('tx-frame-baseline');}
  const intervals=[];let unmappedBases=0;index=0;
  for(const residue of current.residues||[])for(const base of residue.bases){
    yield* work.tick('tx-frame-current');
    const before=base.source==null?undefined:original.get(base.source);
    if(before===undefined){unmappedBases++;index++;continue;}
    const offset=((index-before)%3+3)%3;
    if(offset){const last=intervals.at(-1);if(last&&last.end===index&&last.phaseOffset===offset){last.end=index+1;last.lastSource=base.source;}else intervals.push({start:index,end:index+1,phaseOffset:offset,firstSource:base.source,lastSource:base.source});}
    index++;
  }
  return {intervals,unmappedBases,unassessedTrailingBases:current.incompleteCodon||0,
    coordinateConvention:'zero-based half-open current CDS offsets in transcript 5-prime to 3-prime order',
    interpretation:'Phase displacement of retained source bases; inserted and incomplete terminal bases are not assigned a reference codon phase. Restored net frame does not erase an intervening disruption.'};
}
/** Exact retained source triplets anchor codons across insertions/deletions.
 * Between anchors, report ordered codon differences, not protein homology. */
function* alignedCodonChangesWork(current,baseline,work){
  const sourceOrder=new Map();let index=0;
  for(const residue of baseline.residues)for(const base of residue.bases){
    if(!Number.isSafeInteger(base.source)||sourceOrder.has(base.source))return null;
    sourceOrder.set(base.source,index++);
    yield* work.tick('tx-align-baseline');
  }
  let previous=-1;
  for(const residue of current.residues)for(const base of residue.bases){
    yield* work.tick('tx-align-current');
    if(base.source==null)continue;
    const position=sourceOrder.get(base.source);
    if(position===undefined||position<=previous)return null;
    previous=position;
  }
  const key=residue=>residue.bases.every(base=>base.source!=null)?residue.bases.map(base=>base.source).join(','):null;
  const baselineByKey=new Map();
  for(const [i,residue]of baseline.residues.entries()){baselineByKey.set(key(residue),i);yield* work.tick('tx-align-index');}
  const anchors=[];
  for(let after=0;after<current.residues.length;after++){
    const identity=key(current.residues[after]),before=identity===null?undefined:baselineByKey.get(identity);
    if(before!==undefined)anchors.push({before,after});
    yield* work.tick('tx-align-anchor');
  }
  const changes=[];
  function compare(before,after,alignment){
    if(before?.codon===after?.codon&&before?.aminoAcid===after?.aminoAcid)return;
    changes.push({residue:after?.index??before.index,before:before?.codon||null,after:after?.codon||null,beforeAminoAcid:before?.aminoAcid||null,afterAminoAcid:after?.aminoAcid||null,type:before?.aminoAcid===after?.aminoAcid?'synonymous':after?.aminoAcid==='*'?'stop-gained':before?.aminoAcid==='*'?'stop-lost':'amino-acid-changing',baselineResidue:before?.index??null,currentResidue:after?.index??null,alignment});
  }
  let beforeStart=0,afterStart=0;
  for(const anchor of [...anchors,{before:baseline.residues.length,after:current.residues.length}]){
    const length=Math.max(anchor.before-beforeStart,anchor.after-afterStart);
    for(let i=0;i<length;i++){
      compare(i<anchor.before-beforeStart?baseline.residues[beforeStart+i]:undefined,i<anchor.after-afterStart?current.residues[afterStart+i]:undefined,'source-anchored-block-order');
      yield* work.tick('tx-align-compare');
    }
    if(anchor.before<baseline.residues.length)compare(baseline.residues[anchor.before],current.residues[anchor.after],'retained-source-triplet');
    beforeStart=anchor.before+1;afterStart=anchor.after+1;
    yield* work.tick('tx-align-compare');
  }
  return changes;
}
export function localConsequences(state,transcript) {
  return drain(localConsequencesWork(state,transcript));
}
export function* localConsequencesWork(state,transcript,options={}){
  const work=workControl(options);
  const current=yield* contextWork(state,transcript,work),baseline=yield* contextWork({...state,sequence:state.reference,sequenceRevision:null},transcript,work);
  if(current.status!=='ready'||baseline.status!=='ready')return {status:'unresolved',reason:current.reason||baseline.reason||'Ambiguous CDS prevents definitive consequences.',current,baseline};
  const changes=yield* alignedCodonChangesWork(current,baseline,work);
  if(changes===null)return {status:'unresolved',reason:'Codon comparison requires unique, ordered retained source identities; alignment is unavailable.',current,baseline,frameChanged:(current.cds.length-baseline.cds.length)%3!==0,frameDisruptions:yield* frameDisruptionsWork(current,baseline,work)};
  let annotatedStop=null;
  if(transcript.format==='gtf'&&transcript.stopCodonSegments?.length) {
    const stopModel={...transcript,translationRole:'stop-codon',cdsSegments:transcript.stopCodonSegments,cdsStart:Math.min(...transcript.stopCodonSegments.map(segment=>segment.start)),cdsEnd:Math.max(...transcript.stopCodonSegments.map(segment=>segment.end))};
    const beforeStop=yield* contextWork({...state,sequence:state.reference,sequenceRevision:null},stopModel,work),afterStop=yield* contextWork(state,stopModel,work);
    annotatedStop={status:beforeStop.status==='ready'&&afterStop.status==='ready'?'ready':'unresolved',baseline:beforeStop,current:afterStop,interpretation:'Separately annotated GTF stop codon; downstream translation after stop loss is not inferred.'};
    if(annotatedStop.status==='ready'&&beforeStop.cds!==afterStop.cds)changes.push({residue:baseline.residues.length+1,before:beforeStop.cds,after:afterStop.cds,beforeAminoAcid:beforeStop.protein,afterAminoAcid:afterStop.protein,type:beforeStop.protein==='*'&&afterStop.protein!=='*'?'stop-lost':beforeStop.protein!=='*'&&afterStop.protein==='*'?'stop-gained':beforeStop.protein===afterStop.protein?'synonymous':'amino-acid-changing',source:'separately-annotated-GTF-stop'});
  }
  // Keep the existing native boundary expression, including malformed-model
  // rejection semantics. The potentially repeated membership search below is
  // cooperative; native array/string primitives are not elapsed-time bounds.
  const spliceBoundaries=transcript.exonCompleteness==='coding-segments-only'?[]:transcript.exons.slice(0,-1).flatMap((exon,i)=>[exon.end,transcript.exons[i+1].start]);
  const revision=sequenceRevision(state);let offset=0;const changedSources=new Set();
  for(const segment of revision.segments){
    for(let i=0;i<segment.length;i++){
      const source=segment.referenceStart==null?null:segment.referenceStart+i;
      if(source!=null&&state.sequence[offset+i]!==state.reference[source-state.start])changedSources.add(source);
      yield* work.tick('tx-splice-changed');
    }
    offset+=segment.length;
  }
  const mapped=new Set();
  for(const segment of revision.segments)if(segment.referenceStart!=null){
    // Preserve the original Array.from ToLength/coercion semantics even for
    // reachable malformed raw revisions; other original loops intentionally
    // have their original i < length behavior. Do not normalize the source.
    const sources=Array.from({length:segment.length},(_,i)=>segment.referenceStart+i);
    for(const source of sources){mapped.add(source);yield* work.tick('tx-splice-map');}
  }
  const insertedNear=[];
  for(const [index,segment]of revision.segments.entries()){
    if(segment.referenceStart==null)insertedNear.push(...[revision.segments[index-1]?.referenceStart==null?null:revision.segments[index-1].referenceStart+revision.segments[index-1].length,revision.segments[index+1]?.referenceStart].filter(source=>source!=null));
    yield* work.tick('tx-splice-insert');
  }
  const spliceOverlap=[];
  for(const boundary of spliceBoundaries){
    let overlap=false;
    for(const source of insertedNear){
      overlap=Math.abs(source-boundary)<=2;yield* work.tick('tx-splice-overlap');if(overlap)break;
    }
    if(!overlap)for(const delta of [-2,-1,0,1]){
      const source=boundary+delta;
      overlap=source>=state.start&&source<state.start+state.reference.length&&(changedSources.has(source)||!mapped.has(source));
      yield* work.tick('tx-splice-overlap');if(overlap)break;
    }
    if(overlap)spliceOverlap.push(boundary);
  }
  const frameDisruptions=yield* frameDisruptionsWork(current,baseline,work);
  work.check();
  return {status:'ready',changes,annotatedStop,frameChanged:(current.cds.length-baseline.cds.length)%3!==0,frameDisruptions,spliceOverlap,spliceAssessment:transcript.exonCompleteness==='coding-segments-only'?'unresolved: exon boundaries unavailable':'annotated-boundary-overlap-only',interpretation:'Annotation-based complete constructed draft, not phenotype or experimental validation. Retained source triplets anchor codons; between anchors, differences are in codon order, not inferred protein homology. Splice overlap does not predict a spliced product.',current,baseline};
}
