import React,{useState,useEffect} from 'react';
import {annotationIntervalBounds,annotationIntervalUpdate} from '../shared/annotation-interval-edit.js';

export default function AnnotationIntervalFields({annotation,state,chromosomes,onSave,onError,readOnly=false}){
 const [start,setStart]=useState(annotation.start+1),[end,setEnd]=useState(annotation.end),[saving,setSaving]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{setStart(annotation.start+1);setEnd(annotation.end);setMessage('');},[annotation.id,annotation.start,annotation.end]);
 let bounds,error;try{bounds=annotationIntervalBounds(annotation,state,chromosomes);}catch(cause){error=cause.message;}
 const save=async event=>{event.preventDefault();if(saving||readOnly||error)return;try{const payload=annotationIntervalUpdate(annotation,state,chromosomes,Number(start)-1,Number(end));if(payload.anchor.start===annotation.start&&payload.anchor.end===annotation.end)return;setSaving(true);await onSave(payload);setMessage('Endpoints saved');}catch(cause){setMessage(cause.message);onError?.(cause.message);}finally{setSaving(false);}};
 return <form aria-label={`Edit interval ${annotation.id}`} onSubmit={save} onPointerDown={event=>event.stopPropagation()}>
  <small>{bounds?.domain==='reference'?`${annotation.anchor.assembly} ${annotation.anchor.contig} · immutable reference coordinates`:'Working construct coordinates'} · first/last base, 1-based inclusive</small>
  <label>First base <input aria-label={`First base of annotation ${annotation.id}`} type="number" min={1} max={bounds?.max} value={start} disabled={readOnly||saving||!!error} onChange={event=>setStart(event.target.value)}/></label>
  <label>Last base <input aria-label={`Last base of annotation ${annotation.id}`} type="number" min={1} max={bounds?.max} value={end} disabled={readOnly||saving||!!error} onChange={event=>setEnd(event.target.value)}/></label>
  <button type="submit" disabled={readOnly||saving||!!error}>{saving?'Saving endpoints…':'Save interval endpoints'}</button>
  {(message||error)&&<small role="status">{message||error}</small>}
 </form>;
}
