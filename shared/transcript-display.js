import {geneExons,geneExonsWork} from './gene-annotation.js';
import {recordReferenceAnchor} from './record-reference-anchor.js';
import {bindSelectedEvidenceRecords,bindSelectedEvidenceRecordsWork} from './evidence-selected-source.js';
import {projectionWorkControl} from './projection-work.js';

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

function* partIntervalsWork(values,phase,options){
  const work=projectionWorkControl(options),result=[];work.check();
  for(let index=0,length=values.length;index<length;index++){
    const receipt=work.step(phase);if(receipt){yield receipt;work.check();}
    if(index in values&&interval(values[index]))result.push(values[index]);
  }
  work.check();return result;
}

// Both callers sort fresh arrays of validated finite genomic integers. Other
// public synchronous input semantics stay in the unchanged legacy export.
function* partSortWork(values,compare,options){
  const work=projectionWorkControl(options);let source=values,target=new Array(values.length);work.check();
  for(let width=1;width<values.length;width*=2){
    for(let start=0;start<values.length;start+=width*2){
      const middle=Math.min(start+width,values.length),end=Math.min(start+width*2,values.length);let left=start,right=middle;
      for(let index=start;index<end;index++){
        const receipt=work.step('transcript-part-sort');if(receipt){yield receipt;work.check();}
        target[index]=right>=end||left<middle&&compare(source[left],source[right])<=0?source[left++]:source[right++];
      }
    }
    [source,target]=[target,source];
  }
  work.check();return source;
}

function* coveringPartWork(values,start,end,options){
  const work=projectionWorkControl(options);work.check();
  for(const part of values){
    const receipt=work.step('transcript-part-find');if(receipt){yield receipt;work.check();}
    if(part.start<=start&&part.end>=end)return part;
  }
  work.check();return undefined;
}

/** Same original source-backed part records, with checkpoints inside one model.
 * This Work API consumes the immutable-on-publication model contract; it does
 * not certify arbitrary accessors or change the legacy synchronous export. */
