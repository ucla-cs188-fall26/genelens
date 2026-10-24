import React,{useInsertionEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {readRareResearchInputFields,patchRareResearchConfigField} from '../shared/rare-research-input-fields.js';

export default function RareResearchPreparationFields({input,owner,sourceContext,readOnly=false,onChange,registerPreparationGuard,onDraftStateChange}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
 const sourceKey=JSON.stringify(sourceContext??null),scope=useMemo(()=>({}),[epoch,owner,sourceKey,readOnly]),lifetime=useMemo(()=>({}),[scope,input]);
 const committed=useRef(null),delegate=useRef(null),raw=useRef(null),composing=useRef(new Set()),pendingInput=useRef(null);
 const [drafts,setDrafts]=useState(null),[errors,setErrors]=useState(null);
 const model=useMemo(()=>readRareResearchInputFields(input),[input]);
 useInsertionEffect(()=>{
  const pending=pendingInput.current,carry=pending?.scope===scope&&pending.text===input?pending.values:new Map();
  committed.current=lifetime;raw.current={owner:lifetime,values:new Map(carry)};composing.current=new Set();pendingInput.current=null;
  return()=>{if(committed.current===lifetime){committed.current=null;raw.current=null;}};
 },[lifetime]);
 useLayoutEffect(()=>{if(raw.current?.owner===lifetime&&raw.current.values.size)setDrafts({owner:lifetime,values:new Map(raw.current.values)});},[lifetime]);
 useInsertionEffect(()=>{const captured={owner:lifetime,onChange,onDraftStateChange};delegate.current=captured;return()=>{if(delegate.current===captured)delegate.current=null;};},[lifetime,onChange,onDraftStateChange]);
 const current=()=>committed.current===lifetime&&!readOnly&&workspaceFieldStore.actorAvailable(sourceContext?.actorId)&&workspaceFieldStore.actorVersion()===epoch&&JSON.stringify(sourceContext??null)===sourceKey;
 const blocked=()=>!current()||raw.current?.owner!==lifetime||raw.current.values.size>0;
 useLayoutEffect(()=>{
  if(!registerPreparationGuard)return;
  let active=true;const cleanup=registerPreparationGuard(()=>({status:active&&!blocked()?'ready':'blocked'}));
  return()=>{active=false;if(typeof cleanup==='function')cleanup();};
 },[lifetime,registerPreparationGuard]);
 const notify=()=>{if(current()&&delegate.current?.owner===lifetime)delegate.current.onDraftStateChange?.();};
 const publish=()=>{if(current()){setDrafts({owner:lifetime,values:new Map(raw.current.values)});notify();}};
 const change=(field,value)=>{
  if(!current()||field.advancedOnly)return;
  raw.current.values.set(field.key,value);setErrors(null);publish();
 };
 const commit=field=>{
  if(!current()||composing.current.has(field.key)||!raw.current.values.has(field.key))return false;
  const draft=raw.current.values.get(field.key),result=patchRareResearchConfigField(input,field.key,draft);
  if(!result.ok){setErrors({owner:lifetime,key:field.key,message:result.error});return false;}
  raw.current.values.delete(field.key);
  pendingInput.current={scope,text:result.text,values:new Map(raw.current.values)};
  const accepted=delegate.current?.owner===lifetime?delegate.current.onChange?.(result.text):false;
  if(accepted===false&&current()){pendingInput.current=null;raw.current.values.set(field.key,draft);}
  if(current()){setErrors(null);publish();}return accepted!==false;
 };
 const keyDown=(event,field)=>{
  if(!current()||event.defaultPrevented||event.isComposing||event.nativeEvent?.isComposing||composing.current.has(field.key)||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.target!==event.currentTarget)return;
  if(event.key==='Enter'){event.preventDefault();commit(field);}
  else if(event.key==='Escape'&&raw.current.values.has(field.key)){event.preventDefault();event.stopPropagation();raw.current.values.delete(field.key);setErrors(null);publish();}
 };
 return <fieldset aria-label="Rare scenario preparation">
  <legend>Prepare simulated rare-disease scenario</legend>
  <p>Supplied simulation assumptions, not a clinical dataset or the opened DNA. Changes do not run the model. Omitted values stay omitted; Advanced JSON retains all other assumptions.</p>
  {!model.ok?<p role="status">Common fields unavailable: {model.error} Keep editing Advanced JSON.</p>:model.fields.map(field=>{
   const values=drafts?.owner===lifetime?drafts.values:pendingInput.current?.scope===scope&&pendingInput.current.text===input?pendingInput.current.values:null;
   const value=values?.has(field.key)?values.get(field.key):field.provided&&!field.advancedOnly?String(field.value):'';
   const error=errors?.owner===lifetime&&errors.key===field.key?errors.message:field.error;
   return <label key={field.key}>{field.label} ({field.unit})
    <input type="text" inputMode="decimal" data-rare-field={field.key} aria-label={field.label} value={value} readOnly={readOnly||field.advancedOnly} disabled={!workspaceFieldStore.actorAvailable(sourceContext?.actorId)}
     onChange={event=>change(field,event.target.value)} onBlur={()=>commit(field)} onKeyDown={event=>keyDown(event,field)}
     onCompositionStart={()=>{if(current())composing.current.add(field.key);}} onCompositionEnd={()=>{if(current())composing.current.delete(field.key);}}/>
    <small>{field.advancedOnly?'Advanced seed representation retained unchanged; edit it in Advanced JSON.':field.hint}</small>
    {error&&<span role="alert">{error}</span>}
   </label>;
  })}
  {drafts?.owner===lifetime&&drafts.values.size>0&&<p role="status">Finish and commit each numeric draft with Enter or by leaving its field, or press Escape to revert it. Run waits for committed input.</p>}
 </fieldset>;
}
