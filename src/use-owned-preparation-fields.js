import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore} from './workspace-field-owner.js';

// Local numeric text, not a journal or scientific authorization. The parent
// retains its original Run, permission and accepted-operation policy.
export function useOwnedPreparationFields({input,owner,sourceContext,readOnly=false,onChange,registerPreparationGuard,onDraftStateChange,readFields,patchField}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
 const sourceKey=JSON.stringify(sourceContext??null),scope=useMemo(()=>({}),[epoch,owner,sourceKey,readOnly]),lifetime=useMemo(()=>({}),[scope,input]);
 const committed=useRef(null),delegate=useRef(null),raw=useRef(null),composing=useRef(new Set()),pendingInput=useRef(null);
 const [drafts,setDrafts]=useState(null),[errors,setErrors]=useState(null);
 const model=useMemo(()=>readFields(input),[input,readFields]);
 useInsertionEffect(()=>{
  const pending=pendingInput.current,carry=pending?.scope===scope&&pending.text===input?pending.values:new Map();
  committed.current=lifetime;raw.current={owner:lifetime,values:new Map(carry)};composing.current=new Set(pending?.scope===scope&&pending.text===input?[...(pending.composing||[])].filter(key=>carry.has(key)):[]);pendingInput.current=null;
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
  const draft=raw.current.values.get(field.key),result=patchField(input,field.key,draft);
  if(!result.ok){setErrors({owner:lifetime,key:field.key,message:result.error});return false;}
  raw.current.values.delete(field.key);
  pendingInput.current={scope,text:result.text,values:new Map(raw.current.values),composing:new Set(composing.current)};
  const accepted=delegate.current?.owner===lifetime?delegate.current.onChange?.(result.text):false;
  if(accepted===false&&current()){pendingInput.current=null;raw.current.values.set(field.key,draft);}
  if(current()){setErrors(null);publish();}return accepted!==false;
 };
 const keyDown=(event,field)=>{
  if(!current()||event.defaultPrevented||event.isComposing||event.nativeEvent?.isComposing||composing.current.has(field.key)||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.target!==event.currentTarget)return;
  if(event.key==='Enter'){event.preventDefault();commit(field);}
  else if(event.key==='Escape'&&raw.current.values.has(field.key)){event.preventDefault();event.stopPropagation();raw.current.values.delete(field.key);setErrors(null);publish();}
 };
 const valueFor=field=>{
  const values=drafts?.owner===lifetime?drafts.values:pendingInput.current?.scope===scope&&pendingInput.current.text===input?pendingInput.current.values:null;
  return values?.has(field.key)?values.get(field.key):field.provided&&!field.advancedOnly?String(field.value):'';
 };
 const revert=field=>{if(!current()||!raw.current.values.has(field.key))return false;raw.current.values.delete(field.key);setErrors(null);publish();return true;};
 return {model,valueFor,errorFor:field=>errors?.owner===lifetime&&errors.key===field.key?errors.message:field.error,change,commit,keyDown,revert,
  isReady:()=>!blocked(),canCommitAlone:field=>current()&&raw.current?.owner===lifetime&&[...raw.current.values.keys()].every(key=>key===field.key),
  compositionStart:field=>{if(current())composing.current.add(field.key);},compositionEnd:field=>{if(current())composing.current.delete(field.key);},
  dirty:drafts?.owner===lifetime&&drafts.values.size>0,available:workspaceFieldStore.actorAvailable(sourceContext?.actorId)};
}
