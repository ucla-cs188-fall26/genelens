import {projectionWorkControl} from '../shared/projection-work.js';
import {mergeTranscriptDisplayRecordsWork,transcriptSpanSegments} from '../shared/transcript-presentation.js';
import {bindSelectedEvidenceRecordsWork} from '../shared/evidence-selected-source.js';
import {transcriptSourceIdentity} from '../shared/transcript-display.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';

// Inputs are the actual immutable-on-publication scene graphs. Legacy public
// synchronous helpers retain their original native array/getter semantics.
export function* collectGeneStructureModelsWork({state,data,chromosomeOverview},options={}){
  const work=projectionWorkControl(options),records=[];
  work.check();
  const matches=chromosomeOverview?.genome===state.genome&&chromosomeOverview?.chrom===state.chrom&&state.overlays?.genes!==false&&state.overlays?.[chromosomeOverview.track?.id]!==false;
  if(matches){
    const genes=chromosomeOverview.genes||[];
    for(let i=0,length=genes.length;i<length;i++){
      const receipt=work.step('gene-catalogue-overview');if(receipt){yield receipt;work.check();}
      // Original map skips holes, then spread materializes them as undefined.
      // Keep the ensuing original merge error rather than silently dropping it.
      records.push(i in genes?{...genes[i],transcriptSource:{track:chromosomeOverview.track?.id,source:chromosomeOverview.track?.source,sourceVersion:chromosomeOverview.sourceVersion}}:undefined);
    }
  }
  const tracks=data?.tracks||[];
  for(let i=0,length=tracks.length;i<length;i++){
    const receipt=work.step('gene-catalogue-track');if(receipt){yield receipt;work.check();}
    if(!(i in tracks))continue;
    const track=tracks[i];
    if(track.kind!=='genes'||state.overlays?.genes===false||state.overlays?.[track.id]===false)continue;
    const features=track.features||[],mapped=new Array(features.length);
    for(let j=0,count=features.length;j<count;j++){
      const receipt=work.step('gene-catalogue-record');if(receipt){yield receipt;work.check();}
      if(j in features){const gene=features[j];mapped[j]={...gene,transcriptSource:{track:track.id,source:track.source,sourceVersion:track.sourceVersion},[AUTOMATIC_PRESENTATION_GATE]:gene[AUTOMATIC_PRESENTATION_GATE]??track[AUTOMATIC_PRESENTATION_GATE]};}
    }
    const bound=yield* bindSelectedEvidenceRecordsWork(mapped,track,options);
    for(let j=0,count=bound.length;j<count;j++){
      const receipt=work.step('gene-catalogue-record');if(receipt){yield receipt;work.check();}
      if(j in bound)records.push(bound[j]);
    }
  }
  work.check();
  return yield* mergeTranscriptDisplayRecordsWork(records,options);
}

function* sortByDistance(values,center,options){
  const work=projectionWorkControl(options),compare=(a,b)=>Math.abs((a.start+a.end)/2-center)-Math.abs((b.start+b.end)/2-center);
  let ordinary=typeof center==='number'&&Number.isFinite(center);
  for(const value of values){
    const receipt=work.step('gene-catalogue-sort');if(receipt){yield receipt;work.check();}
    if(typeof value.start!=='number'||typeof value.end!=='number'||!Number.isFinite(value.start)||!Number.isFinite(value.end)||!Number.isFinite(value.start+value.end)||!Number.isFinite(Math.abs((value.start+value.end)/2-center)))ordinary=false;
  }
  // Preserve native comparator behavior for unusual imported numeric shapes.
  // This fallback remains atomic and is not a responsiveness claim.
  if(!ordinary){work.check();values.sort(compare);work.check();return values;}
  let source=values,target=new Array(values.length);
  for(let width=1;width<values.length;width*=2){
    for(let start=0;start<values.length;start+=2*width){
      const middle=Math.min(start+width,values.length),end=Math.min(start+2*width,values.length);let left=start,right=middle;
      for(let index=start;index<end;index++){
        const receipt=work.step('gene-catalogue-sort');if(receipt){yield receipt;work.check();}
        target[index]=right>=end||left<middle&&compare(source[left],source[right])<=0?source[left++]:source[right++];
      }
    }
    [source,target]=[target,source];
  }
  work.check();return source;
}

export function* projectGeneStructureModelsWork(catalogue,{min,max,center,selected},options={}){
  const work=projectionWorkControl(options),visible=[];work.check();
  for(const gene of catalogue){
    let matches=false;const spans=transcriptSpanSegments(gene);
    for(let i=0,length=spans.length;i<length;i++){
      const receipt=work.step('gene-catalogue-span');if(receipt){yield receipt;work.check();}
      if(i in spans&&spans[i].end>min&&spans[i].start<max){matches=true;break;}
    }
    // Empty-span records still consume bounded cooperative work.
    const receipt=work.step('gene-catalogue-span');if(receipt){yield receipt;work.check();}
    if(matches)visible.push(gene);
  }
  const genes=yield* sortByDistance(visible,center,options);
  const identity=selected&&transcriptSourceIdentity(selected);let index=-1;
  if(identity!=null)for(let i=0;i<genes.length;i++){
    const receipt=work.step('gene-catalogue-selection');if(receipt){yield receipt;work.check();}
    if(transcriptSourceIdentity(genes[i])===identity){index=i;break;}
  }
  work.check();return {genes,displayed:index>=2?[genes[index],...genes.slice(0,1)]:genes.slice(0,2)};
}
