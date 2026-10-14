import {useEffect,useMemo,useState} from 'react';
import {vcfSourceWork} from './vcf-source-worker.js';
/** Local immutable-source display; replay may read stored data, never fetch live. */
export function useCompactVcfTracks(tracks,range,owner,overlays={}){
 const active=track=>track.enabled!==false&&track.visible!==false&&overlays[track.id]!==false&&overlays[track.kind]!==false;
 const compact=tracks.filter(track=>track.vcfDataset&&active(track)),key=JSON.stringify([owner,range.genome,range.chrom,range.start,range.end,compact.map(track=>[track.id,track.vcfDataset.sourceSha256,track.vcfDataset.context,track.vcfDataset.parserVersion])]);
 const [completed,setCompleted]=useState(null);
 useEffect(()=>{
  if(!compact.length)return;const controller=new AbortController();let cancelled=false;
  (async()=>{const results=[];for(const track of compact){if(cancelled)return;try{results.push(await vcfSourceWork('vcf-region',{track,range},{signal:controller.signal}));}catch(error){if(cancelled)return;results.push({...track,features:[],status:'failed',error:error.message});}}if(!cancelled)setCompleted({key,tracks:results});})();
  return()=>{cancelled=true;controller.abort();};
 },[key]);
 const current=completed?.key===key;
 return useMemo(()=>({status:compact.length&&!current?'pending':'ready',tracks:tracks.map(track=>{if(!track.vcfDataset||!active(track))return track;const materialized=current?completed.tracks.find(item=>item.id===track.id):null;return materialized?{...track,features:materialized.features,status:materialized.status,error:materialized.error,materializedRange:materialized.materializedRange,sourceRecordCount:materialized.sourceRecordCount}:{...track,features:[],status:'loading',sourceRecordCount:track.vcfDataset.recordCount};})}),[tracks,key,current,completed,overlays]);
}
