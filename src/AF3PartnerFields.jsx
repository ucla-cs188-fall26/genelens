import React,{useMemo,useRef,useState,useLayoutEffect,useSyncExternalStore} from 'react';
import {workspaceFieldStore as store} from './workspace-field-owner.js';
import {readAF3PartnerFields,patchAF3PartnerField,addAF3Partner,removeAF3Partner,moveAF3Partner} from '../shared/af3-partner-fields.js';
const types=['dna','rna','protein'];
const handle=()=>({key:globalThis.crypto.randomUUID()});

// Same existing actor-scoped local partners field; no provider/scientific action.
export default function AF3PartnerFields({workspaceId,panelScope,value,owner,sourceContext,editable=true,onChange}){
 const actorEpoch=useSyncExternalStore(store.subscribeActor,store.actorVersion,store.actorVersion);
 const sourceKey=JSON.stringify(sourceContext??null),scope=useMemo(()=>({}),[workspaceId,panelScope,owner,sourceKey,editable,actorEpoch]);
 const committed=useRef(null),pending=useRef(null);
 const entry=useMemo(()=>store.actorAvailable()&&typeof workspaceId==='string'&&typeof panelScope==='string'?store.acquire(workspaceId,panelScope,'partners',value):null,[workspaceId,panelScope,actorEpoch]);
 const channel=useMemo(()=>{
  let version={},remove=null;const listeners=new Set();
  return {snapshot:()=>version,subscribe:listener=>{
   listeners.add(listener);
   if(!remove&&entry)remove=store.subscribe(entry,()=>{
    const before=version;version={};const current=committed.current,flight=pending.current;
    if(current?.entry===entry){
     if(flight&&flight.scope===current.scope&&flight.entry===entry&&!flight.observed&&flight.before===before&&current.scopeCurrent()&&store.value(entry)===flight.expected){flight.observed=true;flight.ack=version;}
     else pending.current=null;
    }
    for(const fn of listeners)fn();
   });
   return()=>{listeners.delete(listener);if(!listeners.size&&remove){remove();remove=null;}};
  }};
 },[entry]);
 const version=useSyncExternalStore(channel.subscribe,channel.snapshot,channel.snapshot),model=readAF3PartnerFields(value);
 const fresh=useMemo(()=>({scope,value,version,handles:model.rows.map(handle)}),[scope,value,version]);
 const [frame,setFrame]=useState(fresh),[choice,setChoice]=useState(null),[notice,setNotice]=useState(null);
 const flight=pending.current,echo=flight?.observed&&flight.scope===scope&&flight.expected===value&&flight.ack===version?flight.frame:null;
 const active=frame.scope===scope&&frame.value===value&&frame.version===version?frame:echo?{...echo,version}:fresh;
 const scopeCurrent=()=>committed.current?.scope===scope&&owner!=null&&editable&&store.actorAvailable()&&store.actorVersion()===actorEpoch&&JSON.stringify(sourceContext??null)===sourceKey;
 const current=()=>committed.current?.lifetime===lifetime&&scopeCurrent()&&channel.snapshot()===version&&entry!=null&&store.value(entry)===value;
 const lifetime=useMemo(()=>({}),[scope,value,version]);
 useLayoutEffect(()=>{
  const record={scope,lifetime,entry,scopeCurrent};committed.current=record;
  if(frame!==active)setFrame(active);
  if(pending.current?.observed&&pending.current.expected===value&&pending.current.ack===version)pending.current=null;
  return()=>{if(committed.current===record)committed.current=null;};
 });
 useLayoutEffect(()=>()=>{if(pending.current?.scope===scope)pending.current=null;},[scope]);
 function apply(result){
  if(!current())return;
  if(!result.ok){setNotice({scope,message:result.error});return;}
  if(result.text===value)return;
  const next={scope,entry,before:version,expected:result.text,observed:false,frame:{scope,value:result.text,handles:result.order.map(index=>index===null?handle():active.handles[index])}};
  pending.current=next;setNotice(null);
  try{
   onChange(result.text);
   if(pending.current===next&&!next.observed){pending.current=null;if(scopeCurrent())setNotice({scope,message:'Partner draft was not acknowledged by the current local workspace field. Review Advanced JSON.'});}
  }catch(error){if(pending.current===next&&!next.observed)pending.current=null;if(scopeCurrent())setNotice({scope,message:error?.message||'Partner draft update could not be confirmed. Review Advanced JSON.'});}
 }
 const enabled=editable&&store.actorAvailable()&&entry!=null&&store.value(entry)===value,newType=choice?.scope===scope?choice.type:'';
 if(!store.actorAvailable())return <fieldset disabled><legend>Structured partner preparation</legend><p>Verified account unavailable. Partner preparation is not displayed.</p></fieldset>;
 return <fieldset disabled={!enabled} className="af3-partner-fields">
  <legend>Structured partner preparation</legend>
  <p>Local partner preparation, not recorded job input. Fields mirror Advanced JSON; editing does not submit, cancel, export or change an existing job. Main chain ID is A. Partner types are explicit; omitted IDs follow current order B–Z.</p>
  {!model.ok?<p role="alert">{model.error} Repair the unchanged Advanced JSON below.</p>:<>
   {model.rows.map((row,index)=><fieldset key={active.handles[index].key}>
    <legend>Partner {index+1} · effective ID {typeof row.effectiveId==='string'?row.effectiveId:'unavailable'}</legend>
    <label>Type<select aria-label={`Partner ${index+1} type`} data-partner-index={index} data-partner-field="type" value={types.includes(row.type)?row.type:''} disabled={!enabled||row.errors.some(error=>error.startsWith('Duplicate '))} onChange={event=>apply(patchAF3PartnerField(value,index,'type',event.target.value))}><option value="">Choose explicit type</option><option value="dna">DNA</option><option value="rna">RNA</option><option value="protein">Protein</option></select></label>
    <label>Optional ID<input aria-label={`Partner ${index+1} ID`} data-partner-index={index} data-partner-field="id" value={typeof row.id==='string'?row.id:''} disabled={!enabled||row.errors.some(error=>error.startsWith('Duplicate '))} onChange={event=>apply(patchAF3PartnerField(value,index,'id',event.target.value))}/></label>
    {row.idProvided&&typeof row.id!=='string'&&<small>Original non-string ID remains unchanged in Advanced JSON; its current effective ID is shown above.</small>}
    <label>Sequence / single-record FASTA<textarea aria-label={`Partner ${index+1} sequence`} data-partner-index={index} data-partner-field="sequence" value={typeof row.sequence==='string'?row.sequence:''} disabled={!enabled||row.errors.some(error=>error.startsWith('Duplicate '))} onChange={event=>apply(patchAF3PartnerField(value,index,'sequence',event.target.value))}/></label>
    {row.errors.map((error,i)=><p key={i} role="alert">{error}</p>)}
    <button type="button" aria-label={`Move partner ${index+1} up`} disabled={!enabled||index===0} onClick={()=>apply(moveAF3Partner(value,index,-1))}>Move up</button>
    <button type="button" aria-label={`Move partner ${index+1} down`} disabled={!enabled||index===model.rows.length-1} onClick={()=>apply(moveAF3Partner(value,index,1))}>Move down</button>
    <button type="button" aria-label={`Remove partner ${index+1}`} disabled={!enabled} onClick={()=>apply(removeAF3Partner(value,index))}>Remove partner</button>
   </fieldset>)}
   <p>Moving partners can change automatic IDs or create conflicts with explicit IDs. No IDs are silently renamed. Chain checks do not establish whole-input or provider readiness.</p>
   <label>Add partner type<select aria-label="New partner chain type" value={newType} disabled={!enabled} onChange={event=>{if(current())setChoice({scope,type:event.target.value});}}><option value="">Choose explicit type</option><option value="dna">DNA</option><option value="rna">RNA</option><option value="protein">Protein</option></select></label>
   <button type="button" aria-label="Add partner chain" disabled={!enabled||!types.includes(newType)||model.rows.length>=25} onClick={()=>apply(addAF3Partner(value,newType))}>Add partner chain</button>
   {model.rows.length>=25&&<p>25 partner chains is the native input maximum. Provider capacity may be lower.</p>}
  </>}
  {notice?.scope===scope&&<p role="status">{notice.message}</p>}
 </fieldset>;
}
