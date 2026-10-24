import React,{useState,useRef,useEffect,useLayoutEffect} from 'react';
import {annotationIntervalBounds,annotationIntervalUpdate} from '../shared/annotation-interval-edit.js';
import {endpointBaseline,sameEndpointBaseline,readEndpointDraft,endpointDraft} from '../shared/annotation-endpoint-draft.js';
import {useWorkspaceField,useToolDraftStatus} from './use-workspace-field.js';

export default function AnnotationIntervalFields({annotation,state,chromosomes,onSave,onError,readOnly=false,isLive=true,workspaceId='legacy',userId='legacy',registerDraftGuard}){
 const owner=JSON.stringify([userId,workspaceId]),identity=JSON.stringify([userId,workspaceId,annotation.id]);
 const [stored,setStored]=useWorkspaceField(owner,'annotation-endpoints:'+annotation.id,'input',null),draftStatus=useToolDraftStatus(owner);
 const [sharedBusy,setSharedBusy]=useWorkspaceField(owner,'annotation-endpoints:'+annotation.id,'busy',false);
 const [message,setMessage]=useState(''),[saving,setSaving]=useState(false);
 const mounted=useRef(false),latest=useRef(null),pending=useRef(null),accepted=useRef(null),presentation=useRef(null);
 const baseline=endpointBaseline(annotation,state),parsed=readEndpointDraft(stored),draft=parsed.record;
 const first=draft?.first??String(annotation.start+1),last=draft?.last??String(annotation.end);
 const conflict=!!draft&&!sameEndpointBaseline(draft.baseline,baseline),blocked=readOnly||!isLive,busy=saving||sharedBusy;
 const presentationKey=JSON.stringify([identity,blocked,baseline]);
 if(presentation.current?.key!==presentationKey)presentation.current={key:presentationKey};
 const presentationOwner=presentation.current;
 let bounds,error;try{bounds=annotationIntervalBounds(annotation,state,chromosomes);}catch(cause){error=cause.message;}
 useLayoutEffect(()=>{latest.current={identity,annotation,state,chromosomes,onSave,onError,blocked,isLive,stored,setStored,baseline,sharedBusy,setSharedBusy};});
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useLayoutEffect(()=>{
  if(!registerDraftGuard)return;
  let active=true;
  const read=()=>{
   const current=latest.current;
   if(!active||!mounted.current||current?.identity!==identity)return {status:'unavailable'};
   if(pending.current||current.sharedBusy)return {status:'pending'};
   const value=readEndpointDraft(current.stored);
   if(value.status==='unknown')return {status:'unknown'};
   if(value.record&&!sameEndpointBaseline(value.record.baseline,current.baseline))return {status:'conflict'};
   return {status:value.record?'dirty':'clean'};
  };
  const cleanup=registerDraftGuard(read);
  return()=>{active=false;if(typeof cleanup==='function')cleanup();};
 },[registerDraftGuard,identity,blocked,baseline.domain,baseline.assembly,baseline.contig,baseline.sequenceRevision,baseline.start,baseline.end]);
 useEffect(()=>{setMessage('');setSaving(false);accepted.current=null;},[identity]);
 useEffect(()=>{
  const ack=accepted.current;
  if(!blocked&&ack?.identity===identity&&stored===ack.record&&sameEndpointBaseline(baseline,ack.expectedBaseline)){setStored(null);accepted.current=null;}
 },[identity,stored,annotation.start,annotation.end,baseline.domain,baseline.assembly,baseline.contig,baseline.sequenceRevision,blocked,setStored]);
 const change=(field,value)=>{
  const current=latest.current;if(current.blocked||current.sharedBusy||pending.current?.identity===current.identity||readEndpointDraft(current.stored).status==='unknown')return;
  current.setStored(previousValue=>{
   const parsedPrevious=readEndpointDraft(previousValue);if(parsedPrevious.status==='unknown')return previousValue;
   const previous=parsedPrevious.record;
   const next=endpointDraft(field==='first'?value:previous?.first??String(current.annotation.start+1),field==='last'?value:previous?.last??String(current.annotation.end),previous?.baseline??current.baseline);
   current.stored=next;return next;
  });setMessage('');
 };
 const discard=()=>{const current=latest.current;if(current.blocked||current.sharedBusy||pending.current?.identity===current.identity)return;current.setStored(null);accepted.current=null;setMessage('Saved endpoints retained; local draft discarded.');};
 async function save(event,review=false){
  event?.preventDefault();const current=latest.current;if(!mounted.current||current.blocked||current.sharedBusy||pending.current?.identity===current.identity)return;
  const value=readEndpointDraft(current.stored);if(value.status!=='known')return;
  const record=value.record;if(!review&&!sameEndpointBaseline(record.baseline,current.baseline))return;
  if(!record.first.trim()||!record.last.trim()){setMessage('Enter both endpoint numbers.');return;}
  let payload;try{payload=annotationIntervalUpdate(current.annotation,current.state,current.chromosomes,Number(record.first)-1,Number(record.last));}catch(cause){setMessage(cause.message);current.onError?.(cause.message);return;}
  if(payload.anchor.start===current.annotation.start&&payload.anchor.end===current.annotation.end){current.setStored(null);setMessage('Endpoints already saved.');return;}
  let claimed=false;current.setSharedBusy(previous=>{if(previous)return previous;claimed=true;return true;});if(!claimed)return;
  current.sharedBusy=true;
  const token={identity:current.identity,record,presentationOwner,expectedBaseline:{...current.baseline,start:payload.anchor.start,end:payload.anchor.end}};pending.current=token;setSaving(true);setMessage('');
  try{
   await current.onSave(payload);
   if(mounted.current&&latest.current.identity===token.identity){accepted.current=token;const now=latest.current;
    if(!now.blocked&&now.stored===record&&sameEndpointBaseline(now.baseline,token.expectedBaseline)){now.setStored(null);accepted.current=null;}
    if(!now.blocked)setMessage(now.stored!==record?'Update accepted; newer endpoint draft retained':sameEndpointBaseline(now.baseline,token.expectedBaseline)?'Endpoints saved':'Update accepted; current context changed, draft retained for review');
   }
  }catch(cause){if(mounted.current&&latest.current.identity===token.identity&&!latest.current.blocked&&presentation.current===token.presentationOwner){setMessage(cause.message);latest.current.onError?.(cause.message);}}
  finally{current.setSharedBusy(false);if(pending.current===token)pending.current=null;if(mounted.current&&latest.current.identity===token.identity)setSaving(false);}
 }
 return <form aria-label={`Edit interval ${annotation.id}`} onSubmit={save} onPointerDown={event=>event.stopPropagation()}>
  <small>{bounds?.domain==='reference'?`${annotation.anchor.assembly} ${annotation.anchor.contig} · immutable reference coordinates`:'Working construct coordinates'} · first/last base, 1-based inclusive</small>
  {parsed.status==='unknown'?<div><p>Unrecognized endpoint draft retained. Copy it before discarding.</p><textarea aria-label={`Unrecognized endpoint draft ${annotation.id}`} readOnly value={parsed.raw}/><button type="button" disabled={blocked||busy} onClick={discard}>Discard unrecognized endpoint draft</button></div>:<>
   <label>First base <input aria-label={`First base of annotation ${annotation.id}`} type="number" min={1} max={bounds?.max} value={first} readOnly={blocked} disabled={!blocked&&(busy||!!error)} onChange={event=>change('first',event.target.value)}/></label>
   <label>Last base <input aria-label={`Last base of annotation ${annotation.id}`} type="number" min={1} max={bounds?.max} value={last} readOnly={blocked} disabled={!blocked&&(busy||!!error)} onChange={event=>change('last',event.target.value)}/></label>
   {conflict&&<p role="status">Saved endpoints or sequence context changed. Current saved bases: {annotation.start+1}–{annotation.end}. Your endpoint draft is retained for review.</p>}
   <button type="submit" disabled={blocked||busy||!!error||conflict||!draft}>{busy?'Saving endpoints…':'Save interval endpoints'}</button>
   {conflict&&<button type="button" disabled={blocked||busy||!!error} onClick={event=>{void save(event,true);}}>Apply reviewed endpoint draft</button>}
   {draft&&<button type="button" disabled={blocked||busy} onClick={discard}>Discard endpoint draft</button>}
  </>}
  {(message||error)&&<small role="status">{message||error}</small>}
  {draft&&<small role="status">{draftStatus.message}</small>}
 </form>;
}
