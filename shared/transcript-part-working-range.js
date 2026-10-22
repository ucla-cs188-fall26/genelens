import {projectImportedTracks} from './import-source-context.js';
import {customGeneOverview} from './custom-gene-overview.js';
import {mergeTranscriptDisplayRecords} from './transcript-presentation.js';
import {transcriptSourceIdentity} from './transcript-display.js';
import {transcriptContextParts} from './transcript-context.js';
import {resolveFeatureContext} from './feature-context.js';
import {declaredSourceVersion} from './local-layer-state.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from './automatic-scene-gate.js';

const same=(a,b)=>a===b||!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(key=>Object.hasOwn(b,key)&&same(a[key],b[key]));
// Reconstruct source membership on every explicit request. A supplied JSON key
// or derived display ID is a lookup hint, never a biological authority/cache.
export function transcriptPartWorkingRange(feature,state){
 if(typeof feature.sourceRecordKey!=='string'||!feature.sourceRecordKey||['unmapped','stale','deleted-target'].includes(feature.mappingStatus)||!automaticGateCurrent(feature[AUTOMATIC_PRESENTATION_GATE]))return null;
 const trackId=feature.track??feature.transcriptSource?.track??feature.details?.source?.track,tracks=(state.tracks||[]).filter(track=>track.id===trackId);if(tracks.length!==1)return null;const track=tracks[0];
 if(feature.sourceVersion!=null&&feature.sourceVersion!==declaredSourceVersion(track)||!automaticGateCurrent(track[AUTOMATIC_PRESENTATION_GATE]))return null;
 const original=Array.isArray(track.features)?track.features:track.features&&typeof track.features==='object'?[track.features]:[],ids=new Set();for(const record of original){if(record.id!=null&&ids.has(record.id))return null;if(record.id!=null)ids.add(record.id);}
 const normalized=Array.isArray(track.features)?track:{...track,features:original},projected=projectImportedTracks([normalized],state)[0],records=(Array.isArray(projected?.features)?projected.features:[]).filter(record=>track.kind==='genes'||!!record.details?.transcriptModel).map(record=>({...record,start:record.recordStart??record.start,end:record.recordEnd??record.end,transcriptSource:{track:track.id,source:track.source,sourceVersion:track.sourceVersion},[AUTOMATIC_PRESENTATION_GATE]:record[AUTOMATIC_PRESENTATION_GATE]??track[AUTOMATIC_PRESENTATION_GATE]}));
 // Match the actual producer shape, then verify all of its metadata below.
 // The conventional overview deliberately has no injected transcriptSource;
 // mixing these two legitimate wrappers would manufacture ambiguity.
 const models=feature.transcriptSource!==undefined?mergeTranscriptDisplayRecords(records):state.genome==='custom'?(customGeneOverview(state)?.genes||[]).filter(record=>record.track===track.id):[];
 const candidates=[];
 for(const model of models){if(transcriptSourceIdentity(model)!==feature.sourceRecordKey||!automaticGateCurrent(model[AUTOMATIC_PRESENTATION_GATE]))continue;const identity=resolveFeatureContext(model,state);if(identity.status!=='available'||identity.genome!==state.genome||identity.chrom!==state.chrom)continue;for(const part of transcriptContextParts(model))if(part.id===feature.id)candidates.push(part);}
 if(!candidates.length)return null;const canonical=candidates[0];
 // Multiple reconstruction paths can describe the same current part. Conflicts
 // are ambiguous; identical path duplicates are not additional source records.
 if(candidates.some(part=>!same(part,canonical)))return null;
 for(const key of ['id','sourceRecordKey','start','end','referenceStart','referenceEnd','projectionOrientation','kind','segmentType','transcriptId','strand','anchor','referenceAnchor','sourceFeatureAnchor','transcriptSource','provenance','details','mappedSegments','mappingStatus','sourceRecordId','coordinateDomain'])if(!same(feature[key],canonical[key]))return null;
 if(feature.track!==undefined&&feature.track!==canonical.track||feature.sourceVersion!==undefined&&feature.sourceVersion!==canonical.sourceVersion)return null;
 const context=resolveFeatureContext(canonical,state);if(context.status!=='available'||context.genome!==state.genome||context.chrom!==state.chrom)return null;
 for(const [key,value]of [['genome',context.genome],['assembly',context.genome],['chrom',context.chrom],['contig',context.chrom],['domain',context.domain]])if(feature[key]!==undefined&&feature[key]!==value)return null;
 // These are the current projected part's coordinates, not an unverified
 // reference subtraction. Gene strand '-' remains legitimate and unchanged.
 const start=canonical.start-state.start,end=canonical.end-state.start;return Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>start&&end<=state.sequence.length?{start,end}:null;
}
