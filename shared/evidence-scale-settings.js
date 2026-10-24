import {isSignalTrack,signalScaleGroups} from './shared-signal-scale.js';
import {sourceSettingsIdentity} from './overlay-settings.js';
import {sourceCommandOrdinals,sourceCommandName,sourceCommandPresentation,sourceGroupPresentation} from './source-command-presentation.js';

export const EVIDENCE_SCALE_SETTINGS_HANDLER='settings.layers.signal-scale';
const prefix=EVIDENCE_SCALE_SETTINGS_HANDLER+':',bindings=new WeakMap(),sharedBindings=new WeakMap(),presentationScopes=new WeakMap();let serial=0;
const controls=Object.freeze(['minimum','maximum','lock','automatic']);
export function parseEvidenceScaleSettingsId(id){
 const match=typeof id==='string'&&id.length<160&&id.match(/^settings\.layers\.signal-scale:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[1-9]\d*:(?:0|[1-9]\d*):(minimum|maximum|lock|automatic)$/);
 if(match)return {control:match[1]};
 const shared=typeof id==='string'&&id.length<180&&id.match(/^settings\.layers\.signal-scale:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[1-9]\d*:shared:(?:0|[1-9]\d*):(?:0|[1-9]\d*):(select|minimum|maximum|lock|automatic)$/);
 return shared?{control:shared[1],shared:true}:null;
}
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
 return {rows,membershipKey:JSON.stringify(rows.map(row=>[row.key,row.unavailableReason]).sort(([a],[b])=>a.localeCompare(b)))};
}
/** Naming a field is not admission. Public lookups always require isCurrent. */
export function prepareEvidenceScaleSettings(claim,presentationOwner=claim){
 if(bindings.has(claim))return bindings.get(claim).rows;
 const snapshot=evidenceScaleSettingsSnapshot(claim.tracks);if(serial===Number.MAX_SAFE_INTEGER)throw Error('Evidence scale scope exhausted.');
 const nonce=globalThis.crypto.randomUUID()+':'+(++serial),rows=[];
 const ordinals=sourceCommandOrdinals(snapshot.rows.map(row=>row.key));
 snapshot.rows.forEach((row,index)=>{const sourcePresentation=sourceCommandPresentation({qualifier:ordinals.get(row.key),sourceId:row.track.id,name:row.label,identity:row.identity});controls.forEach(control=>rows.push(Object.freeze({...row,sourcePresentation,id:prefix+nonce+':'+index+':'+control,control})));});
 if(!presentationScopes.has(presentationOwner))presentationScopes.set(presentationOwner,nonce);
 const bound=Object.freeze(rows),byKey=new Map();for(const row of bound){const group=byKey.get(row.key)||[];group.push(row);byKey.set(row.key,group);}for(const [key,group]of byKey)byKey.set(key,Object.freeze(group));
 bindings.set(claim,{rows:bound,byKey,membershipKey:snapshot.membershipKey,presentationScope:presentationScopes.get(presentationOwner)});return bound;
}
function currentRows(claim){
 try{
  if(claim?.isCurrent?.()!==true)return [];
  const rows=prepareEvidenceScaleSettings(claim),snapshot=evidenceScaleSettingsSnapshot(claim.readTracks?.()??claim.tracks),binding=bindings.get(claim);
  if(snapshot.membershipKey!==binding.membershipKey)return [];
  const byKey=new Map(snapshot.rows.map(source=>[source.key,source.track]));return rows.map(row=>({...row,track:byKey.get(row.key)}));
 }catch{return [];}
}
function sharedGroups(tracks){
 const snapshot=evidenceScaleSettingsSnapshot(tracks),byTrack=new Map(snapshot.rows.map(row=>[row.track,row]));
 return signalScaleGroups(snapshot.rows.map(row=>row.track)).map(group=>({...group,key:JSON.stringify([group.units,group.tracks.map(track=>byTrack.get(track).key).sort()]),unavailableReason:group.tracks.some(track=>byTrack.get(track).unavailableReason)?'Multiple current evidence sources share an ID; exact shared-scale membership is ambiguous.':''}));
}
/** Same catalog authority; selected-source and numeric drafts remain in the
 * original SharedScaleControl, never in this read-only destination inventory. */
