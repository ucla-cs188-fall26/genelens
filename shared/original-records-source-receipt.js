import {declaredSourceVersion} from './local-layer-state.js';
import {sourceSettingsIdentity} from './overlay-settings.js';
const hard=new Set(['edit','batch','load','restore','browse']);
const fields=state=>[state?.genome,state?.chrom,state?.start,state?.end,state?.sequence,state?.reference,state?.source,state?.sequenceRevision?.id,state&&declaredSourceVersion(state)];
const equal=(a,b)=>a.length===b.length&&a.every((value,index)=>Object.is(value,b[index]));
function header(track){
 const identity=sourceSettingsIdentity(track);
 if(!identity)return null;
 const values=[track.id,track.label??null,track.type??null,track.kind??null,track.units??track.metadata?.units??null];
 if(values.some(value=>value!==null&&!['string','number','boolean'].includes(typeof value)))return null;
 return {id:track.id,key:JSON.stringify([...values,identity])};
}
function heads(state){
 const tracks=new Map();let known=Array.isArray(state?.tracks);
 if(known)for(const track of state.tracks){const row=header(track);if(!row||tracks.has(row.id)){known=false;continue;}tracks.set(row.id,row.key);}
 const intents=new Map(tracks);if(state?.trackIntents!=null){intents.clear();if(!Array.isArray(state.trackIntents))known=false;else for(const track of state.trackIntents){const row=header(track);if(!row||intents.has(row.id)){known=false;continue;}intents.set(row.id,row.key);}}
 const overlays=state?.overlays,visibility=overlays&&typeof overlays==='object'&&!Array.isArray(overlays)?new Map(Object.entries(overlays)):null;
 if(!visibility||[...visibility.values()].some(value=>typeof value!=='boolean'))known=false;
 return {tracks,intents,visibility:visibility??new Map(),known,unknownTracks:known?null:state?.tracks,unknownIntents:known?null:state?.trackIntents,unknownOverlays:known?null:overlays};
}
const key=head=>JSON.stringify([[...head.tracks].sort(([a],[b])=>a.localeCompare(b)),[...head.intents].sort(([a],[b])=>a.localeCompare(b)),[...head.visibility].sort(([a],[b])=>a.localeCompare(b))]);
/** Inspection-only metadata receipt, not a source/measurement eligibility gate.
 * Prefix validation is O(events); originals/features/DNA contents are not read.
 */
export function advanceOriginalRecordsSourceReceipt(previous,work,historyIndex=null){
 try{
  const revision=work?.revision,events=work?.events;
  if(typeof work?.id!=='string'||!work.state||!Number.isSafeInteger(revision)||revision<0||!Array.isArray(events)||events.length<revision||historyIndex!==null&&(!Number.isSafeInteger(historyIndex)||historyIndex<0||historyIndex>revision))return null;
  const prefix=[],ids=new Set();for(let index=0;index<revision;index++){const event=events[index];if(typeof event?.id!=='string'||!event.id||ids.has(event.id)||typeof event.type!=='string'||!event.type)return null;ids.add(event.id);prefix.push(event.id);}
  const currentFields=fields(work.state),initialFields=fields(work.initial),actual=heads(work.state),actualKey=key(actual);
  let epoch=previous?.epoch??{},sequenceEpoch=previous?.sequenceEpoch??{};
  if(previous){
   if(previous.workspaceId!==work.id||previous.historyIndex!==historyIndex||revision<previous.revision||!previous.prefix.every((id,index)=>prefix[index]===id))return null;
   const head={tracks:new Map(previous.head.tracks),intents:new Map(previous.head.intents),visibility:new Map(previous.head.visibility)};let sequenceChanged=!equal(previous.fields,currentFields)||!equal(previous.initialFields,initialFields),changed=sequenceChanged;
   for(const event of events.slice(previous.revision,revision)){
    if(hard.has(event.type)||event.importRestore!==undefined){sequenceChanged=true;changed=true;continue;}
    if(!['track','removeTrack','overlay'].includes(event.type))continue;
    if(!previous.head.known||!actual.known){changed=true;continue;}
    const before=key(head),payload=event.payload;
    if(event.type==='track'){const row=header(payload);if(!row){changed=true;continue;}head.tracks.set(row.id,row.key);head.intents.set(row.id,row.key);head.visibility.set(row.id,true);}
    else if(event.type==='removeTrack'){if(typeof payload?.id!=='string'){changed=true;continue;}head.tracks.delete(payload.id);head.intents.delete(payload.id);head.visibility.delete(payload.id);}
    else{if(typeof payload?.key!=='string'||typeof payload.enabled!=='boolean'){changed=true;continue;}head.visibility.set(payload.key,payload.enabled);}
    if(key(head)!==before)changed=true;
   }
   if(actualKey!==key(head)||previous.head.known!==actual.known||!actual.known&&(previous.head.unknownTracks!==actual.unknownTracks||previous.head.unknownIntents!==actual.unknownIntents||previous.head.unknownOverlays!==actual.unknownOverlays))changed=true;
   if(changed)epoch={};
   if(sequenceChanged)sequenceEpoch={};
  }
  return {workspaceId:work.id,historyIndex,revision,prefix,fields:currentFields,initialFields,head:actual,epoch,sequenceEpoch};
 }catch{return null;}
}
