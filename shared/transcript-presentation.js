import {transcriptSourceIdentity} from './transcript-display.js';
import {geneExons,geneExonsWork} from './gene-annotation.js';
import {projectionWorkControl} from './projection-work.js';

/** Visible source-backed spans, not the envelope across inserted draft bases. */
export function transcriptSpanSegments(gene){
  if(Array.isArray(gene.mappedSegments))return gene.mappedSegments;
  const start=Number(gene.details?.txStart??gene.details?.chromStart??gene.start);
  const end=Number(gene.details?.txEnd??gene.details?.chromEnd??gene.end);
  return Number.isFinite(start)&&Number.isFinite(end)&&end>start?[{start,end}]:[];
}

/** Reunite display fragments by immutable source identity, without filling gaps. */
export function mergeTranscriptDisplayRecords(records){
  const groups=new Map();
  for(const fragment of records){
    const gene=fragment.sourceRecordId?{...fragment,id:fragment.sourceRecordId}:fragment;
    const key=transcriptSourceIdentity(gene),previous=groups.get(key);
    if(!previous){groups.set(key,gene);continue;}
    if(Array.isArray(gene.mappedSegments)||Array.isArray(previous.mappedSegments)){
      const segments=[...(previous.mappedSegments||[]),...(gene.mappedSegments||[])];
      const unique=[...new Map(segments.map(segment=>[JSON.stringify(segment),segment])).values()].sort((a,b)=>a.start-b.start||a.end-b.end);
      const preferred=geneExons({...gene,mappedSegments:undefined}).length>geneExons({...previous,mappedSegments:undefined}).length?gene:previous;
      groups.set(key,{...preferred,mappedSegments:unique,start:unique[0]?.start??preferred.start,end:unique.at(-1)?.end??preferred.end});
    }else if(geneExons(gene).length>geneExons(previous).length)groups.set(key,gene);
  }
  return [...groups.values()];
}
export function* sortSegmentsWork(values,options){
  const work=projectionWorkControl(options),compare=(a,b)=>a.start-b.start||a.end-b.end;let ordinary=true;
  for(const value of values){
    const receipt=work.step('gene-merge-sort');if(receipt){yield receipt;work.check();}
    if(!value||typeof value.start!=='number'||typeof value.end!=='number'||!Number.isFinite(value.start)||!Number.isFinite(value.end))ordinary=false;
  }
  if(!ordinary){work.check();values.sort(compare);work.check();return values;}
  let input=values,output=new Array(values.length);
  for(let width=1;width<values.length;width*=2){
    for(let lower=0;lower<values.length;lower+=2*width){
      const middle=Math.min(lower+width,values.length),end=Math.min(lower+2*width,values.length);let left=lower,right=middle;
      for(let index=lower;index<end;index++){
        const receipt=work.step('gene-merge-sort');if(receipt){yield receipt;work.check();}
        output[index]=left<middle&&(right>=end||compare(input[left],input[right])<=0)?input[left++]:input[right++];
      }
    }
    [input,output]=[output,input];
  }
  work.check();return input;
}
export function* mergeTranscriptDisplayRecordsWork(records,options={}){
  const work=projectionWorkControl(options),groups=new Map();work.check();
  for(const fragment of records){
    const receipt=work.step('gene-merge-record');if(receipt){yield receipt;work.check();}
    const gene=fragment.sourceRecordId?{...fragment,id:fragment.sourceRecordId}:fragment;
    const key=transcriptSourceIdentity(gene),previous=groups.get(key);
    if(!previous){groups.set(key,gene);continue;}
    if(Array.isArray(gene.mappedSegments)||Array.isArray(previous.mappedSegments)){
      const segments=new Map();
      for(const values of [previous.mappedSegments||[],gene.mappedSegments||[]])for(const segment of values){
        const receipt=work.step('gene-merge-segment');if(receipt){yield receipt;work.check();}
        segments.set(JSON.stringify(segment),segment);
      }
      const retained=[];
      for(const segment of segments.values()){
        const receipt=work.step('gene-merge-segment');if(receipt){yield receipt;work.check();}
        retained.push(segment);
      }
      const unique=yield* sortSegmentsWork(retained,options);
      const geneParts=yield* geneExonsWork({...gene,mappedSegments:undefined},options),previousParts=yield* geneExonsWork({...previous,mappedSegments:undefined},options);
      const preferred=geneParts.length>previousParts.length?gene:previous;
      groups.set(key,{...preferred,mappedSegments:unique,start:unique[0]?.start??preferred.start,end:unique.at(-1)?.end??preferred.end});
    }else{
      const geneParts=yield* geneExonsWork(gene,options),previousParts=yield* geneExonsWork(previous,options);
      if(geneParts.length>previousParts.length)groups.set(key,gene);
    }
  }
  const result=[];
  for(const model of groups.values()){
    const receipt=work.step('gene-merge-output');if(receipt){yield receipt;work.check();}
    result.push(model);
  }
  work.check();return result;
}
