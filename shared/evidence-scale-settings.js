import {isSignalTrack} from './shared-signal-scale.js';
import {sourceSettingsIdentity} from './overlay-settings.js';

export const EVIDENCE_SCALE_SETTINGS_HANDLER='settings.layers.signal-scale';
const prefix=EVIDENCE_SCALE_SETTINGS_HANDLER+':',bindings=new WeakMap();let serial=0;
const controls=Object.freeze(['minimum','maximum','lock','automatic']);
export function parseEvidenceScaleSettingsId(id){
 const match=typeof id==='string'&&id.length<160&&id.match(/^settings\.layers\.signal-scale:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[1-9]\d*:(?:0|[1-9]\d*):(minimum|maximum|lock|automatic)$/);
 return match?{control:match[1]}:null;
}
const display=value=>String(value).length>256?String(value).slice(0,256)+'… (full metadata retained)':String(value);
function header(track){
 try{
  if(!track||typeof track!=='object'||!isSignalTrack(track))return null;
  const identity=sourceSettingsIdentity(track),label=typeof track.label==='string'?track.label:track.id,units=track.units??track.metadata?.units;
  if(!identity||typeof track.id!=='string'||!track.id||![track.type,track.kind].every(value=>value==null||typeof value==='string'))return null;
  const unit=typeof units==='string'?units:null,key=JSON.stringify([track.id,label,identity,track.type??null,track.kind??null,unit]);
  return {track,key,label,identity,units:unit};
 }catch{return null;}
}
/** Metadata only; feature arrays, summaries and measurement bodies are untouched. */
export function evidenceScaleSettingsSnapshot(tracks){
 const rows=[],counts=new Map();for(const track of Array.isArray(tracks)?tracks:[])if(track&&typeof track.id==='string')counts.set(track.id,(counts.get(track.id)||0)+1);
 for(const track of Array.isArray(tracks)?tracks:[]){const row=header(track);if(row)rows.push({...row,unavailableReason:counts.get(track.id)>1?'Multiple current evidence sources share this ID; an exact scale target is ambiguous.':''});}
 return {rows,membershipKey:JSON.stringify(rows.map(row=>[row.key,row.unavailableReason]))};
}
/** Naming a field is not admission. Public lookups always require isCurrent. */
export function prepareEvidenceScaleSettings(claim){
 if(bindings.has(claim))return bindings.get(claim).rows;
 const snapshot=evidenceScaleSettingsSnapshot(claim.tracks);if(serial===Number.MAX_SAFE_INTEGER)throw Error('Evidence scale scope exhausted.');
 const nonce=globalThis.crypto.randomUUID()+':'+(++serial),rows=[];
 snapshot.rows.forEach((row,index)=>controls.forEach(control=>rows.push(Object.freeze({...row,id:prefix+nonce+':'+index+':'+control,control}))));
 const bound=Object.freeze(rows);bindings.set(claim,{rows:bound,membershipKey:snapshot.membershipKey});return bound;
}
function currentRows(claim){
 try{
  if(claim?.isCurrent?.()!==true)return [];
  const rows=prepareEvidenceScaleSettings(claim),snapshot=evidenceScaleSettingsSnapshot(claim.readTracks?.()??claim.tracks),binding=bindings.get(claim);
  if(snapshot.membershipKey!==binding.membershipKey)return [];
  const byKey=new Map(snapshot.rows.map(source=>[source.key,source.track]));return rows.map(row=>({...row,track:byKey.get(row.key)}));
 }catch{return [];}
}
export function evidenceScaleRowsForTrack(claim,track){
 try{const key=header(track)?.key;if(!key||!claim)return [];return prepareEvidenceScaleSettings(claim).filter(row=>row.key===key&&!row.unavailableReason);}catch{return [];}
}
export function currentEvidenceScaleTarget(id,claim){
 if(!parseEvidenceScaleSettingsId(id)||claim?.readOnly===true)return null;
 return currentRows(claim).find(row=>row.id===id&&!row.unavailableReason)||null;
}
function descriptor(row,claim,base){
 const qualification=display(JSON.stringify(row.identity)),label=`Signal scale ${row.control} · ${display(row.label)} · ${display(row.track.id)} · ${qualification}`;
 return {...base,id:row.id,label,path:`Settings > ${label}`,keywords:[...(base?.keywords||[]),'signal','scale',row.control,row.track.id,row.label],destination:row.id,focusTarget:row.id,sideEffect:'focus-existing-control',permission:'inspect-settings',checked:null,dynamicUnavailableReason:row.unavailableReason||(claim.readOnly===true?'Signal scale controls are read-only in this workspace or historical revision. Create an editable copy or return to live editing.':''),scope:'Current admitted evidence presentation source; not saved-overlay membership',persistence:'Arrival preserves numeric drafts and source values; only original explicit scale buttons save'};
}
export function resolveEvidenceScaleSetting(id,claim,base){const row=currentRows(claim).find(row=>row.id===id);return row?descriptor(row,claim,base):null;}
export function searchEvidenceScaleSettings(query,claim,base,limit=40){
 const words=String(query).slice(0,256).toLocaleLowerCase().trim().split(/\s+/).filter(Boolean),rows=[];let matching=0;
 if(words.length)for(const row of currentRows(claim)){
  const haystack=[row.label,row.track.id,JSON.stringify(row.identity),base?.path||'',...(base?.keywords||[]),'settings signal scale',row.control].join(' ').toLocaleLowerCase();
  if(!words.every(word=>haystack.includes(word)))continue;matching++;if(rows.length<limit)rows.push(descriptor(row,claim,base));
 }
 return {rows,matching,shown:rows.length};
}
