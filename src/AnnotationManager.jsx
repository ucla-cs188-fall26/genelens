import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import AnnotationIntervalFields from './AnnotationIntervalFields.jsx';
import { AnchoredNoteEditor } from './AnchoredNoteEditor.jsx';
import { annotationCoordinates } from './annotation-coordinates.js';
import {restoredAnnotationTarget} from '../shared/annotation-restoration.js';

export function AnnotationManager({ state, range, onAction, onFocus, onError,chromosomes=[],referenceState=state,referenceChromosomes=chromosomes,readOnly=false,isLive=true,onEditNote,workspaceId='legacy',userId='legacy',readContext,selectionAvailable=true,browsingReference=false,canEditNote=()=>true,onReturnWorking }) {
  const [query, setQuery] = useState(""), [includeDeleted, setIncludeDeleted] = useState(false);
  const [editing,setEditing]=useState(null),[filterMessage,setFilterMessage]=useState('');
  const [expanded,setExpanded]=useState(null),[page,setPage]=useState(0),draftGuards=useRef(new Map()),switchSerial=useRef(0),lastExpanded=useRef(null),currentAnnotations=useRef(null),openers=useRef(new Map());
  const search=useRef(null),owner=JSON.stringify([userId,workspaceId]);
  const context=readContext?.(),commandIntent=useRef(0),committed=useRef(null);
  const token=useMemo(()=>({}),[owner,readOnly,isLive,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,context?.sourceKey,context?.generation,context?.historyIndex,context?.session]);
  // Permission/source changes retire action authority, not the same owner's
  // unsaved child editor. Account/session replacement never revives an old one.
  const editorOwner=useMemo(()=>({}),[owner,context?.session]);
  useLayoutEffect(()=>{committed.current=token;return()=>{if(committed.current===token)committed.current=null;};},[token]);
  const canReanchor=selectionAvailable&&Number.isSafeInteger(range?.start)&&Number.isSafeInteger(range?.end)&&range.start>=0&&range.end>=range.start&&range.end<=(state.sequence?.length??0);
  const rangeToken=useMemo(()=>({}),[token,selectionAvailable,range?.start,range?.end,state.view?.strand]),committedRange=useRef(null);
  useLayoutEffect(()=>{committedRange.current=rangeToken;return()=>{if(committedRange.current===rangeToken)committedRange.current=null;};},[rangeToken]);
  const owns=()=>{
    if(committed.current!==token||readOnly||!isLive)return false;
    if(!readContext)return true;
    const current=readContext(context);
    return !!context&&context.workspaceId===workspaceId&&context.userId===userId&&current?.workspaceId===workspaceId&&current.userId===userId&&current.generation===context.generation&&current.historyIndex===context.historyIndex&&current.historyIndex===null&&current.sourceKey===context.sourceKey&&current.currentIntent===true&&current.canAnnotate===true;
  };
  const reportError=error=>{if(owns())onError?.(error);};
  const allItems=[...state.annotations, ...(includeDeleted ? state.deletedAnnotations || [] : [])];
  const allKnown=[...state.annotations,...(state.deletedAnnotations||[])];
  useLayoutEffect(()=>{const captured={token,ids:new Set(allKnown.map(a=>a.id)),liveIds:new Set(state.annotations.map(a=>a.id))};currentAnnotations.current=captured;return()=>{if(currentAnnotations.current===captured)currentAnnotations.current=null;};},[token,state.annotations,state.deletedAnnotations]);
  const restoration=useMemo(()=>new Map((includeDeleted?state.deletedAnnotations||[]:[]).map(annotation=>{
    try{restoredAnnotationTarget(annotation,state);return [annotation.id,{mode:'original'}];}
    catch(error){return [annotation.id,{mode:annotation.anchor?.domain==='reference'?'unavailable':'selection',reason:error.message}];}
  })),[includeDeleted,state]);
  const needsRestoreSelection=annotation=>restoration.get(annotation.id)?.mode==='selection';
  const matches=a=>`${a.label} ${a.author} ${a.status} ${a.mappingStatus} ${annotationCoordinates(a,{sequenceLength:state.sequence?.length})} ${(a.tags || []).join(" ")}`.toLowerCase().includes(query.toLowerCase());
  const activeId=editing?.owner===owner?editing.id:null;
  const items=allItems.filter(a=>matches(a)||a.id===activeId);
  const expandedId=expanded?.owner===editorOwner?expanded.id:null;
  const knownExpanded=allKnown.find(a=>a.id===expandedId);
  const expandedAnnotation=expandedId?(knownExpanded||(lastExpanded.current?.owner===editorOwner&&lastExpanded.current.id===expandedId?lastExpanded.current.annotation:expanded.annotation)):null;
  const unavailableId=expandedId&&!knownExpanded?expandedId:null;
  useLayoutEffect(()=>{if(expandedId&&knownExpanded)lastExpanded.current={owner:editorOwner,id:expandedId,annotation:knownExpanded};else if(!expandedId)lastExpanded.current=null;},[editorOwner,expandedId,knownExpanded]);
  const lastPage=Math.max(0,Math.ceil(items.length/50)-1),visiblePage=Math.min(page,lastPage);
  const pageItems=items.slice(visiblePage*50,(visiblePage+1)*50);
  const shownItems=expandedAnnotation&&!pageItems.includes(expandedAnnotation)?[...pageItems,expandedAnnotation]:pageItems;
  useLayoutEffect(()=>{setPage(value=>Math.min(value,lastPage));},[lastPage]);
  const registerGuards=useMemo(()=>{
    const register=kind=>read=>{
      const slot={read,token,id:expandedId};draftGuards.current.set(kind,slot);
      return()=>{if(draftGuards.current.get(kind)===slot)draftGuards.current.delete(kind);};
    };
    return {note:register('note'),interval:register('interval')};
  },[token,expandedId]);
  const openerRef=id=>{
    let slot;
    return node=>{if(node){slot={node};openers.current.set(id,slot);}else if(openers.current.get(id)===slot)openers.current.delete(id);};
  };
  const canInspect=()=>{
    if(committed.current!==token)return false;
    if(!readContext)return true;
    const current=readContext(context);
    return !!current&&current.workspaceId===workspaceId&&current.userId===userId&&current.generation===context?.generation&&current.historyIndex===context?.historyIndex&&current.sourceKey===context?.sourceKey&&current.currentIntent===true;
  };
  const hasEndpoints=a=>['highlight','text'].includes(a.kind)&&a.end>a.start&&a.anchor?.kind!=='boundary'&&!(state.deletedAnnotations||[]).some(item=>item.id===a.id);
  const switchEditor=(id,closingNode)=>{
    if(!canInspect())return false;
    if(id===expandedId)return true;
    const serial=++switchSerial.current;
    if(expandedAnnotation){
      const kinds=hasEndpoints(expandedAnnotation)||expanded.hadEndpoints?['note','interval']:['note'];
      const captured=kinds.map(kind=>draftGuards.current.get(kind));
      for(let index=0;index<captured.length;index++){
        const slot=captured[index];let status='unavailable';
        try{if(slot?.token===token&&slot.id===expandedId)status=slot.read()?.status;}catch{}
        if(status!=='clean'||serial!==switchSerial.current||!canInspect()||draftGuards.current.get(kinds[index])!==slot){setFilterMessage('Keep this annotation open. Save, retry, review or discard its local draft before closing or editing another annotation.');return false;}
      }
    }
    if(serial!==switchSerial.current||!canInspect())return false;
    const annotation=allKnown.find(a=>a.id===id);
    if(id!==null&&!annotation)return false;
    const opener=openers.current.get(expandedId)?.node;
    setExpanded(id===null?null:{id,owner:editorOwner,annotation,hadEndpoints:hasEndpoints(annotation)});setFilterMessage('');
    if(id===null&&closingNode)queueMicrotask(()=>{
      if(!canInspect())return;
      const doc=closingNode.ownerDocument||(typeof document==='undefined'?null:document),focused=doc?.activeElement;
      if(focused&&focused!==doc.body&&focused!==closingNode&&focused.isConnected!==false)return;
      if(hasDestination(opener))opener.focus();else if(hasDestination(search.current))search.current.focus();
    });
    return true;
  };
  const hasDestination=node=>!!node?.isConnected&&typeof node.focus==='function'&&(typeof document==='undefined'||node!==document.body)&&!node.disabled&&!node.matches?.(':disabled')&&!node.closest?.('[hidden],[inert]')&&(typeof node.getClientRects!=='function'||node.getClientRects().length>0);
  const restoreSearch=destination=>queueMicrotask(()=>{
    // A deliberate, connected destination wins. Do not steal focus from a
    // modal handoff or an editor that mounted after the row disappeared.
    if(hasDestination(destination))return;
    const current=typeof document==='undefined'?null:document.activeElement;
    if(current&&current!==document.body&&hasDestination(current))return;
    if(hasDestination(search.current))search.current.focus();
  });
  useEffect(()=>{
    if(editing&&(editing.owner!==owner||!allItems.some(a=>a.id===editing.id))){
      setEditing(null);setFilterMessage(editing.owner===owner?'The edited annotation is no longer available in this list.':'');
      if(editing.owner===owner)restoreSearch(null);
    }
  },[owner,editing,state.annotations,state.deletedAnnotations,includeDeleted]);
  const leaveRow=(event,a)=>{
    if(event.currentTarget.contains(event.relatedTarget))return;
    setEditing(current=>current?.owner===owner&&current.id===a.id?null:current);
    if(!matches(a)&&a.id!==expandedId){setFilterMessage('Editing finished. This annotation no longer matches the search.');restoreSearch(event.relatedTarget);}
  };
  const focusOutsideRow=event=>{
    if(event.target.closest?.('article'))return;
    // A focused conflict control can disappear after discard. Do not depend
    // exclusively on that removed control delivering a row blur: the next
    // deliberate focus outside the row also ends its filter retention.
    const active=allItems.find(a=>a.id===activeId);
    setEditing(current=>current?.owner===owner?null:current);
    if(active&&!matches(active)&&active.id!==expandedId)setFilterMessage('Editing finished. This annotation no longer matches the search.');
  };
  const call = (type, payload,usesSelection=false) => {
    if(!owns())return Promise.resolve(false);
    if(currentAnnotations.current?.token!==token||payload?.id&&!currentAnnotations.current.ids.has(payload.id))return Promise.resolve(false);
    if(usesSelection&&(!canReanchor||committedRange.current!==rangeToken))return Promise.resolve(false);
    const intent=++commandIntent.current;
    return Promise.resolve(onAction(type,payload)).catch(error=>{if(intent===commandIntent.current)reportError(error);});
  };
  const saveChild=(id,payload)=>{
    if(!owns()||currentAnnotations.current?.token!==token||!currentAnnotations.current.liveIds.has(id))return Promise.reject(new Error('This annotation is no longer editable here; its local draft was retained.'));
    return onAction('updateAnnotation',payload);
  };
  return <section className="annotation-manager" aria-label="Project annotations" onFocusCapture={focusOutsideRow}>
    {browsingReference&&<p role="status">Showing saved annotations from the opened working construct {state.genome} {state.chrom}, including its retained reference notes. Browsing elsewhere does not change their targets. Inline text, metadata and original-target restore remain available when editable. Return to opened DNA before reanchoring to a working selection or opening a working annotation in the separate text editor. Retained reference notes remain available in that editor regardless of their spatial visibility. {onReturnWorking&&<button type="button" onClick={onReturnWorking}>Return to opened DNA</button>}</p>}
    {!selectionAvailable&&!browsingReference&&<p role="status">A single current working selection is unavailable; selection-based reanchoring and deleted-target restoration are disabled.</p>}
    <input ref={search} aria-label="Search annotations" placeholder="Text, author, tag, status…" value={query} onChange={e => {commandIntent.current++;setQuery(e.target.value);setEditing(null);setFilterMessage('Search updated; matching annotations are shown.');}}/>
    <label className="annotation-include-deleted"><input type="checkbox" checked={includeDeleted} onChange={e => {commandIntent.current++;setIncludeDeleted(e.target.checked);}}/> Include deleted targets and notes</label>
    {items.length === 0 && <p>No matching annotations.</p>}
    {filterMessage&&<p role="status">{filterMessage}</p>}
    {unavailableId&&<p role="status">The open annotation is no longer available. Its read-only editor retains the local draft for copying or review; it has not been applied to another annotation.</p>}
    <p>{items.length} annotations · {items.length?visiblePage*50+1:0}–{Math.min(items.length,(visiblePage+1)*50)} shown</p>
    <button type="button" disabled={visiblePage===0} onClick={()=>{if(canInspect())setPage(value=>Math.max(0,value-1));}}>Previous annotations</button>
    <button type="button" disabled={visiblePage>=lastPage} onClick={()=>{if(canInspect())setPage(value=>Math.min(lastPage,value+1));}}>Next annotations</button>
    {shownItems.map(a => <article key={a.id} onFocusCapture={()=>{setEditing({owner,id:a.id});}} onBlurCapture={event=>leaveRow(event,a)}><button title="Inspect annotation" onClick={() => {if(canInspect())onFocus(a,{zoom:false});}}>{a.label || a.kind || "Annotation"}</button><button type="button" aria-label={`Frame ${a.label||a.kind||'Annotation'}`} onClick={()=>{if(canInspect())onFocus(a,{zoom:true});}}>Frame</button><button type="button" ref={openerRef(a.id)} onClick={()=>switchEditor(a.id)} aria-expanded={expandedId===a.id}>Edit details</button><small>{annotationCoordinates(a,{sequenceLength:state.sequence?.length})} · {a.status || "open"} · {a.mappingStatus || "anchored"} · {a.author}</small>
      {expandedId===a.id&&<div aria-label={`Annotation details ${a.id}`}>
      {(!matches(a)||!pageItems.includes(a))&&<p role="status">This open annotation is outside the current roster page or filter. Its editor remains open.</p>}
      <button type="button" onClick={event=>switchEditor(null,event?.currentTarget)}>Close details</button>
      <AnchoredNoteEditor sequenceLength={state.sequence?.length} key={'note:'+JSON.stringify([userId,workspaceId,a.id])} registerDraftGuard={registerGuards.note} compact annotation={a} workspaceId={workspaceId} userId={userId} readOnly={readOnly||a.id===unavailableId||(state.deletedAnnotations||[]).some(item=>item.id===a.id)} onSave={payload=>saveChild(a.id,payload)} onError={reportError}/>
      {onEditNote&&a.id!==unavailableId&&!(state.deletedAnnotations||[]).some(item=>item.id===a.id)&&<button disabled={readOnly||!canEditNote(a)} onClick={()=>{if(owns()&&currentAnnotations.current?.token===token&&currentAnnotations.current.ids.has(a.id)&&canEditNote(a))onEditNote(a.id);}}>Edit annotation text</button>}
      {onEditNote&&!readOnly&&!canEditNote(a)&&!(state.deletedAnnotations||[]).some(item=>item.id===a.id)&&<small>The text editor cannot show this working annotation while browsing elsewhere. Edit text inline, or Return to opened DNA first.</small>}
      {(hasEndpoints(a)||expanded?.hadEndpoints)&&<AnnotationIntervalFields key={'endpoints:'+JSON.stringify([userId,workspaceId,a.id])} registerDraftGuard={registerGuards.interval} workspaceId={workspaceId} userId={userId} isLive={isLive} annotation={a} state={a.anchor?.domain==='reference'?referenceState:state} chromosomes={a.anchor?.domain==='reference'?referenceChromosomes:chromosomes} readOnly={readOnly||a.id===unavailableId||(state.deletedAnnotations||[]).some(item=>item.id===a.id)} onSave={payload=>saveChild(a.id,payload)} onError={reportError}/>}
      <fieldset disabled={a.id===unavailableId} style={{border:0,padding:0,margin:0}}>{(state.deletedAnnotations || []).some(item => item.id === a.id) ? <>
        {restoration.get(a.id)?.reason&&<p role="status">{restoration.get(a.id).reason}{needsRestoreSelection(a)&&!canReanchor?' Return to opened DNA and choose a single current working target before restoring.':''}</p>}
        <button disabled={readOnly||!isLive||restoration.get(a.id)?.mode==='unavailable'||needsRestoreSelection(a)&&!canReanchor} onClick={() => {if(restoration.get(a.id)?.mode==='unavailable'||needsRestoreSelection(a)&&!canReanchor)return;return call("restoreAnnotation", { id: a.id, ...(needsRestoreSelection(a) ? { anchor: { kind: range.start === range.end ? "boundary" : "interval", start: range.start, end: range.end, boundary: range.start, strand: state.view.strand || "+" } } : {}) },needsRestoreSelection(a));}}>{needsRestoreSelection(a) ? "Restore at current selection" : "Restore"}</button>
      </> : <>
        <button disabled={readOnly} onClick={() => call("updateAnnotation", { id: a.id, status: a.status === "resolved" ? "open" : "resolved" })}>{a.status === "resolved" ? "Reopen" : "Resolve"}</button>
        <button disabled={readOnly} onClick={() => call("updateAnnotation", { id: a.id, hidden: !a.hidden })}>{a.hidden ? "Show" : "Hide"}</button>
        <button disabled={readOnly} onClick={() => call("removeAnnotation", { id: a.id })}>Delete</button>
        {a.anchor?.domain !== 'reference' && <button disabled={readOnly||!canReanchor} onClick={() => {if(!canReanchor)return;return call("updateAnnotation", { id: a.id, anchor: { kind: range.start === range.end ? "boundary" : "interval", start: range.start, end: range.end, boundary: range.start, strand: state.view.strand || "+" } },true);}}>Reanchor to current selection</button>}
        <input aria-label={`Color annotation ${a.id}`} disabled={readOnly} type="color" value={a.color || "#66dfb1"} onChange={e => call("updateAnnotation", { id: a.id, color: e.target.value })}/>
      </>}</fieldset>
      </div>}
    </article>)}
  </section>;
}
