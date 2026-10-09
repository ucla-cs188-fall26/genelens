import { useEffect, useRef, useState } from 'react';
import { initialLayoutPreferences, layoutNames, readLocal, splitPresentation, releaseLayoutPointer } from '../shared/layout-preferences.js';

// The same scene and editors stay mounted; only their containing CSS changes.
export function useLayoutPreferences(user, legacyView) {
  const [value, setValue] = useState(() => initialLayoutPreferences(null));
  const [pending, setPending] = useState(null), [storageError, setStorageError] = useState('');
  const identity = useRef(null), pointers = useRef(new Set()), composing = useRef(false), requested = useRef(null);
  const pointerButtons=useRef(new Map());
  const latest = useRef(value); latest.current = value;
  useEffect(() => {
    if (!user?.id || !legacyView || identity.current === `biolens:layout:${user.id}`) return;
    identity.current = `biolens:layout:${user.id}`;
    const saved = readLocal(identity.current);
    const next = initialLayoutPreferences(saved, !user.newSession);
    if (!saved) Object.assign(next.arrangements.studio, splitPresentation(legacyView)[0]);
    latest.current = next; setValue(next);
    try { localStorage.setItem(identity.current,JSON.stringify(next)); }
    catch { setStorageError('Layout preferences cannot be saved on this device.'); }
  }, [user?.id, legacyView]);
  const save = next => {
    latest.current = next; setValue(next);
    try { if(identity.current)localStorage.setItem(identity.current, JSON.stringify(next)); setStorageError(''); }
    catch { setStorageError('Layout preferences cannot be saved on this device.'); }
  };
  const finish = () => {
    if (!requested.current || pointers.current.size || composing.current) return;
    const layout = requested.current; requested.current = null; setPending(null);
    save({ ...latest.current, layout });
  };
  const finishRef = useRef(finish); finishRef.current = finish;
  useEffect(() => {
    const down = e => {pointers.current.add(e.pointerId);pointerButtons.current.set(e.pointerId,e.buttons);};
    const move = e => {if(pointers.current.has(e.pointerId))pointerButtons.current.set(e.pointerId,e.buttons);};
    const up = e => { if(releaseLayoutPointer(pointers.current,e,pointerButtons.current.get(e.pointerId))){pointerButtons.current.delete(e.pointerId);queueMicrotask(() => finishRef.current());} };
    const start = () => { composing.current = true; };
    const end = () => { composing.current = false; queueMicrotask(() => finishRef.current()); };
    const cancel = event => { if(event.type==='blur'&&event.target!==window)return; pointers.current.clear();pointerButtons.current.clear(); composing.current = false; queueMicrotask(() => finishRef.current()); };
    const listeners = [['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up],['lostpointercapture',up],['compositionstart',start],['compositionend',end],['blur',cancel],['biolens-renderer-failed',cancel]];
    listeners.forEach(([name,fn]) => window.addEventListener(name,fn,true));
    return () => listeners.forEach(([name,fn]) => window.removeEventListener(name,fn,true));
  }, []);
  function requestLayout(layout) {
    if (!layoutNames.includes(layout)) return;
    requested.current = layout; setPending(layout); finishRef.current();
  }
  function setPresentation(patch) {
    const current = latest.current, old = current.arrangements[current.layout];
    save({ ...current, arrangements: { ...current.arrangements, [current.layout]: { ...old, ...(typeof patch === 'function' ? patch(old) : patch) } } });
  }
  return { layout: value.layout, presentation: value.arrangements[value.layout], requestLayout, setPresentation, pending, storageError };
}
