import {useCallback,useInsertionEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore} from './workspace-field-owner.js';

// A presentation draft only. Its owner retains scientific value and persistence.
export function useOwnedNumericDraft({value,owner,context,readOnly=false,onCommit,min,max,label,integer=false,allowEmpty=false,commitChangedOnce=false,commitValidOnChange=false,operation='Generation'}){
  const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  const lifetime=useMemo(()=>({}),[epoch,owner,context,value,readOnly,min,max,integer,allowEmpty,commitChangedOnce,commitValidOnChange]);
  const committed=useRef(null),delegate=useRef(null),presentation=useRef(null),pendingIntent=useRef(null),published=useRef(null),[draft,setDraft]=useState(null);
  useInsertionEffect(()=>{committed.current=lifetime;return()=>{if(committed.current===lifetime)committed.current=null;};},[lifetime]);
  useInsertionEffect(()=>{const entry={lifetime,onCommit};delegate.current=entry;return()=>{if(delegate.current===entry)delegate.current=null;};},[lifetime,onCommit]);
  const readable=()=>committed.current===lifetime&&workspaceFieldStore.actorAvailable()&&workspaceFieldStore.actorVersion()===epoch;
  const current=()=>!readOnly&&readable();
  const raw=draft?.owner===lifetime?draft.raw:String(value);
  const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  const parsed=allowEmpty&&raw===''?'':raw.trim()!==''&&decimal.test(raw.trim())?Number(raw):NaN;
  const valid=allowEmpty&&parsed===''||Number.isFinite(parsed)&&(!integer||Number.isSafeInteger(parsed))&&parsed>=min&&parsed<=max;
  const dirty=raw!==String(value);
  const error=valid?null:`${label}: enter ${integer?'a whole number':'a finite value'} from ${min} to ${max}${allowEmpty?', or leave blank':''}.`;
  useInsertionEffect(()=>{
    const entry={lifetime,parsed,valid,dirty};presentation.current=entry;
    if(pendingIntent.current===draft)pendingIntent.current=null;
    return()=>{if(presentation.current===entry)presentation.current=null;};
  },[lifetime,draft,parsed,valid,dirty]);
  function commit(){
    const entry=presentation.current;
    if(!current()||pendingIntent.current?.owner===lifetime||entry?.lifetime!==lifetime||!entry.valid||delegate.current?.lifetime!==lifetime)return;
    if(commitChangedOnce&&(!entry.dirty||published.current===entry))return;
    if(commitChangedOnce)published.current=entry;
    setDraft(null);delegate.current.onCommit(entry.parsed);
  }
  function onChange(event){
    if(!current())return;
    const next={owner:lifetime,raw:event.target.value};
    // Event-owned invalidation only: it cannot grant authority or commit value.
    // Block retained Run immediately, even before React commits this draft.
    pendingIntent.current=next;
    setDraft(previous=>current()?next:previous);
    // Explicitly opted-in navigation fields retain their original immediate
    // valid action while incomplete text remains a local draft.
    if(commitValidOnChange){
      const nextValue=next.raw.trim()!==''&&decimal.test(next.raw.trim())?Number(next.raw):NaN;
      if(current()&&!event.isComposing&&!event.nativeEvent?.isComposing&&Number.isFinite(nextValue)&&(!integer||Number.isSafeInteger(nextValue))&&nextValue>=min&&nextValue<=max&&delegate.current?.lifetime===lifetime)delegate.current.onCommit(nextValue);
    }
  }
  function onKeyDown(event){
    if(!current()||event.defaultPrevented||event.target!==event.currentTarget||event.isComposing||event.keyCode===229||event.nativeEvent?.isComposing||event.nativeEvent?.keyCode===229||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
    if(event.key==='Enter'){event.preventDefault();commit();}
    else if(event.key==='Escape'){event.preventDefault();pendingIntent.current=null;setDraft(null);}
  }
  const canReadCommitted=useCallback(()=>readable()&&pendingIntent.current?.owner!==lifetime&&presentation.current?.lifetime===lifetime&&presentation.current.valid&&!presentation.current.dirty,[lifetime]);
  // Group preparation may read current local text without granting Run authority.
  const readPrepared=useCallback(()=>{const entry=presentation.current;if(!current()||pendingIntent.current?.owner===lifetime||entry?.lifetime!==lifetime||!entry.valid)return null;return Object.freeze({value:entry.parsed,dirty:entry.dirty});},[lifetime]);
  const reset=useCallback(()=>{if(!current())return false;const next={owner:lifetime,raw:String(value)};pendingIntent.current=next;setDraft(previous=>current()?next:previous);return true;},[lifetime]);
  const canRun=useCallback(()=>!readOnly&&canReadCommitted(),[lifetime,canReadCommitted]);
  return {raw,error,dirty,valid,onChange,onKeyDown,canRun,canReadCommitted,readPrepared,reset,
    guidance:dirty?`Press Enter to commit ${label.toLowerCase()}, or Escape to restore the last committed value. ${operation} waits for an explicit commit.`:null};
}
