import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useInsertionEffect } from 'react';
import { initialLayoutPreferences, layoutNames, splitPresentation, releaseLayoutPointer,mergeArrangement,mayRestoreLayoutFocus } from '../shared/layout-preferences.js';
import {workspaceLayoutKey,workspaceLayoutRecord,readWorkspaceLayout} from '../shared/workspace-layout-preferences.js';

export function assertLocalPresentationIdle({pointerCount=0,composing=false,pendingLayout=false}={}) {
  if(pointerCount||composing||pendingLayout)throw new Error('Finish the active gesture or text composition, then apply setup again. Your setup choices are retained.');
}

// The same scene and editors stay mounted; only their containing CSS changes.
export function useLayoutPreferences(user, legacyView, workspaceId, isCurrent=()=>true) {
  const [value, setValue] = useState(() => initialLayoutPreferences(null));
  const [loadedKey,setLoadedKey]=useState(null),[legacyMigration,setLegacyMigration]=useState({available:false});
  const actorId=user?.id,key=workspaceLayoutKey(actorId,workspaceId),scope=useMemo(()=>({key,actorId,workspaceId}),[key,actorId,workspaceId]),committedScope=useRef(null),externalCurrent=useRef(isCurrent),plan=useRef(null);
  useInsertionEffect(()=>{committedScope.current=scope;externalCurrent.current=isCurrent;return()=>{if(committedScope.current===scope)committedScope.current=null;};},[scope,isCurrent]);
  const owns=useCallback(()=>{try{return !!key&&committedScope.current===scope&&identity.current===key&&externalCurrent.current()===true;}catch{return false;}},[scope,key]);
  const [pending, setPending] = useState(null), [storageError, setStorageError] = useState('');
  const storageStatus=useRef('');
  const reportStorage=useCallback(message=>{if(storageStatus.current===message)return;storageStatus.current=message;setStorageError(message);},[]);
  const identity = useRef(null), pointers = useRef(new Set()), composing = useRef(false), requested = useRef(null);
  const resetLifetime=useMemo(()=>({}),[scope]),resetOwner=useRef(null);
  useLayoutEffect(()=>{resetOwner.current=resetLifetime;return()=>{if(resetOwner.current===resetLifetime)resetOwner.current=null;};},[resetLifetime]);
  const pointerButtons=useRef(new Map());
  const focusGeneration=useRef(0),focusRequest=useRef(null);
  // Includes persisted focus metadata, which does not itself change visible UI.
  // Every writer updates this ref; a later render must not overwrite it with an
  // older presentation snapshot after a metadata-only focus change.
  const latest = useRef(value);
  useLayoutEffect(() => {
    requested.current=null;setPending(null);focusRequest.current=null;focusGeneration.current++;identity.current=null;plan.current=null;
    let admitted=false;try{admitted=committedScope.current===scope&&externalCurrent.current()===true;}catch{}
    if(!key||!admitted){setLoadedKey(null);setLegacyMigration({available:false});return;}
    let loaded;try{loaded=readWorkspaceLayout({actorId,workspaceId,legacyView,newSession:user?.newSession});}catch{loaded={key,blocked:true,legacy:null,legacyChoice:'pending',preferences:initialLayoutPreferences(null,!user?.newSession)};}
    try{if(committedScope.current!==scope||externalCurrent.current()!==true)return;}catch{return;}
    identity.current=key;plan.current=loaded;latest.current=loaded.preferences;setValue(loaded.preferences);setLoadedKey(key);
    setLegacyMigration({available:!!loaded.legacy&&loaded.legacyChoice==='pending',copied:loaded.legacyChoice==='copied',workspaceId,blocked:loaded.blocked});
    focusRequest.current={layout:loaded.preferences.layout,generation:focusGeneration.current};
    if(loaded.blocked)reportStorage('Saved local arrangement identity is unavailable. Original storage is retained; current changes stay in memory.');
    else try{localStorage.setItem(key,JSON.stringify(workspaceLayoutRecord(actorId,workspaceId,loaded.preferences,loaded.legacyChoice)));reportStorage('');}catch{reportStorage('Layout preferences cannot be saved on this device.');}
  }, [scope]);
  const save = useCallback((next,render=true) => {
    if(!owns())return false;latest.current = next; if(render)setValue(next);
    if(plan.current?.blocked)return true;
    try { localStorage.setItem(key, JSON.stringify(workspaceLayoutRecord(actorId,workspaceId,next,plan.current?.legacyChoice))); reportStorage(''); }
    catch { reportStorage('Layout preferences cannot be saved on this device.'); }
  },[reportStorage,owns,scope]);
  const finish = () => {
    if(!requested.current)return;
    if(requested.current.owner!==scope||!owns()){requested.current=null;setPending(null);return;}
    if (pointers.current.size || composing.current) return;
    const {layout} = requested.current; requested.current = null; setPending(null);
    save({ ...latest.current, layout });
  };
  const finishRef = useRef(finish); finishRef.current = finish;
  useEffect(() => {
    // Native event dispatch can run microtasks between capture and target
    // listeners. Wait until a frame so the scene/editor release commits before
    // changing layout (whose effect deliberately cancels an active gesture).
    let finishFrame=null;
    const deferFinish=()=>{if(finishFrame!==null)return;finishFrame=requestAnimationFrame(()=>{finishFrame=null;finishRef.current();});};
    const down = e => {pointers.current.add(e.pointerId);pointerButtons.current.set(e.pointerId,e.buttons);};
    const move = e => {if(pointers.current.has(e.pointerId)){pointerButtons.current.set(e.pointerId,e.buttons);if(releaseLayoutPointer(pointers.current,e,e.buttons)){pointerButtons.current.delete(e.pointerId);deferFinish();}}};
    const up = e => { if(releaseLayoutPointer(pointers.current,e,pointerButtons.current.get(e.pointerId))){pointerButtons.current.delete(e.pointerId);deferFinish();} };
    const start = () => { composing.current = true; };
    const end = () => { composing.current = false; deferFinish(); };
    const cancel = event => { if(event.type==='blur'&&event.target!==window)return; pointers.current.clear();pointerButtons.current.clear(); composing.current = false; deferFinish(); };
    const listeners = [['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up],['lostpointercapture',up],['compositionstart',start],['compositionend',end],['blur',cancel],['biolens-renderer-failed',cancel]];
    listeners.forEach(([name,fn]) => window.addEventListener(name,fn,true));
    return () => {if(finishFrame!==null)cancelAnimationFrame(finishFrame);listeners.forEach(([name,fn]) => window.removeEventListener(name,fn,true));};
  }, []);
  function requestLayout(layout) {
    if (!layoutNames.includes(layout)||!owns()) return;
    focusRequest.current={layout,generation:focusGeneration.current};
    requested.current = {layout,owner:scope}; setPending(layout); finishRef.current();
  }
  const setPresentationForLayout=useCallback((layout,patch) => {
    if(!layoutNames.includes(layout)||!owns())return;
    const current = latest.current, old = current.arrangements[layout];
    const functional=typeof patch==='function',result=functional?patch(old):patch;
    // An owned local action may lose admission inside its functional updater.
    // A nullish result explicitly aborts without rendering or storage writes.
    if(functional&&result==null)return;
    const requestedPatch=result??{};
    save({ ...current, arrangements: { ...current.arrangements, [layout]: mergeArrangement(old,requestedPatch) } });
  },[save,owns]);
  const setPresentation=useCallback(patch=>setPresentationForLayout(latest.current.layout,patch),[setPresentationForLayout]);
  const rememberFocus=descriptor=>{const current=latest.current;save({...current,arrangements:{...current.arrangements,[current.layout]:{...current.arrangements[current.layout],lastFocus:descriptor}}},false);};
  const focusPersistence=useRef(rememberFocus);focusPersistence.current=rememberFocus;
  useEffect(()=>{
    const focus=event=>{if(!committedScope.current?.key||identity.current!==committedScope.current.key)return;try{if(externalCurrent.current()!==true)return;}catch{return;}const node=event.target;if(!node?.getAttribute||node.closest('[aria-label="Workspace layout"]'))return;
      // Every newer focus intent wins, including controls without a persisted
      // descriptor. Do not let a deferred layout RAF steal an action button.
      focusGeneration.current++;
      const label=node.getAttribute('aria-label'),descriptor=node.id?{kind:'id',value:node.id}:label?{kind:'label',value:label}:null;if(!descriptor||descriptor.value.length>200)return;const old=latest.current.arrangements[latest.current.layout].lastFocus;if(JSON.stringify(old)!==JSON.stringify(descriptor))focusPersistence.current(descriptor);};
    window.addEventListener('focusin',focus);return()=>window.removeEventListener('focusin',focus);
  },[]);
  const priorLayout=useRef(value.layout),priorScope=useRef(null);
  useEffect(()=>{if(!owns()||priorLayout.current===value.layout&&priorScope.current===scope)return;priorLayout.current=value.layout;priorScope.current=scope;
    const request=focusRequest.current;if(!latest.current.arrangements[value.layout]?.lastFocus)return;
    const frame=requestAnimationFrame(()=>{if(!owns()||!request||request!==focusRequest.current||request.layout!==value.layout||request.generation!==focusGeneration.current)return;const descriptor=latest.current.arrangements[value.layout].lastFocus;if(!descriptor)return;const node=descriptor.kind==='id'?document.getElementById(descriptor.value):[...document.querySelectorAll('[aria-label]')].find(node=>node.getAttribute('aria-label')===descriptor.value&&node.getClientRects().length);const active=document.activeElement;
      if(node&&mayRestoreLayoutFocus({composing:composing.current,activeTag:active?.tagName,contentEditable:active?.isContentEditable,targetVisible:!!node.getClientRects().length&&!node.closest('[hidden],[inert]')&&!node.disabled}))node.focus({preventScroll:true});
    });return()=>cancelAnimationFrame(frame);
  },[value.layout,scope,owns]);
  const runLocalPresentation=useCallback(callback=>{
    if(!owns())return false;assertLocalPresentationIdle({pointerCount:pointers.current.size,composing:composing.current,pendingLayout:!!requested.current});
    return callback();
  },[owns]);
  const resetArrangement=useCallback(layout=>{
    const admitted=()=>owns()&&resetOwner.current===resetLifetime;
    if(!layoutNames.includes(layout)||!admitted())return false;
    return runLocalPresentation(()=>{
      if(!admitted())return false;
      const current=latest.current,defaults=initialLayoutPreferences(null).arrangements[layout];
      focusRequest.current=null;focusGeneration.current++;
      save({...current,arrangements:{...current.arrangements,[layout]:defaults}});
      return true;
    });
  },[owns,resetLifetime,runLocalPresentation,save]);
  const readLocalPresentationIdentity=useCallback(()=>({actorKey:committedScope.current?.actorId?`biolens:layout:${committedScope.current.actorId}`:null,workspaceId:committedScope.current?.workspaceId??null,storageKey:identity.current,layout:latest.current.layout,pending:!!requested.current}),[]);
  const importLegacyArrangement=useCallback(()=>runLocalPresentation(()=>{const loaded=plan.current;if(!owns()||!loaded?.legacy||loaded.blocked||loaded.legacyChoice!=='pending')return false;try{if(localStorage.getItem('biolens:layout:'+actorId)!==loaded.legacyRaw){const fresh=readWorkspaceLayout({actorId,workspaceId,legacyView,newSession:user?.newSession});if(!owns())return false;loaded.legacyRaw=fresh.legacyRaw;loaded.legacy=fresh.legacy;setLegacyMigration({available:!!fresh.legacy,workspaceId,notice:'The previous arrangement changed. Review it before choosing Copy again.'});return false;}}catch{return false;}if(!owns())return false;loaded.legacyChoice='copied';const next=initialLayoutPreferences(loaded.legacy,!user?.newSession,legacyView,{hasSavedPreferences:true});focusRequest.current=null;focusGeneration.current++;save(next);setLegacyMigration({available:false,copied:true,workspaceId});return true;}),[scope,owns,runLocalPresentation,save]);
  const keepWorkspaceArrangement=useCallback(()=>runLocalPresentation(()=>{if(!owns()||!plan.current||plan.current.blocked)return false;plan.current.legacyChoice='kept';save(latest.current);setLegacyMigration({available:false});return true;}),[scope,owns,runLocalPresentation,save]);
  const shown=loadedKey===key?value:initialLayoutPreferences(null,!user?.newSession);
  return { layout: shown.layout, presentation: shown.arrangements[shown.layout],legacyMigration:loadedKey===key?legacyMigration:{available:false},importLegacyArrangement,keepWorkspaceArrangement, requestLayout, setPresentation, setPresentationForLayout, runLocalPresentation, resetArrangement, readLocalPresentationIdentity, pending, storageError };
}