export function* transcriptDisplaySegmentsWork(feature,options={}){
  const work=projectionWorkControl(options);work.check();
  const raw=feature.details||{},model=feature.structuralAnnotation?.model||raw.transcriptModel,transcriptId=transcriptDisplayIdentity(feature),sourceRecordKey=transcriptSourceIdentity(feature),strand=model?.strand||feature.strand||raw.strand||'.';
  const sourceExons=model?.exons||(yield* geneExonsWork({...feature,mappedSegments:undefined},options));
  const filtered=yield* partIntervalsWork(sourceExons,'transcript-part-exons',options);
  const exons=yield* partSortWork(filtered,(a,b)=>a.start-b.start,options);
  const start=model?.cdsStart??raw.cdsStart,end=model?.cdsEnd??raw.cdsEnd;
  const bounded=start!==undefined&&end!==undefined&&start!==null&&end!==null&&start!==''&&end!==''&&Number.isSafeInteger(Number(start))&&Number.isSafeInteger(Number(end))&&Number(start)>=0&&Number(end)>=Number(start);
  const coding=Array.isArray(model?.cdsSegments)?yield* partIntervalsWork(model.cdsSegments,'transcript-part-coding',options):bounded&&Number(end)>Number(start)?[{start:Number(start),end:Number(end),phase:null}]:[];
  const stops=yield* partIntervalsWork(model?.stopCodonSegments||[],'transcript-part-stops',options);
  const known=bounded||Array.isArray(model?.cdsSegments),noncoding=known&&!coding.length&&(!model||model.status==='noncoding');
  const reference=recordReferenceAnchor(feature),parts=[];
  for(const [index,exon] of exons.entries()){
    const cutSet=new Set([exon.start,exon.end]);
    for(const group of [coding,stops])for(const part of group){
      const receipt=work.step('transcript-part-cuts');if(receipt){yield receipt;work.check();}
      cutSet.add(Math.max(exon.start,Math.min(exon.end,part.start)));cutSet.add(Math.max(exon.start,Math.min(exon.end,part.end)));
    }
    const unsorted=[];
    for(const cut of cutSet){const receipt=work.step('transcript-part-cuts');if(receipt){yield receipt;work.check();}unsorted.push(cut);}
    const cuts=yield* partSortWork(unsorted,(a,b)=>a-b,options);
    for(let i=0;i<cuts.length-1;i++){
      const sourceStart=cuts[i],sourceEnd=cuts[i+1],cds=yield* coveringPartWork(coding,sourceStart,sourceEnd,options),stop=yield* coveringPartWork(stops,sourceStart,sourceEnd,options);
      let segmentType=cds?'CDS':stop?'Stop codon':noncoding?'Noncoding exon':'Exon (coding unknown)';
      if(!cds&&!stop&&coding.length){
        const starts=[],ends=[];
        for(const group of [coding,stops])for(const part of group){
          const receipt=work.step('transcript-part-bounds');if(receipt){yield receipt;work.check();}starts.push(part.start);ends.push(part.end);
        }
        // Retain original native spread behavior/errors. This final native
        // reduction is an explicit atomic boundary, not a hidden speed claim.
        work.check();const left=Math.min(...starts),right=Math.max(...ends);work.check();
        if(sourceEnd<=left)segmentType=strand==='+'?'5′ UTR':strand==='-'?'3′ UTR':'UTR (orientation unknown)';
        else if(sourceStart>=right)segmentType=strand==='+'?'3′ UTR':strand==='-'?'5′ UTR':'UTR (orientation unknown)';
      }
      const phase=cds&&[0,1,2].includes(cds.phase)?cds.phase:null,projections=[];
      if(Array.isArray(feature.mappedSegments)){
        for(let mapIndex=0,length=feature.mappedSegments.length;mapIndex<length;mapIndex++){
          const receipt=work.step('transcript-part-map');if(receipt){yield receipt;work.check();}
          if(!(mapIndex in feature.mappedSegments))continue;
          const map=feature.mappedSegments[mapIndex],left=Math.max(sourceStart,map.referenceStart),right=Math.min(sourceEnd,map.referenceEnd);
          if(right<=left||map.orientation&&!['+','-'].includes(map.orientation))continue;
          projections.push({start:map.orientation==='-'?map.end-(right-map.referenceStart):map.start+left-map.referenceStart,end:map.orientation==='-'?map.end-(left-map.referenceStart):map.start+right-map.referenceStart,referenceStart:left,referenceEnd:right,projectionOrientation:map.orientation||'+'});
        }
      }else projections.push({start:sourceStart,end:sourceEnd,referenceStart:sourceStart,referenceEnd:sourceEnd});
      for(const projected of projections){
        const receipt=work.step('transcript-part-output');if(receipt){yield receipt;work.check();}
        const sourceAnchor=reference?{...reference,start:projected.referenceStart,end:projected.referenceEnd,start0:projected.referenceStart,end0:projected.referenceEnd}:undefined;
        parts.push({id:`${sourceRecordKey}:exon:${index}:${sourceStart}:${sourceEnd}:${projected.start}`,name:`${feature.name||transcriptId} · ${transcriptId} · ${segmentType}`,kind:segmentType,segmentType,transcriptId,sourceRecordKey,provenance:feature.provenance,transcriptSource:feature.transcriptSource,strand,...projected,
          ...(sourceAnchor?{anchor:sourceAnchor,referenceAnchor:sourceAnchor}:{}),sourceFeatureAnchor:feature.anchor,
          description:`Transcript ${transcriptId}; strand ${strand}; source exon [${exon.start}, ${exon.end}); ${segmentType}. ${phase===null?'CDS phase not supplied for this part.':`Declared CDS phase ${phase} at source segment [${cds.start}, ${cds.end}); not recomputed for clipped fragments.`} Model status: ${model?.status??'not supplied'}.${model?.diagnostics?.length?` ${model.diagnostics.join(' ')}`:''} Reference annotation, not a prediction from edited DNA.`,
          details:{gene:feature.name,transcriptId,sourceRecordKey,source:sourceIdentity(feature),strand,segmentType,exon:{...exon},exonOrdinal:strand==='-'?exons.length-index:strand==='+'?index+1:null,sourceSegment:{start:sourceStart,end:sourceEnd},phase,phaseSource:cds?{start:cds.start,end:cds.end,sourceRecordId:cds.sourceRecordId??null}:null,transcriptStatus:model?.status??'not supplied',diagnostics:model?.diagnostics||[],sourceRecord:raw},
        });
      }
    }
  }
  work.check();return yield* bindSelectedEvidenceRecordsWork(parts,feature,options);
}
