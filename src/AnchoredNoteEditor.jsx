import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { noteDraftRecord, readNoteDraft } from '../shared/annotation-note-draft.js';
import { annotationCoordinates } from './annotation-coordinates.js';

export function AnchoredNoteEditor({ annotation, onSave, onClose, onError,workspaceId='legacy',userId='legacy',readOnly=false,compact=false,registerDraftGuard,sequenceLength }) {
  const [text,setText]=useState(annotation.label||''),[status,setStatus]=useState('Saved'),[storageError,setStorageError]=useState(''),[legacyDraft,setLegacyDraft]=useState(null),[scopedUnknown,setScopedUnknown]=useState(null),[conflict,setConflict]=useState(false),[saving,setSaving]=useState(false),[saveEpoch,setSaveEpoch]=useState(0);
  const draftKey=`biolens:annotation-draft:${encodeURIComponent(userId)}:${encodeURIComponent(workspaceId)}:${annotation.id}`;
  const legacyKey=`biolens:annotation-draft:${annotation.id}`,latest=useRef(null),inflight=useRef(null),mounted=useRef(false),acknowledged=useRef(annotation.label||''),loaded=useRef(null),failed=useRef(false),draft=useRef(null),needsReview=useRef(false),accepted=useRef(null),liveObserved=useRef(null);
  const legacyOwner=useMemo(()=>({}),[draftKey,readOnly,annotation.start,annotation.end,annotation.anchor]),committedLegacy=useRef(null),unattached=useRef(null),observedUnknown=useRef(null);
  useLayoutEffect(()=>{committedLegacy.current=legacyOwner;return()=>{if(committedLegacy.current===legacyOwner)committedLegacy.current=null;};},[legacyOwner]);
  const presentation=useRef(null),inputGeneration=useRef(0),presentationKey=JSON.stringify([draftKey,readOnly,annotation.label,annotation.start,annotation.end,annotation.anchor]);
  if(presentation.current?.key!==presentationKey)presentation.current={key:presentationKey};
  useLayoutEffect(()=>{latest.current={text,key:draftKey,id:annotation.id,onSave,onError,readOnly,label:annotation.label||'',identity:{workspaceId,userId,annotationId:annotation.id}};if(!readOnly)liveObserved.current={key:draftKey,label:annotation.label||''};},[text,draftKey,annotation.id,annotation.label,onSave,onError,readOnly,workspaceId,userId]);
  useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useLayoutEffect(()=>{
    if(!registerDraftGuard)return;
    let active=true;
    const read=()=>{
      if(!active||!mounted.current||latest.current?.key!==draftKey)return {status:'unavailable'};
      try{
        const raw=localStorage.getItem(draftKey),stored=readNoteDraft(raw,latest.current.identity),legacy=localStorage.getItem(legacyKey),backup=localStorage.getItem(`${draftKey}:unreviewed-source`),unknown=stored.status==='unknown'?raw:null;
        const reviewed=unattached.current;
        if((unknown!==null||legacy!==null||backup!==null)&&!(reviewed?.owner===committedLegacy.current&&reviewed.raw===unknown&&reviewed.legacy===legacy&&reviewed.backup===backup))return {status:'unknown'};
      }catch{return {status:'storage-failed'};}
      if(inflight.current)return {status:'pending'};
      if(needsReview.current)return {status:'conflict'};
      if(latest.current.text!==baseline(latest.current)||draft.current&&draft.current.text!==baseline(latest.current))return {status:'dirty'};
      return {status:'clean'};
    };
    const cleanup=registerDraftGuard(read);
    return()=>{active=false;if(typeof cleanup==='function')cleanup();};
  },[registerDraftGuard,draftKey,readOnly,annotation.label,annotation.start,annotation.end,annotation.anchor]);
  const storageFailure=error=>{if(mounted.current)setStorageError(`Local persistence unavailable: ${error.message}. Keep this editor open or copy its text before reload.`);};
  const markReview=value=>{needsReview.current=value;if(mounted.current)setConflict(value);};
  const baseline=current=>accepted.current?.key===current.key&&[accepted.current.previous,accepted.current.text].includes(current.label)?accepted.current.text:current.label;
  const persist=record=>{
    draft.current=record;
    try{
      const key=latest.current.key,raw=localStorage.getItem(key);
      if(readNoteDraft(raw,latest.current.identity).status==='unknown'){
        const backupKey=`${key}:unreviewed-source`,backup=localStorage.getItem(backupKey);
        if(backup!==null&&backup!==raw)throw new Error('Another unreviewed draft already occupies the recovery slot; original records were retained');
        if(backup===null)localStorage.setItem(backupKey,raw);
      }
      localStorage.setItem(latest.current.key,JSON.stringify(record));setStorageError('');
    }catch(error){storageFailure(error);}
  };
  useEffect(()=>{
    if(loaded.current!==draftKey){
      loaded.current=draftKey;acknowledged.current=readOnly?null:annotation.label||'';failed.current=false;accepted.current=null;draft.current=null;markReview(false);setStorageError('');setScopedUnknown(null);
      try{
        const saved=localStorage.getItem(draftKey);
        // Old ID-only records cannot prove which workspace or user authored
        // them. Keep them recoverable for explicit review; never attach them.
        const legacyRaw=localStorage.getItem(legacyKey),backupRaw=localStorage.getItem(`${draftKey}:unreviewed-source`);
        setLegacyDraft(legacyRaw);
        const parsed=readNoteDraft(saved,latest.current.identity);
        observedUnknown.current={key:draftKey,raw:parsed.status==='unknown'?saved:null,legacy:legacyRaw,backup:backupRaw};
        setScopedUnknown(parsed.status==='unknown'?parsed.text:backupRaw);
        if(parsed.status==='known'){
          draft.current=parsed.record;setText(parsed.record.text);markReview(!readOnly&&parsed.record.text!==annotation.label&&parsed.record.baselineLabel!==annotation.label);setStatus(readOnly?'Local draft retained during read-only inspection':parsed.record.text!==annotation.label?'Local only':'Saved');
          if(!readOnly&&parsed.record.text===(annotation.label||'')){draft.current=null;if(localStorage.getItem(draftKey)===saved)localStorage.removeItem(draftKey);}
        }
        else{setText(annotation.label||'');setStatus('Saved');}
      }catch(error){observedUnknown.current=null;storageFailure(error);setText(annotation.label||'');setLegacyDraft(null);}
    }else if(!readOnly){
      const previous=acknowledged.current;acknowledged.current=annotation.label||'';
      setSaveEpoch(epoch=>epoch+1);
      const record=draft.current,pending=inflight.current;
      if(record&&record.text===annotation.label&&latest.current.text===annotation.label&&!pending){
        try{const raw=localStorage.getItem(draftKey),stored=readNoteDraft(raw,latest.current.identity);if(raw===null||stored.status==='known'&&stored.record.text===record.text&&stored.record.baselineLabel===record.baselineLabel){draft.current=null;markReview(false);setStatus('Saved');if(raw!==null&&localStorage.getItem(draftKey)===raw)localStorage.removeItem(draftKey);}}catch(error){storageFailure(error);}
      }
      else if(record&&record.text!==annotation.label){const ownPending=pending?.key===draftKey&&pending.text===annotation.label&&pending.baseline===record.baselineLabel;markReview(!ownPending&&record.baselineLabel!==baseline(latest.current));}
      else if(!record&&latest.current.text===previous){setText(annotation.label||'');setStatus('Saved');}
    }
  },[draftKey,annotation.label,readOnly]);
  async function save(mode='automatic'){
    const current=latest.current;if(!current||current.readOnly||!mounted.current||failed.current&&mode==='automatic')return;
    if(inflight.current){const pending=inflight.current;if(pending.key!==current.key||pending.text===current.text)return pending.promise;await pending.promise;if(pending.succeeded&&mounted.current&&latest.current.key===current.key&&latest.current.text!==acknowledged.current)return save();return;}
    if(mode==='review'){accepted.current=null;persist(noteDraftRecord(current.identity,current.text,current.label));markReview(false);}
    const record=draft.current||noteDraftRecord(current.identity,current.text,baseline(current));
    if(record.baselineLabel!==baseline(current)&&current.text!==baseline(current)){markReview(true);return;}
    if(needsReview.current)return;
    if(current.text===baseline(current))return;
    failed.current=false;const submitted={...current,baseline:record.baselineLabel,presentation:presentation.current,inputGeneration:inputGeneration.current};setStatus('Syncing');setSaving(true);
    const pending={key:submitted.key,text:submitted.text,baseline:submitted.baseline,promise:null,succeeded:false};inflight.current=pending;
    pending.promise=(async()=>{
      try{
        await submitted.onSave({id:submitted.id,label:submitted.text});
        pending.succeeded=true;
        const observed=liveObserved.current?.key===submitted.key?liveObserved.current.label:submitted.baseline,compatible=[submitted.baseline,submitted.text].includes(observed);
        // Advance a newer draft only through our accepted operation, never
        // through an unrelated collaborator label or an unknown legacy record.
        try{const stored=readNoteDraft(localStorage.getItem(submitted.key),submitted.identity);if(stored.status==='known'&&stored.record.baselineLabel===submitted.baseline&&compatible){if(stored.record.text===submitted.text)localStorage.removeItem(submitted.key);else localStorage.setItem(submitted.key,JSON.stringify(noteDraftRecord(submitted.identity,stored.record.text,submitted.text)));}}catch(error){storageFailure(error);}
        if(mounted.current&&latest.current.key===submitted.key){
          if(compatible){accepted.current={key:submitted.key,previous:submitted.baseline,text:submitted.text};acknowledged.current=submitted.text;if(draft.current?.baselineLabel===submitted.baseline)draft.current=latest.current.text===submitted.text?null:noteDraftRecord(submitted.identity,latest.current.text,submitted.text);markReview(false);setStatus(latest.current.text===submitted.text?'Saved':'Local only');}
          else{accepted.current=null;markReview(true);setStatus('Local only');}
          setSaveEpoch(epoch=>epoch+1);
        }
      }catch(error){if(mounted.current&&latest.current.key===submitted.key&&inputGeneration.current===submitted.inputGeneration&&latest.current.text===submitted.text){failed.current=true;setStatus('Sync failed');if(!latest.current.readOnly&&presentation.current===submitted.presentation)submitted.onError?.(error.message);}}
      finally{if(inflight.current===pending)inflight.current=null;if(mounted.current&&latest.current.key===submitted.key)setSaving(false);}
    })();
    return pending.promise;
  }
  const change=value=>{if(!mounted.current||latest.current?.readOnly||latest.current?.key!==draftKey||committedLegacy.current!==legacyOwner)return;inputGeneration.current++;failed.current=false;latest.current={...latest.current,text:value};setText(value);setStatus('Local only');persist(noteDraftRecord(latest.current.identity,value,draft.current?.baselineLabel??baseline(latest.current)));};
  const discard=()=>{const current=latest.current;if(current.readOnly||inflight.current)return;failed.current=false;accepted.current=null;acknowledged.current=current.label;latest.current={...current,text:current.label};setText(current.label);persist(noteDraftRecord(current.identity,current.label,current.label));markReview(false);setStatus('Saved');};
  const leaveUnattached=()=>{
    if(!mounted.current||committedLegacy.current!==legacyOwner||latest.current?.key!==draftKey)return;
    try{
      const raw=localStorage.getItem(draftKey),stored=readNoteDraft(raw,latest.current.identity);
      const current={raw:stored.status==='unknown'?raw:null,legacy:localStorage.getItem(legacyKey),backup:localStorage.getItem(`${draftKey}:unreviewed-source`)},observed=observedUnknown.current;
      if(observed?.key!==draftKey||current.legacy!==observed.legacy||current.raw!==null&&current.raw!==observed.raw||current.backup!==observed.backup&&!(observed.raw!==null&&current.backup===observed.raw)){
        setStatus('Retained legacy data changed after this review. Refresh retained legacy review before deciding whether to leave it unattached.');return;
      }
      unattached.current={owner:legacyOwner,...current};
      setStatus('Original legacy draft retained without attaching it. Current local edits still need saving or review.');
    }catch(error){storageFailure(error);}
  };
  const refreshLegacy=()=>{
    if(!mounted.current||committedLegacy.current!==legacyOwner||latest.current?.key!==draftKey)return;
    try{
      const raw=localStorage.getItem(draftKey),parsed=readNoteDraft(raw,latest.current.identity),legacy=localStorage.getItem(legacyKey),backup=localStorage.getItem(`${draftKey}:unreviewed-source`);
      observedUnknown.current={key:draftKey,raw:parsed.status==='unknown'?raw:null,legacy,backup};unattached.current=null;
      setLegacyDraft(legacy);setScopedUnknown(parsed.status==='unknown'?parsed.text:backup);
      setStatus('Current retained legacy draft is shown for review; it has not been attached or acknowledged.');
    }catch(error){storageFailure(error);}
  };
  useEffect(()=>{if(readOnly||text===acknowledged.current||status==='Sync failed'||conflict)return;const timer=setTimeout(()=>{void save();},750);return()=>clearTimeout(timer);},[text,draftKey,readOnly,saveEpoch,status,conflict]);
  return <section className={compact?'anchored-note-editor anchored-note-editor-compact':'anchored-note-editor'}>{!compact&&<header><strong>{annotationCoordinates(annotation,{sequenceLength})}</strong><button aria-label="Close annotation editor" onClick={()=>{void save();onClose();}}>×</button></header>}
    {compact?<input aria-label={`Rename annotation ${annotation.id}`} maxLength={200} value={text} readOnly={readOnly} disabled={false} onChange={event=>change(event.target.value)} onBlur={()=>{void save();}}/>:<textarea aria-label="Edit anchored annotation text" autoFocus rows={3} maxLength={2000} value={text} readOnly={readOnly} disabled={false} onChange={event=>change(event.target.value)} onBlur={()=>{void save();}}/>}<small role="status">{readOnly&&draft.current?'Local draft retained during read-only inspection':conflict?'Annotation changed remotely; review your draft and the current saved text before applying.':storageError||status}</small>{storageError&&conflict&&<small role="status">{storageError}</small>}{status==='Sync failed'&&!readOnly&&<button onClick={()=>{void save('retry');}}>Retry annotation save</button>}
    {conflict&&<div><label>{readOnly?'Read-only annotation text':'Current saved annotation text'} <textarea aria-label={readOnly?'Read-only annotation text':'Current saved annotation text'} readOnly value={annotation.label||''}/></label><button disabled={readOnly||saving} onClick={()=>{void save('review');}}>Apply reviewed annotation draft</button><button disabled={readOnly||saving} onClick={discard}>Discard local annotation draft</button></div>}
    {(legacyDraft!==null||scopedUnknown!==null)&&<details><summary>Review legacy annotation draft (owner or baseline unknown)</summary><p>This older draft has no verified authoring baseline and has not been attached. Review it before copying and saving it to this note.</p><textarea aria-label="Legacy annotation draft preview" readOnly value={scopedUnknown??legacyDraft}/><button disabled={readOnly||saving||(scopedUnknown??legacyDraft).length>2000} onClick={()=>{const value=scopedUnknown??legacyDraft;change(value);void save('review');}}>Recover and save legacy draft to this note</button><button type="button" onClick={leaveUnattached}>Leave legacy draft unattached (retain original)</button><button type="button" onClick={refreshLegacy}>Refresh retained legacy review</button>{(scopedUnknown??legacyDraft).length>2000&&<small>Legacy text exceeds this note's 2,000-character limit. Its original stored copy is retained.</small>}</details>}
  </section>;
}
