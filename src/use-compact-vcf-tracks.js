import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {vcfSourceWork} from './vcf-source-worker.js';
import {cancelledEvidence} from '../shared/evidence-retrieval-state.js';
/** Local immutable-source display; replay may read stored data, never fetch live. */
export function useCompactVcfTracks(tracks,range,owner,overlays={}){
 const active=track=>track.enabled!==false&&track.visible!==false&&overlays[track.id]!==false&&overlays[track.kind]!==false;
 const compact=tracks.filter(track=>track.vcfDataset&&active(track));
 const identity=track=>JSON.stringify([owner,range.genome,range.chrom,range.start,range.end,track.id,track.vcfDataset.sourceSha256,track.vcfDataset.context,track.vcfDataset.parserVersion]);
 const key=JSON.stringify(compact.map(identity));
 const [version,changed]=useState(0);
 const registry=useRef({entries:new Map(),queue:[],running:null,mounted:false,scope:null,pump:null});
 const desiredSources=useMemo(()=>new Map(compact.map(track=>{
  const sourceKey=identity(track),old=registry.current.desired?.get(track.id);
  return [track.id,old?.key===sourceKey?old:{key:sourceKey,token:{}}];
 })),[key]);
 const scopeToken=desiredSources;
 useLayoutEffect(()=>{registry.current.scope=scopeToken;registry.current.desired=desiredSources;},[scopeToken]);
 useLayoutEffect(()=>()=>{registry.current.scope=null;registry.current.desired=new Map();},[]);
 useEffect(()=>{
  const current=registry.current;current.mounted=true;
  return()=>{current.mounted=false;for(const entry of current.entries.values())entry.controller.abort();current.entries.clear();current.queue=[];current.running=null;};
 },[]);
 useEffect(()=>{
  const current=registry.current;
  const notify=()=>{if(current.mounted)changed(value=>value+1);};
  const owns=entry=>current.mounted&&current.desired?.get(entry.track.id)?.token===entry.authority&&current.entries.get(entry.track.id)===entry&&!entry.controller.signal.aborted;
  const retire=entry=>{entry.controller.abort();if(current.running===entry)current.running=null;};
  const pump=()=>{
   if(!current.mounted||current.scope!==scopeToken||current.running)return;
   let entry;while((entry=current.queue.shift())&&!owns(entry)){}
   if(!entry)return;
   current.running=entry;entry.pending=true;
   Promise.resolve().then(()=>{if(!owns(entry))return null;return vcfSourceWork('vcf-region',{track:entry.track,range:entry.range},{signal:entry.controller.signal});}).then(result=>{
    if(!owns(entry)||!result)return;entry.result=result;entry.pending=false;notify();
   },error=>{
    if(!owns(entry))return;entry.result={...entry.result,...entry.track,features:entry.result?.features||[],status:'failed',error:error.message};entry.pending=false;notify();
   }).finally(()=>{if(current.running===entry)current.running=null;current.pump?.();});
  };
  current.pump=pump;
  const desired=new Map(compact.map(track=>[track.id,{track,key:identity(track)}]));
  for(const [id,entry] of current.entries)if(!desired.has(id)||desired.get(id).key!==entry.key||desiredSources.get(id)?.token!==entry.authority){retire(entry);current.entries.delete(id);}
  current.queue=current.queue.filter(entry=>current.entries.get(entry.track.id)===entry);
  for(const [id,item] of desired){
   const retained=current.entries.get(id);
   if(retained){retained.scope=scopeToken;retained.track=item.track;continue;}
   const entry={...item,authority:desiredSources.get(id).token,range:{...range},scope:scopeToken,controller:new AbortController(),pending:true,result:{...item.track,features:[],status:'loading',sourceRecordCount:item.track.vcfDataset.recordCount}};
   current.entries.set(id,entry);current.queue.push(entry);
  }
  notify();pump();
 },[key,scopeToken]);
 const command=(id,cancel)=>{
  const current=registry.current;if(!current.mounted)return;
  for(const track of compact){
   if(typeof id==='string'&&track.id!==id)continue;
   const old=current.entries.get(track.id),captured=desiredSources.get(track.id);
   if(!old||old.key!==identity(track)||!captured||current.desired?.get(track.id)?.token!==captured.token||old.authority!==captured.token)continue;
   old.controller.abort();if(current.running===old)current.running=null;
   current.queue=current.queue.filter(entry=>entry!==old);
   const result=cancel?cancelledEvidence(old.result):{...old.result,status:'retrying',error:undefined,retrievalCancelled:false,retrievalMessage:undefined};
   const next={...old,controller:new AbortController(),result,pending:!cancel};
   current.entries.set(track.id,next);if(!cancel)current.queue.push(next);
  }
  changed(value=>value+1);current.pump?.();
 };
 const materialized=useMemo(()=>tracks.map(track=>{
  if(!track.vcfDataset||!active(track))return track;
  const entry=registry.current.entries.get(track.id);
  const result=entry?.key===identity(track)&&entry.authority===desiredSources.get(track.id)?.token?entry.result:null;
  return result?{...track,features:result.features,status:result.status,error:result.error,materializedRange:result.materializedRange,sourceRecordCount:result.sourceRecordCount,localQuery:result.localQuery,retrievalCancelled:result.retrievalCancelled,retrievalMessage:result.retrievalMessage}:{...track,features:[],status:'loading',sourceRecordCount:track.vcfDataset.recordCount};
 }),[tracks,key,version,overlays]);
 return {status:compact.some(track=>{const entry=registry.current.entries.get(track.id);return entry?.key!==identity(track)||entry.authority!==desiredSources.get(track.id)?.token||entry.pending;})?'pending':'ready',tracks:materialized,retry:id=>command(id,false),cancel:id=>command(id,true)};
}
