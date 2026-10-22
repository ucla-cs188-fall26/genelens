import React,{useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore as store} from './workspace-field-owner.js';
import {download} from './api.js';

export default function LegacyToolDraftRecovery({workspaceId}){
  const epoch=useSyncExternalStore(store.subscribeActor,store.actorVersion,store.actorVersion);
  const owner=useMemo(()=>({}),[workspaceId,epoch]);
  const committed=useRef(null),[review,setReview]=useState(null),[message,setMessage]=useState('');
  const capture=review?.owner===owner?review.capture:null;
  useLayoutEffect(()=>{
    const current={owner,capture};committed.current=current;
    return()=>{if(committed.current===current)committed.current=null;};
  },[owner,capture]);
  function inspect(){
    if(committed.current?.owner!==owner)return;
    setReview({owner,capture:store.captureLegacyDrafts(workspaceId)});setMessage('');
  }
  function exportOriginal(index){
    if(committed.current?.owner!==owner||committed.current.capture!==capture)return;
    const result=store.exportLegacyDraft(capture,index);
    if(result.status!=='ready'){
      setMessage('Original export is unavailable or changed. Review again; stored originals were not changed.');return;
    }
    try{
      download('biolens-unassigned-local-draft.json',JSON.stringify(result,null,2));
      setMessage('Original unassigned text prepared for download. It was not imported or assigned to this account.');
    }catch{setMessage('Download could not be prepared. The original remains stored unchanged.');}
  }
  return <section aria-label="Unassigned local tool draft recovery">
    <button type="button" onClick={inspect}>Review unassigned local drafts</button>
    {capture&&<>
      <p>Ownership is unknown. These local drafts may belong to another person who used this browser. Review metadata before deliberately exporting. Nothing is imported, assigned to your account or sent to a server.</p>
      <p>{capture.detectedCount} detected unassigned fields in this workspace; this is not an exhaustive browser-storage inventory. {capture.entries.length} metadata rows shown.</p>
      {capture.status!=='ready'&&<p role="status">Some originals are unavailable or exceed bounded review/export limits. They remain stored unchanged.</p>}
      <ol>{capture.entries.map((entry,index)=><li key={index}>
        {entry.panel} · {entry.field} · {entry.codeUnits===null?'length unavailable':`${entry.codeUnits} UTF-16 code units`}{entry.utf8Bytes===null?'':` · ${entry.utf8Bytes} UTF-8 bytes`}
        {entry.reason&&<span> · {entry.reason}</span>}
        <button type="button" disabled={!entry.exportable} onClick={()=>exportOriginal(index)}>Export original unassigned draft {index+1}</button>
      </li>)}</ol>
      <button type="button" onClick={()=>{if(committed.current?.owner===owner){setReview(null);setMessage('');}}}>Close unassigned draft review</button>
    </>}
    {capture&&message&&<p role="status">{message}</p>}
  </section>;
}
