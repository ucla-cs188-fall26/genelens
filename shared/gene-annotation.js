function numbers(value){
  return (Array.isArray(value)?value:String(value??"").split(",")).filter(value=>value!=="").map(Number).filter(Number.isFinite);
}
/** UCSC genePred exon coordinates are absolute; BED block offsets are relative. */
export function geneExons(gene){
  const details=gene.details||{},starts=numbers(details.exonStarts),ends=numbers(details.exonEnds);
  if(starts.length&&ends.length)return starts.map((start,index)=>({start,end:ends[index]})).filter(exon=>exon.end>exon.start);
  const blocks=numbers(details.blockStarts),sizes=numbers(details.blockSizes),origin=Number(details.chromStart??details.txStart??gene.start);
  return blocks.map((start,index)=>({start:origin+start,end:origin+start+sizes[index]})).filter(exon=>Number.isFinite(exon.start)&&exon.end>exon.start);
}
export function geneWindowContext(gene,min,max){
  const exons=geneExons(gene);
  if(!exons.length)return "boundaries only; exon metadata unavailable";
  const start=Number(gene.details?.txStart??gene.details?.chromStart??Math.min(...exons.map(exon=>exon.start)));
  const end=Number(gene.details?.txEnd??gene.details?.chromEnd??Math.max(...exons.map(exon=>exon.end)));
  if(max<=start||min>=end)return "outside representative transcript";
  return exons.some(exon=>exon.end>min&&exon.start<max)?"exon / intron annotation":"intron interval in representative transcript";
}
