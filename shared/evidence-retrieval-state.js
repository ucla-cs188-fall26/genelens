export function cancelledEvidence(track){
 return {...track,status:'cancelled',retrievalCancelled:true,retrievalMessage:'Retrieval stopped for this view. Loaded evidence retained; enabled source intent unchanged. Shared server work was not cancelled.'};
}
export function initialRetrievalTracks(intents,previous,{key,retry=false,source=null,cancelled=new Set(),identities}){
 const retained=new Map(previous?.key===key?previous.tracks.map(track=>[track.id,track]):[]);
 return intents.map(intent=>{
  const old=(!identities||previous?.identities?.get(intent.id)===identities.get(intent.id))?retained.get(intent.id):null,track=old?(Object.keys(intent).every(name=>Object.is(intent[name],old[name]))?old:{...old,...intent,features:old.features}):{...intent,features:[],status:'loading'};
  if(cancelled.has(intent.id))return cancelledEvidence(track);
  return retry&&(!source||source===intent.id)?{...track,status:'retrying',retrievalCancelled:false,retrievalMessage:undefined}:track;
 });
}

export function evidenceRetrievalIdentity(intent,assembly,owner){
 return JSON.stringify([owner,assembly,intent.assembly,intent.id,intent.source,intent.sourceTrack,intent.hubUrl,intent.sourceVersion,intent.schemaVersion,intent.type,intent.kind,intent.compatibility?.adapter,intent.sample,intent.aggregation]);
}
