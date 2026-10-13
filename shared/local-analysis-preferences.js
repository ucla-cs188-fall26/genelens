import {importProfileCollection,MOTIF_COLLECTIONS} from './automatic-analysis.js';
const layers=['motifs','orfs','guides','primers','transcripts'];
/** Validate saved banks once at restoration; original bytes stay separately
 * recoverable until a deliberate user choice permits replacing preferences. */
export function restoreAutomaticSettings(raw,defaults={},recoveryRaw=null){
  const recovery=recoveryRaw===null?null:{raw:recoveryRaw,status:'preserved',error:'An earlier invalid saved collection remains available for export.'};
  if(raw===null)return {settings:persistentAnalysisSettings({...defaults}),recovery};
  let parsed;
  try{parsed=JSON.parse(raw);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('Saved automatic settings must be an object.');}
  catch(error){return {settings:{...defaults,collection:'quarantined-settings',motifBankQuarantined:true},recovery:{raw,status:'quarantined',error:error.message,requestedId:'quarantined-settings'}};}
  const settings=persistentAnalysisSettings({...defaults,...parsed});
  if(settings.importedCollection!==undefined&&settings.importedCollection!==null){
    try{settings.importedCollection=importProfileCollection(settings.importedCollection);}
    catch(error){
      const bank=settings.importedCollection,requestedId=typeof settings.collection==='string'?settings.collection:'quarantined-import';
      const selected=requestedId===bank?.id||!MOTIF_COLLECTIONS.some(collection=>collection.id===requestedId);
      delete settings.importedCollection;
      settings.collection=requestedId;settings.motifBankQuarantined=selected;
      return {settings,recovery:{raw,status:'quarantined',error:error.message,requestedId}};
    }
  }
  return {settings,recovery};
}
/** One protected archive slot, with byte equality and read-back verification.
 * Never overwrite a different unresolved record to enable a convenient choice. */
export function preserveAutomaticRecovery(storage,key,raw){
  if(typeof raw!=='string')throw new Error('Original saved settings are unavailable; review storage access before replacing preferences.');
  const previous=storage.getItem(key);if(previous!==null&&previous!==raw)throw new Error('Another saved settings recovery record occupies this slot. Export and review it before replacing preferences.');
  if(previous===null)storage.setItem(key,raw);
  if(storage.getItem(key)!==raw)throw new Error('Original saved settings could not be verified in recovery storage.');
}
// Preferences are durable; manual execution commands are not.
export function persistentAnalysisSettings(settings){
  return {...settings,layers:Object.fromEntries(layers.filter(id=>settings.layers?.[id]).map(id=>[id,{paused:!!settings.layers[id].paused}]))};
}
export function requestAnalysisLayer(previous,owner,id){
  if(!layers.includes(id))throw new Error('Unknown automatic analysis layer.');
  const nonces=previous.owner===owner?previous.nonces:{};
  return {owner,nonces:{...nonces,[id]:(nonces[id]||0)+1}};
}
export function executionLayerControls(settings,requests,owner){
  return Object.fromEntries(layers.map(id=>[id,{paused:!!settings.layers?.[id]?.paused,runNonce:requests.owner===owner?requests.nonces[id]||0:0}]));
}
