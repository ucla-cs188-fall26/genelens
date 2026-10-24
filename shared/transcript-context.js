import {mergeTranscriptDisplayRecords,transcriptSpanSegments} from './transcript-presentation.js';
import {transcriptSourceIdentity,transcriptDisplaySegments} from './transcript-display.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from './automatic-scene-gate.js';
import {bindSelectedEvidenceRecords} from './evidence-selected-source.js';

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
export function currentTranscriptModel(models,record){
 if(!record)return null;const key=record.sourceRecordKey??transcriptSourceIdentity(record);
 return models.find(model=>transcriptSourceIdentity(model)===key&&(!record.sourceRecordKey||record.sourceVersion==null||record.sourceVersion===(model.sourceVersion??model.transcriptSource?.sourceVersion))&&automaticGateCurrent(model[AUTOMATIC_PRESENTATION_GATE]))||null;
}
export function transcriptContextParts(model){
 return transcriptDisplaySegments(model).map(part=>({...part,track:model.track??model.transcriptSource?.track,sourceVersion:model.sourceVersion??model.transcriptSource?.sourceVersion,[AUTOMATIC_PRESENTATION_GATE]:model[AUTOMATIC_PRESENTATION_GATE]}));
}
export function currentTranscriptPart(models,record){
 const model=currentTranscriptModel(models,record);if(!model)return null;
 return transcriptContextParts(model).find(part=>part.id===record.id&&part.start===record.start&&part.end===record.end&&part.sourceRecordKey===record.sourceRecordKey)||null;
}
