import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { initialLayoutPreferences, layoutNames, readLocal, splitPresentation, releaseLayoutPointer,mergeArrangement,mayRestoreLayoutFocus } from '../shared/layout-preferences.js';

export function assertLocalPresentationIdle({pointerCount=0,composing=false,pendingLayout=false}={}) {
  if(pointerCount||composing||pendingLayout)throw new Error('Finish the active gesture or text composition, then apply setup again. Your setup choices are retained.');
}

// The same scene and editors stay mounted; only their containing CSS changes.
export function useLayoutPreferences(user, legacyView) {
  const [value, setValue] = useState(() => initialLayoutPreferences(null));
  const [pending, setPending] = useState(null), [storageError, setStorageError] = useState('');
  const storageStatus=useRef('');
  const reportStorage=useCallback(message=>{if(storageStatus.current===message)return;storageStatus.current=message;setStorageError(message);},[]);
  const identity = useRef(null), pointers = useRef(new Set()), composing = useRef(false), requested = useRef(null);
  const resetLifetime=useMemo(()=>({}),[user?.id]),resetOwner=useRef(null);
  useLayoutEffect(()=>{resetOwner.current=resetLifetime;return()=>{if(resetOwner.current===resetLifetime)resetOwner.current=null;};},[resetLifetime]);
  const pointerButtons=useRef(new Map());
  const focusGeneration=useRef(0),focusRequest=useRef(null);
  // Includes persisted focus metadata, which does not itself change visible UI.
  // Every writer updates this ref; a later render must not overwrite it with an
  // older presentation snapshot after a metadata-only focus change.
  const latest = useRef(value);
  useEffect(() => {
    const nextIdentity=user?.id?`biolens:layout:${user.id}`:null;
    if(identity.current===nextIdentity)return;
    // Pending presentation intent and delayed focus belong to the actor that
    // requested them. Keep physical gesture barriers until their real release.
    requested.current=null;setPending(null);focusRequest.current=null;
    focusGeneration.current++;
    identity.current=null;
    if(!user?.id||!legacyView)return;
    identity.current = nextIdentity;
    const saved = readLocal(identity.current);
    const migratedSaved=saved??{arrangements:{studio:splitPresentation(legacyView)[0]}};
    const next = initialLayoutPreferences(migratedSaved, !user.newSession, legacyView,{hasSavedPreferences:saved!==null});
    focusRequest.current={layout:next.layout,generation:focusGeneration.current};
    latest.current = next; setValue(next);
    try { localStorage.setItem(identity.current,JSON.stringify(next)); }
    catch { reportStorage('Layout preferences cannot be saved on this device.'); }
  }, [user?.id, legacyView]);
  const save = useCallback((next,render=true) => {
    latest.current = next; if(render)setValue(next);
    try { if(identity.current)localStorage.setItem(identity.current, JSON.stringify(next)); reportStorage(''); }
    catch { reportStorage('Layout preferences cannot be saved on this device.'); }
  },[reportStorage]);
  const finish = () => {
    if(!requested.current)return;
    if(requested.current.owner!==identity.current||requested.current.owner!==`biolens:layout:${user?.id}`){requested.current=null;setPending(null);return;}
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
    if (!layoutNames.includes(layout)||!user?.id||identity.current!==`biolens:layout:${user.id}`) return;
    focusRequest.current={layout,generation:focusGeneration.current};
    requested.current = {layout,owner:identity.current}; setPending(layout); finishRef.current();
  }
  const setPresentationForLayout=useCallback((layout,patch) => {
    if(!layoutNames.includes(layout))return;
    const current = latest.current, old = current.arrangements[layout];
    const functional=typeof patch==='function',result=functional?patch(old):patch;
    // An owned local action may lose admission inside its functional updater.
    // A nullish result explicitly aborts without rendering or storage writes.
    if(functional&&result==null)return;
    const requestedPatch=result??{};
    save({ ...current, arrangements: { ...current.arrangements, [layout]: mergeArrangement(old,requestedPatch) } });
  },[save]);
  const setPresentation=useCallback(patch=>setPresentationForLayout(latest.current.layout,patch),[setPresentationForLayout]);
  const rememberFocus=descriptor=>{const current=latest.current;save({...current,arrangements:{...current.arrangements,[current.layout]:{...current.arrangements[current.layout],lastFocus:descriptor}}},false);};
  const focusPersistence=useRef(rememberFocus);focusPersistence.current=rememberFocus;
  useEffect(()=>{
    const focus=event=>{const node=event.target;if(!node?.getAttribute||node.closest('[aria-label="Workspace layout"]'))return;
      // Every newer focus intent wins, including controls without a persisted
      // descriptor. Do not let a deferred layout RAF steal an action button.
      focusGeneration.current++;
      const label=node.getAttribute('aria-label'),descriptor=node.id?{kind:'id',value:node.id}:label?{kind:'label',value:label}:null;if(!descriptor||descriptor.value.length>200)return;const old=latest.current.arrangements[latest.current.layout].lastFocus;if(JSON.stringify(old)!==JSON.stringify(descriptor))focusPersistence.current(descriptor);};
    window.addEventListener('focusin',focus);return()=>window.removeEventListener('focusin',focus);
  },[]);
  const priorLayout=useRef(value.layout);
  useEffect(()=>{if(priorLayout.current===value.layout)return;priorLayout.current=value.layout;
    const request=focusRequest.current;
    const frame=requestAnimationFrame(()=>{if(!request||request!==focusRequest.current||request.layout!==value.layout||request.generation!==focusGeneration.current)return;const descriptor=latest.current.arrangements[value.layout].lastFocus;if(!descriptor)return;const node=descriptor.kind==='id'?document.getElementById(descriptor.value):[...document.querySelectorAll('[aria-label]')].find(node=>node.getAttribute('aria-label')===descriptor.value&&node.getClientRects().length);const active=document.activeElement;
      if(node&&mayRestoreLayoutFocus({composing:composing.current,activeTag:active?.tagName,contentEditable:active?.isContentEditable,targetVisible:!!node.getClientRects().length&&!node.closest('[hidden],[inert]')&&!node.disabled}))node.focus({preventScroll:true});
    });return()=>cancelAnimationFrame(frame);
  },[value.layout]);
  const runLocalPresentation=useCallback(callback=>{
    assertLocalPresentationIdle({pointerCount:pointers.current.size,composing:composing.current,pendingLayout:!!requested.current});
    return callback();
  },[]);
  const resetArrangement=useCallback(layout=>{
    const owns=()=>!!user?.id&&resetOwner.current===resetLifetime&&identity.current===`biolens:layout:${user.id}`;
    if(!layoutNames.includes(layout)||!owns())return false;
    return runLocalPresentation(()=>{
      if(!owns())return false;
      const current=latest.current,defaults=initialLayoutPreferences(null).arrangements[layout];
      focusRequest.current=null;focusGeneration.current++;
      save({...current,arrangements:{...current.arrangements,[layout]:defaults}});
      return true;
    });
  },[user?.id,resetLifetime,runLocalPresentation,save]);
  const readLocalPresentationIdentity=useCallback(()=>({actorKey:identity.current,layout:latest.current.layout,pending:!!requested.current}),[]);
  return { layout: value.layout, presentation: value.arrangements[value.layout], requestLayout, setPresentation, setPresentationForLayout, runLocalPresentation, resetArrangement, readLocalPresentationIdentity, pending, storageError };
}
