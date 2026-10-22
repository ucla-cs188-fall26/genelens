import {TRANSCRIPT_MODEL_SCHEMA} from './transcript-model.js';

// Official UCSC bigGenePred.as: chromStarts are relative block offsets, while
// thickStart/thickEnd are absolute CDS bounds. Kent genePredToBigGenePred copies
// exonFrames by genomic block index; genePredAddExonFrames traverses that array
// in transcription direction and stores consumed CDS bases modulo three.
// These source frames are NOT GFF phase; normalized phase is (3-frame)%3.
const integer=value=>typeof value==='number'?Number.isSafeInteger(value)?value:null:
  typeof value==='string'&&/^-?\d+$/.test(value.trim())&&Number.isSafeInteger(Number(value))?Number(value):null;
function integers(value,count){
  if(!Number.isSafeInteger(count)||count<1||count>10000)return null;
  if(!Array.isArray(value)&&typeof value!=='string')return null;
  if(Array.isArray(value)&&value.length!==count||typeof value==='string'&&value.length>200000)return null;
  const parts=Array.isArray(value)?value:value.replace(/,$/,'').split(',');
  if(parts.length!==count)return null;
  const result=parts.map(integer);return result.every(value=>value!==null)?result:null;
}

export function normalizeBigGenePred(raw,context){
  const diagnostics=[],start=integer(raw.chromStart),end=integer(raw.chromEnd),count=integer(raw.blockCount);
  const offsets=integers(raw.chromStarts,count),sizes=integers(raw.blockSizes,count);
  let exons=[];
  if(start===null||end===null||start<0||end<=start||count===null||count<1||count>10000||!offsets||!sizes||offsets.length!==count||sizes.length!==count){
    diagnostics.push('Invalid bigGenePred block declaration (adapter supports 1–10000 blocks).');
  }else{
    exons=offsets.map((offset,index)=>({start:start+offset,end:start+offset+sizes[index]}));
    if(offsets.some((offset,index)=>offset<0||sizes[index]<=0||!Number.isSafeInteger(exons[index].end)||exons[index].end>end||index>0&&exons[index-1].end>exons[index].start)||offsets[0]!==0||exons.at(-1).end!==end){
      diagnostics.push('bigGenePred blocks overlap, exceed bounds, or disagree with transcript endpoints.');exons=[];
    }
  }
  const cdsStart=integer(raw.thickStart),cdsEnd=integer(raw.thickEnd),strand=raw.strand;
  const validCds=cdsStart!==null&&cdsEnd!==null&&cdsStart>=start&&cdsEnd<=end&&cdsEnd>=cdsStart;
  if(!validCds)diagnostics.push('Invalid or missing bigGenePred CDS bounds.');
  if(!['+','-'].includes(strand))diagnostics.push('bigGenePred transcript strand is missing or unsupported.');
  if(raw.chrom!==context.chrom)diagnostics.push('bigGenePred source contig disagrees with retrieval context.');
  const frames=integers(raw.exonFrames,count),noncoding=validCds&&cdsStart===cdsEnd;
  const coding=validCds?exons.flatMap((exon,index)=>{
    const left=Math.max(exon.start,cdsStart??Infinity),right=Math.min(exon.end,cdsEnd??-Infinity);
    return right>left?[{start:left,end:right,exonIndex:index,sourceFrame:frames?.[index]??null,phase:frames&&[0,1,2].includes(frames[index])?(3-frames[index])%3:null}]:[];
  }):[];
  if(!frames||frames.length!==count||frames.some(frame=>![-1,0,1,2].includes(frame)))diagnostics.push('Missing or malformed bigGenePred exonFrames.');
  else{
    const codingIndexes=new Set(coding.map(part=>part.exonIndex));
    if(frames.some((frame,index)=>codingIndexes.has(index)?frame===-1:frame!==-1))diagnostics.push('bigGenePred frame presence disagrees with coding exon bounds.');
    const ordered=strand==='-'?[...coding].reverse():coding;let consumed=0;
    const initial=ordered[0]?.sourceFrame;
    for(const segment of ordered){
      if(![0,1,2].includes(segment.sourceFrame)||segment.sourceFrame!==(initial+consumed)%3)diagnostics.push('bigGenePred frames are inconsistent in transcript order.');
      consumed+=segment.end-segment.start;
    }
    if(!noncoding&&raw.cdsStartStat==='cmpl'&&raw.cdsEndStat==='cmpl'&&(initial!==0||consumed%3!==0))diagnostics.push('Complete bigGenePred CDS disagrees with declared frames or coding length.');
  }
  if(!noncoding&&(!coding.length||!coding.some(part=>part.start===cdsStart)||!coding.some(part=>part.end===cdsEnd)))diagnostics.push('CDS boundaries are not supported by declared exons.');
  const complete=raw.cdsStartStat==='cmpl'&&raw.cdsEndStat==='cmpl';
  const completenessMissing=!noncoding&&(!['none','unk','incmpl','cmpl'].includes(raw.cdsStartStat)||!['none','unk','incmpl','cmpl'].includes(raw.cdsEndStat));
  if(completenessMissing)diagnostics.push('CDS completeness metadata is missing or unsupported.');
  const partial=!noncoding&&!complete;
  if(partial&&!completenessMissing)diagnostics.push('CDS is not declared complete; definitive translation is withheld.');
  const model={
    schema:TRANSCRIPT_MODEL_SCHEMA,format:'bigGenePred',
    id:raw.name||context.track,name:raw.name2||raw.name||context.track,
    geneId:raw.geneName||null,genome:context.assembly,chrom:context.chrom,
    sourceVersion:context.sourceVersion||'not supplied',version:context.sourceVersion||'not supplied',
    start,end,strand,exons,cdsStart,cdsEnd,cdsSegments:coding,exonFrames:frames,
    cdsStartStat:raw.cdsStartStat??null,cdsEndStat:raw.cdsEndStat??null,partial,
    geneticCode:1,geneticCodeSource:'Standard code default (not organism-inferred)',
    phasePolicy:'Genomic block-index source frames, traversed in transcript direction; normalized GFF-style phase=(3-sourceFrame)%3. Missing frames are not inferred.',
    stopPolicy:'bigGenePred thick bounds define the annotated CDS; no separate stop codon is inferred.',
    diagnostics,status:diagnostics.length?'unresolved':noncoding?'noncoding':'ready',
  };
  return {format:'bigGenePred',status:model.status,exons,model,diagnostics};
}
