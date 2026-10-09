import {transcriptSourceIdentity} from './transcript-display.js';
import {geneExons} from './gene-annotation.js';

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
