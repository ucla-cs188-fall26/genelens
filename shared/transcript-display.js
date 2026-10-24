import {geneExons} from './gene-annotation.js';
import {recordReferenceAnchor} from './record-reference-anchor.js';
import {bindSelectedEvidenceRecords} from './evidence-selected-source.js';

const interval=value=>Number.isSafeInteger(value?.start)&&Number.isSafeInteger(value?.end)&&value.start>=0&&value.end>value.start;
export function transcriptDisplayIdentity(feature){return String(feature.details?.transcriptModel?.id||feature.details?.name||feature.transcriptId||feature.sourceRecordId||feature.id||`${feature.name}:${feature.start}:${feature.end}`);}
function sourceIdentity(feature){const p=feature.provenance||{},context=feature.transcriptSource||{},model=feature.details?.transcriptModel;return {source:p.source??context.source??null,track:p.track??context.track??feature.track??null,version:p.sourceVersion??context.sourceVersion??model?.sourceVersion??feature.anchor?.revision??null};}
export function transcriptSourceIdentity(feature){
  if(feature.sourceRecordKey)return feature.sourceRecordKey;
  const source=sourceIdentity(feature),anchor=recordReferenceAnchor(feature),raw=feature.details||{};
  return JSON.stringify([feature.sourceRecordId??feature.id??null,transcriptDisplayIdentity(feature),source.source,source.track,source.version,anchor?.assembly??raw.genome??null,anchor?.contig??raw.chrom??null,anchor?.start??raw.txStart??raw.chromStart??feature.referenceStart??feature.start,anchor?.end??raw.txEnd??raw.chromEnd??feature.referenceEnd??feature.end]);
}
export const transcriptDisplayLabel=feature=>{const source=sourceIdentity(feature);return `${feature.name} · ${transcriptDisplayIdentity(feature)}${source.track?` · ${source.track}`:''}${source.version?` · ${source.version}`:''}`;};
export function prioritizeTranscripts(records,selected,limit){
  const identity=selected&&transcriptSourceIdentity(selected),index=identity==null?-1:records.findIndex(record=>transcriptSourceIdentity(record)===identity);
  return index>=limit?[records[index],...records.slice(0,limit-1)]:records.slice(0,limit);
}
/** Split only declared exon/CDS geometry. Source intervals and phases stay
 * immutable; editing projects each part through the existing reference map.
 * Unknown coding metadata is not evidence of a UTR or a noncoding transcript. */
