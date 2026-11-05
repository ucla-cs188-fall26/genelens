import {useEffect,useCallback,useInsertionEffect,useMemo,useRef,useState} from 'react';
import {api} from './api.js';
import {freezeEvidenceDependencyCatalog} from '../shared/evidence-dependency-source-receipt.js';
const EMPTY=[];
// Optional source metadata, never a dependency of visible sequence delivery.
// Startup reads only the context view (gene sources and the default conservation track); the full catalog exceeds this
// metadata bound for hg38 and is loaded by the track browser on demand.
export function useReferenceSourceCatalog({actorId,sessionToken,isCurrent,source,enabled}){
 const [result,setResult]=useState(null),[retry,setRetry]=useState(0);
 const owner=useMemo(()=>({}),[actorId,sessionToken,isCurrent,source?.assembly,source?.hubUrl,retry]),committed=useRef(null);
 useInsertionEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
 const allowed=enabled&&typeof actorId==='string'&&actorId.length>0&&sessionToken&&source?.provider==='UCSC'&&typeof source.assembly==='string'&&source.assembly!=='custom'&&source.hubUrl===null;
 useEffect(()=>{
  if(!allowed||isCurrent&&!isCurrent())return;let stopped=false;const controller=new AbortController(),current=()=>!stopped&&committed.current===owner&&(!isCurrent||isCurrent());
  setResult({owner,status:'loading',catalog:EMPTY,error:null});
  api('/genome/'+encodeURIComponent(source.assembly)+'/tracks?view=context',undefined,{signal:controller.signal}).then(catalog=>{
   if(!current())return;
   if(!Array.isArray(catalog)||catalog.length>20000||JSON.stringify(catalog).length*2>16*1024*1024)throw Error('Reference source catalog is invalid or exceeds its metadata bound.');
   setResult({owner,status:'ready',catalog:freezeEvidenceDependencyCatalog(catalog),error:null});
  }).catch(error=>{if(current())setResult({owner,status:'failed',catalog:EMPTY,error:error.message});});
  return()=>{stopped=true;controller.abort();};
 },[owner,allowed]);
 const active=allowed&&result?.owner===owner?result:{status:allowed?'loading':'unavailable',catalog:EMPTY,error:null};
 const retryCatalog=useCallback(()=>{if(committed.current===owner&&(!isCurrent||isCurrent()))setRetry(value=>value+1);},[owner,isCurrent]);
 return {...active,retry:retryCatalog};
}
