import {mergeTranscriptDisplayRecords,mergeTranscriptDisplayRecordsWork,transcriptSpanSegments} from './transcript-presentation.js';
import {transcriptSourceIdentity,transcriptDisplaySegments,transcriptDisplaySegmentsWork} from './transcript-display.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from './automatic-scene-gate.js';
import {bindSelectedEvidenceRecords,bindSelectedEvidenceRecordsWork} from './evidence-selected-source.js';
import {projectionWorkControl} from './projection-work.js';

// A current-source presentation projection, never a second scientific store.
export function transcriptContextModels(tracks,{min,max,overlays={},overview=null}={}){
 const records=[];
 if(overview&&overlays.genes!==false&&overlays[overview.track?.id]!==false)for(const feature of overview.genes||[])records.push({...feature,transcriptSource:{track:overview.track?.id,source:overview.track?.source,sourceVersion:overview.sourceVersion},[AUTOMATIC_PRESENTATION_GATE]:feature[AUTOMATIC_PRESENTATION_GATE]??overview.track?.[AUTOMATIC_PRESENTATION_GATE]});
 for(const track of tracks||[]){
  if(track.kind!=='genes'||overlays[track.id]===false||overlays[track.kind]===false)continue;
  const sourceRecords=[];
  for(const feature of [...(track.features||[]),...(track.overflow||[])]){
   if(feature.geometry==='summary')continue;
   sourceRecords.push({...feature,start:feature.recordStart??feature.start,end:feature.recordEnd??feature.end,transcriptSource:{track:track.id,source:track.source,sourceVersion:track.sourceVersion},[AUTOMATIC_PRESENTATION_GATE]:feature[AUTOMATIC_PRESENTATION_GATE]??track[AUTOMATIC_PRESENTATION_GATE]});
  }
  for(const record of bindSelectedEvidenceRecords(sourceRecords,track))records.push(record);
 }
 return mergeTranscriptDisplayRecords(records).filter(model=>transcriptSpanSegments(model).some(part=>part.end>min&&part.start<max));
}

/** Full canonical source catalogue, distinct from nearest-model scene display.
 * Published immutable model/track graphs retain all original overflow records.
 * Legacy synchronous exports above remain unchanged for native exotic inputs. */
export function* collectTranscriptContextModelsWork(tracks,{overlays={},overview=null}={},options={}){
 const work=projectionWorkControl(options),records=[];work.check();
 if(overview&&overlays.genes!==false&&overlays[overview.track?.id]!==false){
  for(const feature of overview.genes||[]){
   const receipt=work.step('canonical-overview');if(receipt){yield receipt;work.check();}
   records.push({...feature,transcriptSource:{track:overview.track?.id,source:overview.track?.source,sourceVersion:overview.sourceVersion},[AUTOMATIC_PRESENTATION_GATE]:feature[AUTOMATIC_PRESENTATION_GATE]??overview.track?.[AUTOMATIC_PRESENTATION_GATE]});
  }
 }
 for(const track of tracks||[]){
  const receipt=work.step('canonical-track');if(receipt){yield receipt;work.check();}
  if(track.kind!=='genes'||overlays[track.id]===false||overlays[track.kind]===false)continue;
  const sourceRecords=[];
  // Original spread materializes array holes as undefined. Iteration preserves
  // its native malformed-record error, rather than silently skipping a record.
  for(const group of [track.features||[],track.overflow||[]])for(const feature of group){
   const receipt=work.step('canonical-record');if(receipt){yield receipt;work.check();}
   if(feature.geometry==='summary')continue;
   sourceRecords.push({...feature,start:feature.recordStart??feature.start,end:feature.recordEnd??feature.end,transcriptSource:{track:track.id,source:track.source,sourceVersion:track.sourceVersion},[AUTOMATIC_PRESENTATION_GATE]:feature[AUTOMATIC_PRESENTATION_GATE]??track[AUTOMATIC_PRESENTATION_GATE]});
  }
  const bound=yield* bindSelectedEvidenceRecordsWork(sourceRecords,track,options);
  for(const record of bound){
   const receipt=work.step('canonical-collect');if(receipt){yield receipt;work.check();}
   records.push(record);
  }
 }
 work.check();return yield* mergeTranscriptDisplayRecordsWork(records,options);
}

export function* projectTranscriptContextModelsWork(models,{min,max}={},options={}){
 const work=projectionWorkControl(options),visible=[];work.check();
 for(const model of models){
  let matches=false;const spans=transcriptSpanSegments(model);
  for(let index=0,length=spans.length;index<length;index++){
   const receipt=work.step('canonical-span');if(receipt){yield receipt;work.check();}
   if(index in spans&&spans[index].end>min&&spans[index].start<max){matches=true;break;}
  }
  const receipt=work.step('canonical-span');if(receipt){yield receipt;work.check();}
  if(matches)visible.push(model);
 }
 work.check();return visible;
}

export function* transcriptContextModelsWork(tracks,projection={},options={}){
 const models=yield* collectTranscriptContextModelsWork(tracks,projection,options);
 return yield* projectTranscriptContextModelsWork(models,projection,options);
}
export function currentTranscriptModel(models,record){
 if(!record)return null;const key=record.sourceRecordKey??transcriptSourceIdentity(record);
 return models.find(model=>transcriptSourceIdentity(model)===key&&(!record.sourceRecordKey||record.sourceVersion==null||record.sourceVersion===(model.sourceVersion??model.transcriptSource?.sourceVersion))&&automaticGateCurrent(model[AUTOMATIC_PRESENTATION_GATE]))||null;
}
export function transcriptContextParts(model){
 return transcriptDisplaySegments(model).map(part=>({...part,track:model.track??model.transcriptSource?.track,sourceVersion:model.sourceVersion??model.transcriptSource?.sourceVersion,[AUTOMATIC_PRESENTATION_GATE]:model[AUTOMATIC_PRESENTATION_GATE]}));
}
export function* transcriptContextPartsWork(model,options={}){
 const prepared=yield* prepareTranscriptContextPartsWork(model,options);return prepared.parts;
}
// One enumeration, two original consumer shapes. Geometry must not gain the
// canonical menu wrapper's track/version/scientific fields on its payload.
export function* prepareTranscriptContextPartsWork(model,options={}){
 const work=projectionWorkControl(options),segments=yield* transcriptDisplaySegmentsWork(model,options),result=[];
 for(const part of segments){
  const receipt=work.step('canonical-part-wrap');if(receipt){yield receipt;work.check();}
  result.push({...part,track:model.track??model.transcriptSource?.track,sourceVersion:model.sourceVersion??model.transcriptSource?.sourceVersion,[AUTOMATIC_PRESENTATION_GATE]:model[AUTOMATIC_PRESENTATION_GATE]});
 }
 work.check();return {segments,parts:result};
}
export function currentTranscriptPart(models,record){
 const model=currentTranscriptModel(models,record);if(!model)return null;
 return transcriptContextParts(model).find(part=>part.id===record.id&&part.start===record.start&&part.end===record.end&&part.sourceRecordKey===record.sourceRecordKey)||null;
}
