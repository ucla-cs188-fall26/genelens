import {useOptimizerPendingSection} from './optimizer-pending-edits.js';
import React,{useInsertionEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {readGuideInputFields,patchGuideInputFields} from '../shared/guide-input-fields.js';
import {useOwnedNumericKeys} from './use-owned-numeric-keys.js';
import {workspaceFieldStore} from './workspace-field-owner.js';

export default function GuidePreparationFields({fragmentBuffer,input,kind,owner,userId,sourceContext,inputScope,readOnly=false,onChange,presentationReceipt,presentationContext,isPresentationCurrent}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
 const {workingSequence,...source}=sourceContext??{},sourceKey=JSON.stringify(source);
 const lifetime=useMemo(()=>({}),[epoch,input,kind,owner,userId,sourceKey,workingSequence,inputScope?.owner,readOnly,presentationContext]);
 const committed=useRef(null),delegate=useRef(null),raw=useRef(null),controlled=useRef(null),pending=useRef(null),composing=useRef(new Set()),compositionOwner=useRef(null),[localDraft,setLocalDraft]=useState(null),[carryVersion,setCarryVersion]=useState(0),draft=fragmentBuffer?fragmentBuffer.read('GuidePreparationFields'):localDraft;
 const setDraft=value=>{if(!fragmentBuffer)controlled.current=null;raw.current=value;if(fragmentBuffer)fragmentBuffer.write('GuidePreparationFields',value);else setLocalDraft(value);};
 const carryScope=useMemo(()=>({}),[epoch,kind,owner,userId,sourceKey,workingSequence,readOnly,presentationContext]);
 const compositionScope=useMemo(()=>({}),[carryScope,inputScope?.owner]);
 useInsertionEffect(()=>{committed.current=lifetime;return()=>{if(committed.current===lifetime)committed.current=null;};},[lifetime]);
 useInsertionEffect(()=>{const record={owner:lifetime,onChange};delegate.current=record;return()=>{if(delegate.current===record)delegate.current=null;};},[lifetime,onChange]);
 function current(){const {workingSequence:nowSequence,...nowSource}=sourceContext??{};return committed.current===lifetime&&!readOnly&&typeof userId==='string'&&!!userId&&workspaceFieldStore.actorAvailable(userId)&&workspaceFieldStore.actorVersion()===epoch&&nowSequence===workingSequence&&JSON.stringify(nowSource)===sourceKey&&typeof inputScope?.isCurrent==='function'&&inputScope.isCurrent()===true&&(presentationContext===undefined||isPresentationCurrent?.(presentationContext)===true)&&committed.current===lifetime;}
 const model=useMemo(()=>readGuideInputFields(input,kind),[input,kind]),local=draft&&(fragmentBuffer||draft.owner===lifetime)?draft:null,available=typeof userId==='string'&&!!userId&&workspaceFieldStore.actorAvailable(userId);
 useInsertionEffect(()=>{const transfer=controlled.current;if(transfer&&(transfer.scope!==carryScope||input!==transfer.before&&input!==transfer.text||input===transfer.before&&inputScope?.owner!==transfer.inputOwner))controlled.current=null;if(!fragmentBuffer)raw.current=local;const keep=compositionOwner.current===compositionScope;compositionOwner.current=compositionScope;composing.current=new Set(keep?[...composing.current].filter(key=>Object.hasOwn(local?.values??{},key)):[]);if(pending.current?.lifetime!==lifetime)pending.current=null;},[lifetime]);
 // Standalone carry also requires the original parent's explicit presentation
 // receipt. Matching text or a true/undefined callback result is never an ACK.
 const without=(record,keys,owner=record.owner)=>{const values={...record.values};for(const key of keys)delete values[key];const clearError=Array.isArray(record.errorKeys)&&record.errorKeys.some(key=>keys.includes(key));return {...record,owner,values,...(clearError?{error:null,errorKeys:null}:{})};};
 useLayoutEffect(()=>{const transfer=controlled.current,receipt=presentationReceipt;if(fragmentBuffer||!transfer||transfer.scope!==carryScope||input!==transfer.text||transfer.phase==='rejected'||receipt?.token!==transfer.token||receipt?.context!==presentationContext||receipt?.owner!==owner||receipt?.input!==input||isPresentationCurrent?.(presentationContext)!==true||!current())return;const form=transfer.phase==='accepted'?without(transfer.record,transfer.keys,lifetime):{...transfer.record,owner:lifetime};transfer.carried=form;transfer.echoCurrent=current;raw.current=form;setLocalDraft(form);if(transfer.phase==='accepted')controlled.current=null;},[lifetime,carryVersion,presentationReceipt?.token,presentationReceipt?.context,presentationReceipt?.owner,presentationReceipt?.input]);
 const latest=()=>{const value=fragmentBuffer?fragmentBuffer.read('GuidePreparationFields'):raw.current;return value&&(fragmentBuffer||value.owner===lifetime)?value:null;};
 const numericCurrent=()=>current()&&latest()===local&&!pending.current;
 const numericKeys=useOwnedNumericKeys(numericCurrent,local);
 const keysFor=key=>['gcMin','gcMax'].includes(key)?['gcMin','gcMax'].filter(name=>Object.hasOwn(local?.values??{},name)):[key];
 function restore(keys){if(!numericCurrent()||!local)return;const values={...local.values};for(const key of keys)delete values[key];const clearError=Array.isArray(local.errorKeys)&&local.errorKeys.some(key=>keys.includes(key));setDraft({...local,owner:lifetime,values,...(clearError?{error:null,errorKeys:null}:{})});}
 function commit(key){
  if(!numericCurrent()||!local||!Object.hasOwn(local.values,key))return;const keys=keysFor(key);if(keys.some(name=>composing.current.has(name)))return;
  const result=patchGuideInputFields(input,kind,Object.fromEntries(keys.map(name=>[name,local.values[name]])));if(!numericCurrent())return;
  if(!result.ok){setDraft({...local,error:result.error,errorKeys:keys});return;}if(result.text===input){restore(keys);return;}
  const record=local,editToken=fragmentBuffer?.editToken??{},attempt={lifetime,record},transfer=fragmentBuffer?null:{scope:carryScope,before:input,inputOwner:inputScope?.owner,text:result.text,record,keys,phase:'pending',token:editToken};pending.current=attempt;if(transfer)controlled.current=transfer;
  const owns=()=>current()&&pending.current===attempt&&latest()===record;
  const finish=accepted=>{try{if(fragmentBuffer){if(accepted!==false)fragmentBuffer.clearCommittedValues?.('GuidePreparationFields',record,keys,result.text,editToken);}else if(controlled.current===transfer){transfer.phase=accepted===false?'rejected':'accepted';if(transfer.phase==='rejected')controlled.current=null;else if(transfer.carried&&raw.current===transfer.carried&&transfer.echoCurrent()){const form=without(transfer.carried,keys);raw.current=form;setLocalDraft(form);controlled.current=null;}else if(transfer.echoCurrent?.())setCarryVersion(version=>version+1);}}finally{if(pending.current===attempt)pending.current=null;}};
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
  {!fragmentBuffer&&controlled.current&&input===controlled.current.text&&<p role="status">Waiting for the updated input. Your other numeric drafts are retained.</p>}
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
