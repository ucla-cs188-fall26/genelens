import {useOptimizerPendingSection} from './optimizer-pending-edits.js';
import React,{useInsertionEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {readGuideInputFields,patchGuideInputFields} from '../shared/guide-input-fields.js';
import {workspaceFieldStore} from './workspace-field-owner.js';

export default function GuidePreparationFields({fragmentBuffer,input,kind,owner,userId,sourceContext,inputScope,readOnly=false,onChange}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
 const {workingSequence,...source}=sourceContext??{},sourceKey=JSON.stringify(source);
 const lifetime=useMemo(()=>({}),[epoch,input,kind,owner,userId,sourceKey,workingSequence,inputScope?.owner,readOnly]);
 const committed=useRef(null),delegate=useRef(null),[localDraft,setLocalDraft]=useState(null),draft=fragmentBuffer?fragmentBuffer.read('GuidePreparationFields'):localDraft,setDraft=value=>fragmentBuffer?fragmentBuffer.write('GuidePreparationFields',value):setLocalDraft(value);
 useInsertionEffect(()=>{committed.current=lifetime;return()=>{if(committed.current===lifetime)committed.current=null;};},[lifetime]);
 useInsertionEffect(()=>{const record={owner:lifetime,onChange};delegate.current=record;return()=>{if(delegate.current===record)delegate.current=null;};},[lifetime,onChange]);
 function current(){const {workingSequence:nowSequence,...nowSource}=sourceContext??{};return committed.current===lifetime&&!readOnly&&typeof userId==='string'&&!!userId&&workspaceFieldStore.actorAvailable(userId)&&workspaceFieldStore.actorVersion()===epoch&&nowSequence===workingSequence&&JSON.stringify(nowSource)===sourceKey&&typeof inputScope?.isCurrent==='function'&&inputScope.isCurrent()===true&&committed.current===lifetime;}
 const model=useMemo(()=>readGuideInputFields(input,kind),[input,kind]),local=draft&&(fragmentBuffer||draft.owner===lifetime)?draft:null,available=typeof userId==='string'&&!!userId&&workspaceFieldStore.actorAvailable(userId);
 const pendingRoot=useRef(null),pendingFields=model.ok?model.fields.filter(field=>Object.hasOwn(local?.values??{},field.key)&&local.values[field.key]!==String(field.provided&&field.value!==null&&['number','boolean'].includes(typeof field.value)?field.value:'')):[];
 useOptimizerPendingSection({order:10,count:pendingFields.length,current,rootRef:pendingRoot,findTarget:root=>[...root.querySelectorAll('[data-guide-field]')].find(node=>node.getAttribute('data-guide-field')===pendingFields[0]?.key)});
 function change(key,raw){if(!current())return;setDraft({owner:lifetime,values:{...local?.values,[key]:raw},error:null});}
 function update(){
  if(!current()||!local||!Object.keys(local.values).length)return;
  const changes=Object.fromEntries(Object.entries(local.values).map(([key,raw])=>[key,key==='requireGenomeWideUnique'?(raw==='true'?true:raw==='false'?false:raw):raw]));
  const result=patchGuideInputFields(input,kind,changes);
  if(!current())return;if(!result.ok){setDraft({...local,error:result.error});return;}
  if(result.text!==input&&delegate.current?.owner===lifetime)delegate.current.onChange(result.text,current,{primerEditToken:fragmentBuffer?.editToken});
  else setDraft(null);
 }
 return <fieldset ref={pendingRoot} tabIndex={-1} className="guide-preparation-fields" disabled={readOnly||!available}>
  <legend>Structured guide constraints</legend>
  <p>Edit constraints, then update the input model. Updating never runs optimization or changes DNA. Targets, supplied candidates, conflicts and cohort evidence remain in Advanced JSON and the existing source binding.</p>
  {!model.ok?<p role="alert">{model.error} Repair Advanced JSON; the original input is retained.</p>:<>
   {model.fields.map(field=>{const raw=local?.values[field.key],value=raw!==undefined?raw:field.provided&&field.value!==null&&['number','boolean'].includes(typeof field.value)?String(field.value):'';return <label key={field.key}>{field.label} ({field.unit})
    {field.key==='requireGenomeWideUnique'?<select data-guide-field={field.key} aria-label={field.label} value={value} onChange={event=>change(field.key,event.target.value)}><option value="" disabled>Omitted or supplied in Advanced JSON</option><option value="true">Required</option><option value="false">Not required</option></select>:<input type="text" inputMode="decimal" data-guide-field={field.key} aria-label={field.label} value={value} onChange={event=>change(field.key,event.target.value)}/>}
    <small>{field.defaultHint} Omitted values stay omitted unless explicitly entered.</small>{field.error&&<span role="alert">{field.error}</span>}
   </label>;})}
   <button type="button" disabled={readOnly||!available||!local||!Object.keys(local.values).length} onClick={update}>Update guide inputs</button>
   {local?.error&&<p role="alert">{local.error} No input fields were changed.</p>}
  </>}
 </fieldset>;
}