export function transcriptDisplaySegments(feature){
  const raw=feature.details||{},model=feature.structuralAnnotation?.model||raw.transcriptModel,transcriptId=transcriptDisplayIdentity(feature),sourceRecordKey=transcriptSourceIdentity(feature),strand=model?.strand||feature.strand||raw.strand||'.';
  const exons=(model?.exons||geneExons({...feature,mappedSegments:undefined})).filter(interval).sort((a,b)=>a.start-b.start);
  const start=model?.cdsStart??raw.cdsStart,end=model?.cdsEnd??raw.cdsEnd;
  const bounded=start!==undefined&&end!==undefined&&start!==null&&end!==null&&start!==''&&end!==''&&Number.isSafeInteger(Number(start))&&Number.isSafeInteger(Number(end))&&Number(start)>=0&&Number(end)>=Number(start);
  const coding=Array.isArray(model?.cdsSegments)?model.cdsSegments.filter(interval):bounded&&Number(end)>Number(start)?[{start:Number(start),end:Number(end),phase:null}]:[];
  const stops=(model?.stopCodonSegments||[]).filter(interval);
  const known=bounded||Array.isArray(model?.cdsSegments),noncoding=known&&!coding.length&&(!model||model.status==='noncoding');
  const reference=recordReferenceAnchor(feature),parts=[];
  for(const [index,exon] of exons.entries()){
    const cuts=[...new Set([exon.start,exon.end,...[...coding,...stops].flatMap(part=>[Math.max(exon.start,Math.min(exon.end,part.start)),Math.max(exon.start,Math.min(exon.end,part.end))])])].sort((a,b)=>a-b);
    for(let i=0;i<cuts.length-1;i++){
      const sourceStart=cuts[i],sourceEnd=cuts[i+1],cds=coding.find(part=>part.start<=sourceStart&&part.end>=sourceEnd),stop=stops.find(part=>part.start<=sourceStart&&part.end>=sourceEnd);
      let segmentType=cds?'CDS':stop?'Stop codon':noncoding?'Noncoding exon':'Exon (coding unknown)';
      if(!cds&&!stop&&coding.length){
        const left=Math.min(...coding.map(part=>part.start),...stops.map(part=>part.start)),right=Math.max(...coding.map(part=>part.end),...stops.map(part=>part.end));
        if(sourceEnd<=left)segmentType=strand==='+'?'5′ UTR':strand==='-'?'3′ UTR':'UTR (orientation unknown)';
        else if(sourceStart>=right)segmentType=strand==='+'?'3′ UTR':strand==='-'?'5′ UTR':'UTR (orientation unknown)';
      }
      const phase=cds&&[0,1,2].includes(cds.phase)?cds.phase:null;
      const projections=Array.isArray(feature.mappedSegments)?feature.mappedSegments.flatMap(map=>{const left=Math.max(sourceStart,map.referenceStart),right=Math.min(sourceEnd,map.referenceEnd);if(right<=left||map.orientation&&!['+','-'].includes(map.orientation))return [];return [{start:map.orientation==='-'?map.end-(right-map.referenceStart):map.start+left-map.referenceStart,end:map.orientation==='-'?map.end-(left-map.referenceStart):map.start+right-map.referenceStart,referenceStart:left,referenceEnd:right,projectionOrientation:map.orientation||'+'}];}):[{start:sourceStart,end:sourceEnd,referenceStart:sourceStart,referenceEnd:sourceEnd}];
      for(const projected of projections){
        const sourceAnchor=reference?{...reference,start:projected.referenceStart,end:projected.referenceEnd,start0:projected.referenceStart,end0:projected.referenceEnd}:undefined;
        parts.push({id:`${sourceRecordKey}:exon:${index}:${sourceStart}:${sourceEnd}:${projected.start}`,name:`${feature.name||transcriptId} · ${transcriptId} · ${segmentType}`,kind:segmentType,segmentType,transcriptId,sourceRecordKey,provenance:feature.provenance,transcriptSource:feature.transcriptSource,strand,...projected,
          ...(sourceAnchor?{anchor:sourceAnchor,referenceAnchor:sourceAnchor}:{}),sourceFeatureAnchor:feature.anchor,
          description:`Transcript ${transcriptId}; strand ${strand}; source exon [${exon.start}, ${exon.end}); ${segmentType}. ${phase===null?'CDS phase not supplied for this part.':`Declared CDS phase ${phase} at source segment [${cds.start}, ${cds.end}); not recomputed for clipped fragments.`} Model status: ${model?.status??'not supplied'}.${model?.diagnostics?.length?` ${model.diagnostics.join(' ')}`:''} Reference annotation, not a prediction from edited DNA.`,
          details:{gene:feature.name,transcriptId,sourceRecordKey,source:sourceIdentity(feature),strand,segmentType,exon:{...exon},exonOrdinal:strand==='-'?exons.length-index:strand==='+'?index+1:null,sourceSegment:{start:sourceStart,end:sourceEnd},phase,phaseSource:cds?{start:cds.start,end:cds.end,sourceRecordId:cds.sourceRecordId??null}:null,transcriptStatus:model?.status??'not supplied',diagnostics:model?.diagnostics||[],sourceRecord:raw},
        });
      }
    }
  }
  return bindSelectedEvidenceRecords(parts,feature);
}
