import {sourceSettingsIdentity} from './overlay-settings.js';
import {declaredSourceVersion} from './local-layer-state.js';
const sourceEvents=new Set(['track','removeTrack','overlay','edit','batch','load','restore','browse']);
/** Validate the complete admitted receipt prefix, not only the last source row.
 * History selects its own prefix; later head receipts are not historical data. */
export function evidenceScaleReceiptEpoch(work,historyIndex=null){
 try{
  const revision=work?.revision,events=work?.events,end=historyIndex??revision;
  if(!Number.isInteger(revision)||revision<0||!Array.isArray(events)||events.length<revision||!Number.isInteger(end)||end<0||end>revision)return null;
  let epoch='';const ids=new Set();
  for(let index=0;index<revision;index++){
   const event=events[index];if(!event||typeof event.id!=='string'||!event.id||typeof event.type!=='string'||!event.type||ids.has(event.id))return null;ids.add(event.id);
   if(index<end&&sourceEvents.has(event.type))epoch=event.id;
  }
  return epoch;
 }catch{return null;}
}
function entry(track){
 const identity=sourceSettingsIdentity(track),units=track?.units??track?.metadata?.units;
 if(!identity||typeof track.id!=='string'||![track.type,track.kind].every(value=>value==null||typeof value==='string'))throw Error('Invalid source header');
 return {id:track.id,kind:track.kind,key:JSON.stringify([track.id,typeof track.label==='string'?track.label:track.id,track.type??null,track.kind??null,typeof units==='string'?units:null,identity])};
}
function mapTracks(tracks){
 if(!Array.isArray(tracks))throw Error('Invalid source list');const rows=new Map();for(const track of tracks){const row=entry(track);if(rows.has(row.id))throw Error('Ambiguous source ID');rows.set(row.id,row);}return rows;
}
function heads(state){
 if(!state?.overlays||typeof state.overlays!=='object'||Array.isArray(state.overlays))throw Error('Invalid visibility');
 const overlays=new Map(Object.entries(state.overlays));if([...overlays.values()].some(value=>typeof value!=='boolean'))throw Error('Invalid visibility value');
 const tracks=mapTracks(state.tracks),hasIntents=state.trackIntents!=null,intents=hasIntents?mapTracks(state.trackIntents):new Map();return {tracks,intents,hasIntents,overlays};
}
const sorted=map=>[...map].sort(([a],[b])=>a.localeCompare(b));
function signature(head){const intents=head.intents.size?head.intents:head.tracks;return JSON.stringify([sorted(head.tracks).map(([id,row])=>[id,row.key]),sorted(head.overlays),sorted(intents).filter(([id,row])=>head.overlays.get(id)!==false&&head.overlays.get(row.kind)!==false).map(([id,row])=>[id,row.key])]);}
function initialSource(state){if(!state)throw Error('Missing initial source');return {fields:[state.genome,state.chrom,state.start,state.end,state.sequence,state.reference,state.source,state.sequenceRevision?.id,declaredSourceVersion(state)],headKey:signature(heads(state))};}
/** Advance only metadata through NEW receipts from the last committed anchor.
 * A-to-B-to-A latches a changed receipt; scale/materialization/order alone do not.
 * No sequence, features, measurements or full scientific payload are replayed. */
export function advanceEvidenceScaleReceipt(previous,work,historyIndex=null){
 try{
  if(evidenceScaleReceiptEpoch(work,historyIndex)===null)return null;
  const actual=heads(work.state),actualKey=signature(actual),initial=initialSource(work.initial),revision=work.revision,prefix=work.events.slice(0,revision).map(event=>event.id);
  const continuing=previous&&previous.workspaceId===work.id&&previous.historyIndex===historyIndex;
  let epoch=continuing?previous.epoch:evidenceScaleReceiptEpoch(work,historyIndex);
  if(continuing){
   if(previous.initial.headKey!==initial.headKey||!previous.initial.fields.every((value,index)=>Object.is(value,initial.fields[index])))return null;
   if(revision<previous.revision||!previous.prefix.every((id,index)=>prefix[index]===id))return null;
   const head={tracks:new Map(previous.head.tracks),intents:new Map(previous.head.intents),hasIntents:previous.head.hasIntents,overlays:new Map(previous.head.overlays)};let hard=false;
   for(const event of work.events.slice(previous.revision,revision)){
    if(!sourceEvents.has(event.type))continue;
    if(hard||['browse','edit','batch','load','restore'].includes(event.type)||event.importRestore!==undefined){epoch=event.id;hard=true;continue;}
    const before=signature(head),payload=event.payload;
    if(event.type==='track'){
     const row=entry(payload);head.tracks.delete(row.id);head.tracks.set(row.id,row);
     if(!head.hasIntents)head.intents=new Map(head.tracks);head.intents.delete(row.id);head.intents.set(row.id,row);head.hasIntents=true;head.overlays.set(row.id,true);
    }else if(event.type==='removeTrack'){
     if(typeof payload?.id!=='string')return null;head.tracks.delete(payload.id);head.intents.delete(payload.id);head.overlays.delete(payload.id);
    }else if(event.type==='overlay'){
     if(typeof payload?.key!=='string'||typeof payload.enabled!=='boolean'||!head.overlays.has(payload.key)&&!head.tracks.has(payload.key))return null;head.overlays.set(payload.key,payload.enabled);
    }
    if(signature(head)!==before)epoch=event.id;
   }
   if(!hard&&signature(head)!==actualKey)return null;
  }
  return {workspaceId:work.id,initial,historyIndex,revision,prefix,head:actual,epoch};
 }catch{return null;}
}
