import {projectionWorkControl} from './projection-work.js';

function numbers(value){
  return (Array.isArray(value)?value:String(value??"").split(",")).filter(value=>value!=="").map(Number).filter(Number.isFinite);
}
function* numbersWork(value,options){
  const work=projectionWorkControl(options),filtered=[];work.check();
  if(Array.isArray(value)){
    const length=value.length;
    for(let index=0;index<length;index++){
      const receipt=work.step('gene-exon-list');if(receipt){yield receipt;work.check();}
      if(index in value){const item=value[index];if(item!=="")filtered.push(item);}
    }
  }else{
    const text=String(value??"");let start=0;
    for(let index=0;index<text.length;index++){
      const receipt=work.step('gene-exon-list');if(receipt){yield receipt;work.check();}
      if(text[index]===','){if(index>start)filtered.push(text.slice(start,index));start=index+1;}
    }
    if(start<text.length)filtered.push(text.slice(start));
  }
  const result=[];
  for(const item of filtered){
    const receipt=work.step('gene-exon-list');if(receipt){yield receipt;work.check();}
    const number=Number(item);if(Number.isFinite(number))result.push(number);
  }
  work.check();return result;
}
function exonProjection(exon,segment){
  const start=Math.max(exon.start,segment.referenceStart),end=Math.min(exon.end,segment.referenceEnd);
  return end>start?{start:segment.start+start-segment.referenceStart,end:segment.start+end-segment.referenceStart,referenceStart:start,referenceEnd:end}:null;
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
export function* geneExonsWork(gene,options={}){
  const work=projectionWorkControl(options);work.check();
  const details=gene.details||{},starts=yield* numbersWork(details.exonStarts,options),ends=yield* numbersWork(details.exonEnds,options);
  const blocks=yield* numbersWork(details.blockStarts,options),sizes=yield* numbersWork(details.blockSizes,options),origin=Number(details.chromStart??details.txStart??gene.start);
  let exons;
  if(gene.structuralAnnotation?.format==='bigGenePred')exons=gene.structuralAnnotation.exons;
  else{
    exons=[];const absolute=starts.length&&ends.length,values=absolute?starts:blocks;
    for(let index=0;index<values.length;index++){
      const receipt=work.step('gene-exon-build');if(receipt){yield receipt;work.check();}
      const start=absolute?values[index]:origin+values[index],end=absolute?ends[index]:origin+values[index]+sizes[index];
      if((absolute||Number.isFinite(start))&&end>start)exons.push({start,end});
    }
  }
  work.check();if(!Array.isArray(gene.mappedSegments))return exons;
  // Keep native unsupported-shape errors/custom flatMap behavior unchanged.
  if(!Array.isArray(exons))return exons.flatMap(exon=>gene.mappedSegments.flatMap(segment=>{const value=exonProjection(exon,segment);return value?[value]:[];}));
  const result=[],length=exons.length;
  for(let index=0;index<length;index++){
    if(!(index in exons))continue;const exon=exons[index],segments=gene.mappedSegments,segmentLength=segments.length;
    for(let part=0;part<segmentLength;part++){
      const receipt=work.step('gene-exon-map');if(receipt){yield receipt;work.check();}
      if(!(part in segments))continue;const value=exonProjection(exon,segments[part]);if(value)result.push(value);
    }
  }
  work.check();return result;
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
