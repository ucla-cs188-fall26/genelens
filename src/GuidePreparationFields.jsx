import {useOptimizerPendingSection} from './optimizer-pending-edits.js';
import React,{useInsertionEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {readGuideInputFields,patchGuideInputFields} from '../shared/guide-input-fields.js';
import {useOwnedNumericKeys} from './use-owned-numeric-keys.js';
import {workspaceFieldStore} from './workspace-field-owner.js';

export default function GuidePreparationFields({fragmentBuffer,input,kind,owner,userId,sourceContext,inputScope,readOnly=false,onChange}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
 const {workingSequence,...source}=sourceContext??{},sourceKey=JSON.stringify(source);
 const lifetime=useMemo(()=>({}),[epoch,input,kind,owner,userId,sourceKey,workingSequence,inputScope?.owner,readOnly]);
 const committed=useRef(null),delegate=useRef(null),raw=useRef(null),pending=useRef(null),composing=useRef(new Set()),compositionOwner=useRef(null),[localDraft,setLocalDraft]=useState(null),draft=fragmentBuffer?fragmentBuffer.read('GuidePreparationFields'):localDraft;
 const setDraft=value=>{raw.current=value;if(fragmentBuffer)fragmentBuffer.write('GuidePreparationFields',value);else setLocalDraft(value);};
 const compositionScope=useMemo(()=>({}),[epoch,kind,owner,userId,sourceKey,workingSequence,readOnly]);
 useInsertionEffect(()=>{committed.current=lifetime;return()=>{if(committed.current===lifetime)committed.current=null;};},[lifetime]);
 useInsertionEffect(()=>{const record={owner:lifetime,onChange};delegate.current=record;return()=>{if(delegate.current===record)delegate.current=null;};},[lifetime,onChange]);
 function current(){const {workingSequence:nowSequence,...nowSource}=sourceContext??{};return committed.current===lifetime&&!readOnly&&typeof userId==='string'&&!!userId&&workspaceFieldStore.actorAvailable(userId)&&workspaceFieldStore.actorVersion()===epoch&&nowSequence===workingSequence&&JSON.stringify(nowSource)===sourceKey&&typeof inputScope?.isCurrent==='function'&&inputScope.isCurrent()===true&&committed.current===lifetime;}
 const model=useMemo(()=>readGuideInputFields(input,kind),[input,kind]),local=draft&&(fragmentBuffer||draft.owner===lifetime)?draft:null,available=typeof userId==='string'&&!!userId&&workspaceFieldStore.actorAvailable(userId);
 useInsertionEffect(()=>{if(!fragmentBuffer)raw.current=local;const keep=compositionOwner.current===compositionScope;compositionOwner.current=compositionScope;composing.current=new Set(keep?[...composing.current].filter(key=>Object.hasOwn(local?.values??{},key)):[]);if(pending.current?.lifetime!==lifetime)pending.current=null;},[lifetime]);
 const latest=()=>{const value=fragmentBuffer?fragmentBuffer.read('GuidePreparationFields'):raw.current;return value&&(fragmentBuffer||value.owner===lifetime)?value:null;};
 const numericCurrent=()=>current()&&latest()===local&&!pending.current;
 const numericKeys=useOwnedNumericKeys(numericCurrent,local);
 const keysFor=key=>['gcMin','gcMax'].includes(key)?['gcMin','gcMax'].filter(name=>Object.hasOwn(local?.values??{},name)):[key];
 function restore(keys){if(!numericCurrent()||!local)return;const values={...local.values};for(const key of keys)delete values[key];const clearError=Array.isArray(local.errorKeys)&&local.errorKeys.some(key=>keys.includes(key));setDraft({...local,owner:lifetime,values,...(clearError?{error:null,errorKeys:null}:{})});}
 function commit(key){
  if(!numericCurrent()||!local||!Object.hasOwn(local.values,key))return;const keys=keysFor(key);if(keys.some(name=>composing.current.has(name)))return;
  const result=patchGuideInputFields(input,kind,Object.fromEntries(keys.map(name=>[name,local.values[name]])));if(!numericCurrent())return;
  if(!result.ok){setDraft({...local,error:result.error,errorKeys:keys});return;}if(result.text===input){restore(keys);return;}
  const record=local,editToken=fragmentBuffer?.editToken,attempt={lifetime,record};pending.current=attempt;
  const owns=()=>current()&&pending.current===attempt&&latest()===record;
  const finish=accepted=>{try{if(accepted!==false)fragmentBuffer?.clearCommittedValues?.('GuidePreparationFields',record,keys,result.text,editToken);}finally{if(pending.current===attempt)pending.current=null;}};
  try{const accepted=delegate.current?.owner===lifetime?delegate.current.onChange(result.text,owns,{primerEditToken:editToken}):false;if(accepted&&typeof accepted.then==='function')accepted.then(finish,()=>finish(false));else finish(accepted);}catch{finish(false);}
 }
 const pendingRoot=useRef(null),pendingFields=model.ok?model.fields.filter(field=>Object.hasOwn(local?.values??{},field.key)&&local.values[field.key]!==String(field.provided&&field.value!==null&&['number','boolean'].includes(typeof field.value)?field.value:'')):[];
 useOptimizerPendingSection({order:10,count:pendingFields.length,current,rootRef:pendingRoot,findTarget:root=>[...root.querySelectorAll('[data-guide-field]')].find(node=>node.getAttribute('data-guide-field')===pendingFields[0]?.key)});
 function change(key,raw){if(!current())return;setDraft({owner:lifetime,values:{...latest()?.values,[key]:raw},error:null,errorKeys:null});}
 function update(){
  if(!current()||!local||latest()!==local||pending.current||!Object.keys(local.values).length)return;
  const changes=Object.fromEntries(Object.entries(local.values).map(([key,raw])=>[key,key==='requireGenomeWideUnique'?(raw==='true'?true:raw==='false'?false:raw):raw]));
  const result=patchGuideInputFields(input,kind,changes);
  if(!current())return;if(!result.ok){setDraft({...local,error:result.error,errorKeys:null});return;}
  if(result.text!==input&&delegate.current?.owner===lifetime)delegate.current.onChange(result.text,current,{primerEditToken:fragmentBuffer?.editToken});
  else setDraft(null);
 }
 return <fieldset ref={pendingRoot} tabIndex={-1} className="guide-preparation-fields" disabled={readOnly||!available}>
  <legend>Structured guide constraints</legend>
  <p>Edit constraints, then update the input model. Updating never runs optimization or changes DNA. Targets, supplied candidates, conflicts and cohort evidence remain in Advanced JSON and the existing source binding.</p>
  <p>Enter updates the focused numeric draft. The two staged GC bounds update together and use the existing explicit-bound validation; omitted bounds stay omitted. Escape restores only the focused draft. Update guide inputs applies all staged fields.</p>
  {!model.ok?<p role="alert">{model.error} Repair Advanced JSON; the original input is retained.</p>:<>
   {model.fields.map(field=>{const raw=local?.values[field.key],value=raw!==undefined?raw:field.provided&&field.value!==null&&['number','boolean'].includes(typeof field.value)?String(field.value):'';return <label key={field.key}>{field.label} ({field.unit})
    {field.key==='requireGenomeWideUnique'?<select data-guide-field={field.key} aria-label={field.label} value={value} onChange={event=>change(field.key,event.target.value)}><option value="" disabled>Omitted or supplied in Advanced JSON</option><option value="true">Required</option><option value="false">Not required</option></select>:<input type="text" inputMode="decimal" data-guide-field={field.key} aria-label={field.label} value={value} onChange={event=>change(field.key,event.target.value)} onCompositionStart={()=>{if(current())composing.current.add(field.key);}} onCompositionEnd={()=>{if(current())composing.current.delete(field.key);}} onKeyDown={event=>numericKeys(event,{enabled:!keysFor(field.key).some(key=>composing.current.has(key)),hasDraft:Object.hasOwn(local?.values??{},field.key),onCommit:()=>commit(field.key),onRestore:()=>restore([field.key])})}/>}
    <small>{field.defaultHint} Omitted values stay omitted unless explicitly entered.</small>{field.error&&<span role="alert">{field.error}</span>}
   </label>;})}
   <button type="button" disabled={readOnly||!available||!local||!Object.keys(local.values).length} onClick={update}>Update guide inputs</button>
   {local?.error&&<p role="alert">{local.error} No input fields were changed.</p>}
  </>}
 </fieldset>;
}
