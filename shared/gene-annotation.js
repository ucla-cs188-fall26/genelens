function numbers(value){
  return (Array.isArray(value)?value:String(value??"").split(",")).filter(value=>value!=="").map(Number).filter(Number.isFinite);
}
/** UCSC genePred exon coordinates are absolute; BED block offsets are relative. */
export function geneExons(gene){
  const details=gene.details||{},starts=numbers(details.exonStarts),ends=numbers(details.exonEnds);
  const blocks=numbers(details.blockStarts),sizes=numbers(details.blockSizes),origin=Number(details.chromStart??details.txStart??gene.start);
  const exons=gene.structuralAnnotation?.format==='bigGenePred'?gene.structuralAnnotation.exons:starts.length&&ends.length?starts.map((start,index)=>({start,end:ends[index]})).filter(exon=>exon.end>exon.start):blocks.map((start,index)=>({start:origin+start,end:origin+start+sizes[index]})).filter(exon=>Number.isFinite(exon.start)&&exon.end>exon.start);
  if(!Array.isArray(gene.mappedSegments))return exons;
  return exons.flatMap(exon=>gene.mappedSegments.flatMap(segment=>{
    const start=Math.max(exon.start,segment.referenceStart),end=Math.min(exon.end,segment.referenceEnd);
    return end>start?[{start:segment.start+start-segment.referenceStart,end:segment.start+end-segment.referenceStart,referenceStart:start,referenceEnd:end}]:[];
  }));
}
export function geneWindowContext(gene,min,max){
  const exons=geneExons(gene);
  if(!exons.length)return "boundaries only; exon metadata unavailable";
  const start=gene.mappedSegments?gene.start:Number(gene.details?.txStart??gene.details?.chromStart??Math.min(...exons.map(exon=>exon.start)));
  const end=gene.mappedSegments?gene.end:Number(gene.details?.txEnd??gene.details?.chromEnd??Math.max(...exons.map(exon=>exon.end)));
  if(gene.mappedSegments&&!gene.mappedSegments.some(segment=>segment.end>min&&segment.start<max))return "no source annotation maps to this inserted sequence";
  if(max<=start||min>=end)return "outside representative transcript";
  return exons.some(exon=>exon.end>min&&exon.start<max)?"exon / intron annotation":"intron interval in representative transcript";
}