export function prepareEvidenceSharedScaleSettings(claim){
 if(sharedBindings.has(claim))return sharedBindings.get(claim);
 prepareEvidenceScaleSettings(claim);const scope=bindings.get(claim).presentationScope;
 if(serial===Number.MAX_SAFE_INTEGER)throw Error('Evidence scale scope exhausted.');
 const nonce=globalThis.crypto.randomUUID()+':'+(++serial),rows=[];
 const groups=sharedGroups(claim.tracks),ordinals=sourceCommandOrdinals(groups.map(group=>group.key),'Group'),sourceRows=new Map(prepareEvidenceScaleSettings(claim).filter(row=>row.control==='minimum').map(row=>[row.key,row.sourcePresentation]));
 groups.forEach((group,index)=>{
  const entries=[...group.tracks.map(track=>({control:'select',track})),...controls.map(control=>({control,track:null}))];
  const sourcePresentation=sourceGroupPresentation({units:group.units,tracks:group.tracks.map(track=>({id:track.id,identity:sourceSettingsIdentity(track)}))},ordinals.get(group.key));
  entries.forEach((entry,member)=>rows.push(Object.freeze({...entry,group,sourcePresentation:entry.track?sourceRows.get(header(entry.track).key):sourcePresentation,groupQualifier:ordinals.get(group.key),id:prefix+nonce+':shared:'+index+':'+member+':'+entry.control,presentationKey:scope+':shared:'+group.key})));
 });
 const result=Object.freeze(rows);sharedBindings.set(claim,result);return result;
}
export function evidenceSharedScaleRowsForGroup(claim,group){
 try{if(!claim)return [];const key=sharedGroups(group.tracks).find(row=>row.units===group.units)?.key,rows=prepareEvidenceSharedScaleSettings(claim).filter(row=>row.group.key===key);return rows.some(row=>row.group.unavailableReason)?[]:rows;}catch{return [];}
}
export function evidenceSharedScalePresentationKey(claim,group){return evidenceSharedScaleRowsForGroup(claim,group)[0]?.presentationKey??null;}
function currentSharedRows(claim){
 try{
  if(!currentRows(claim).length)return [];
  const groups=new Map(sharedGroups(claim.readTracks?.()??claim.tracks).map(group=>[group.key,{group,byHeader:new Map(group.tracks.map(track=>[header(track).key,track]))}]));
  return prepareEvidenceSharedScaleSettings(claim).filter(row=>groups.has(row.group.key)).map(row=>{const current=groups.get(row.group.key);return {...row,group:current.group,track:row.track?current.byHeader.get(header(row.track).key):null};});
 }catch{return [];}
}
export function evidenceScaleRowsForTrack(claim,track){
 try{const key=header(track)?.key;if(!key||!claim)return [];prepareEvidenceScaleSettings(claim);const rows=bindings.get(claim).byKey.get(key)||[];return rows.some(row=>row.unavailableReason)?[]:rows;}catch{return [];}
}
/** Presentation lifetime only, never an authority/dispatch identifier. Full
 * per-source headers keep unrelated drafts stable when catalog handles retire. */
export function evidenceScaleSourcePresentationKey(claim,track){
 const rows=evidenceScaleRowsForTrack(claim,track);return rows.length?bindings.get(claim).presentationScope+':'+rows[0].key:null;
}
export function currentEvidenceScaleTarget(id,claim){
 if(!parseEvidenceScaleSettingsId(id)||claim?.readOnly===true)return null;
 if(parseEvidenceScaleSettingsId(id).shared)return currentSharedRows(claim).find(row=>row.id===id&&!row.group.unavailableReason)||null;
 return currentRows(claim).find(row=>row.id===id&&!row.unavailableReason)||null;
}
function sharedDescriptor(row,claim,base){
 const source=row.track?` · ${sourceCommandName(row.track.label||row.track.id)} · ${row.sourcePresentation.qualifier}`:'';
 const label=`Shared signal scale ${row.control} · ${sourceCommandName(row.group.units)} · ${row.groupQualifier}${source}`;
 return {...base,id:row.id,label,sourcePresentation:row.sourcePresentation,path:'Settings > Shared signal scale',keywords:[...(base?.keywords||[]),'shared','signal','scale',row.control,row.group.units],destination:row.id,focusTarget:row.id,sideEffect:'focus-existing-control',permission:'inspect-settings',checked:null,dynamicUnavailableReason:row.group.unavailableReason||(claim.readOnly===true?'Shared signal scale controls are read-only in this workspace or historical revision. Create an editable copy or return to live editing.':''),scope:'Current admitted evidence group with identical explicit units; not a claim of assay comparability',persistence:'Arrival preserves original selected sources and numeric drafts; only original explicit buttons save'};
}
function descriptor(row,claim,base){
 const label=`Signal scale ${row.control} · ${sourceCommandName(row.label)} · ${row.sourcePresentation.qualifier}`;
 return {...base,id:row.id,label,sourcePresentation:row.sourcePresentation,path:'Settings > Signal scale',keywords:[...(base?.keywords||[]),'signal','scale',row.control,row.track.id,row.label],destination:row.id,focusTarget:row.id,sideEffect:'focus-existing-control',permission:'inspect-settings',checked:null,dynamicUnavailableReason:row.unavailableReason||(claim.readOnly===true?'Signal scale controls are read-only in this workspace or historical revision. Create an editable copy or return to live editing.':''),scope:'Current admitted evidence presentation source; not saved-overlay membership',persistence:'Arrival preserves numeric drafts and source values; only original explicit scale buttons save'};
}
export function resolveEvidenceScaleSetting(id,claim,base){if(parseEvidenceScaleSettingsId(id)?.shared){const row=currentSharedRows(claim).find(row=>row.id===id);return row?sharedDescriptor(row,claim,base):null;}const row=currentRows(claim).find(row=>row.id===id);return row?descriptor(row,claim,base):null;}
export function searchEvidenceScaleSettings(query,claim,base,limit=40){
 const words=String(query).slice(0,256).toLocaleLowerCase().trim().split(/\s+/).filter(Boolean),rows=[],individual=words.length?currentRows(claim):[],qualifiers=new Map(individual.map(row=>[row.key,row.sourcePresentation.qualifier]));let matching=0;
 if(words.length)for(const row of individual){
  const haystack=[descriptor(row,claim,base).label,row.label,row.track.id,JSON.stringify(row.identity),base?.path||'',...(base?.keywords||[]),'settings signal scale',row.control].join(' ').toLocaleLowerCase();
  if(!words.every(word=>haystack.includes(word)))continue;matching++;if(rows.length<limit)rows.push(descriptor(row,claim,base));
 }
 if(words.length)for(const row of currentSharedRows(claim)){
  const described=sharedDescriptor(row,claim,base),haystack=[described.label,base?.path||'',...(base?.keywords||[]),row.group.units,...(row.track?[row.track]:row.group.tracks).flatMap(track=>[track.id,track.label,qualifiers.get(header(track)?.key),JSON.stringify(sourceSettingsIdentity(track))])].join(' ').toLocaleLowerCase();
  if(!words.every(word=>haystack.includes(word)))continue;matching++;if(rows.length<limit)rows.push(described);
 }
 return {rows,matching,shown:rows.length};
}
