import {transcriptSelectionKey} from './transcript-selection.js';
import {readSelectedEvidenceSourceRegistration} from './evidence-selected-source.js';

// Physical read lifetime only. This never qualifies worker bytes or results.
// Every ordinary model must have one exact private source, otherwise retain the
// original full scientific lifetime for the entire request.
export function createTranscriptReadScope({models,sources,workspaceId,fallback}){
 const current=fn=>{try{return typeof fn==='function'&&fn()===true;}catch{return false;}};
 const full=()=>Object.freeze({qualified:false,key:null,fallback,isCurrent:()=>current(fallback?.isCurrent)});
 try{
  const required=new Map(models.map(model=>[transcriptSelectionKey(model),model])),matches=new Map();
  for(const {track,models:catalog}of sources){
   const relevant=catalog.filter(model=>required.has(transcriptSelectionKey(model)));if(!relevant.length)continue;
   const registration=readSelectedEvidenceSourceRegistration(track,{workspaceId});
   if(!registration)return full();
   const version=JSON.stringify([track.sourceVersion??null,track.version??null,track.snapshotId??null]);
   for(const model of relevant){const key=transcriptSelectionKey(model),snapshot=JSON.stringify(model),entry={track,model,key,snapshot,sourceKey:registration.sourceKey,version};
    if(snapshot!==JSON.stringify(required.get(key)))return full();
    const prior=matches.get(key);if(prior&&prior.sourceKey!==entry.sourceKey)return full();
    matches.set(key,entry);
   }
  }
  if([...required.keys()].some(key=>!matches.has(key)))return full();
  const entries=[...matches.values()],key=JSON.stringify(entries.map(entry=>[entry.snapshot,entry.sourceKey,entry.version]));
  const headers=new Map(entries.map(entry=>[entry.track,entry.sourceKey]));
  const plain=()=>entries.every(entry=>JSON.stringify(entry.model)===entry.snapshot&&JSON.stringify(required.get(entry.key))===entry.snapshot&&JSON.stringify([entry.track.sourceVersion??null,entry.track.version??null,entry.track.snapshotId??null])===entry.version);
  const owns=()=>{try{return plain()&&[...headers].every(([track,sourceKey])=>readSelectedEvidenceSourceRegistration(track,{workspaceId})?.sourceKey===sourceKey)&&plain();}catch{return false;}};
  return Object.freeze({qualified:true,key,isCurrent:owns});
 }catch{return full();}
}
