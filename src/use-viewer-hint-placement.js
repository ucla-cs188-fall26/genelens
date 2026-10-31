import {useRef,useLayoutEffect,useEffect} from 'react';

/** Geometry-only help placement. No source, camera, focus or visibility changes. */
export function useViewerHintPlacement(sceneElement){
 const owned=useRef(null);
 const detach=()=>{const record=owned.current;owned.current=null;record?.dispose();};
 const reconcile=()=>{
  let scene=sceneElement?.current,node=scene?.querySelector?.(':scope > #viewer-keyboard-hint'),root=scene?.closest?.('.app'),drawer=root?.querySelector?.('.tool-drawer');
  if(owned.current?.scene===scene&&owned.current?.node===node&&owned.current?.drawer===drawer){owned.current?.schedule();return;}
  detach();if(!scene||!node)return;
  let retired=false,frame=null;const original=node.style.getPropertyValue('max-width'),priority=node.style.getPropertyPriority('max-width');
  const current=()=>!retired&&owned.current?.scene===scene&&sceneElement.current===scene&&node.parentElement===scene&&scene.isConnected!==false;
  const restore=()=>{if(original)node.style.setProperty('max-width',original,priority);else node.style.removeProperty('max-width');};
  const place=()=>{
   frame=null;if(!current())return;restore();
   const a=scene.getBoundingClientRect(),h=node.getBoundingClientRect(),d=drawer?.getBoundingClientRect();
   // Preserve the established small-screen composition; no side-slot claim is
   // made where an open drawer leaves insufficient readable horizontal space.
   if(a.width<761||!h.width||!h.height||!d?.width||!d.height||!drawer.getClientRects().length)return;
   if(!(h.left<d.right&&h.right>d.left&&h.top<d.bottom&&h.bottom>d.top))return;
   const available=Math.floor(d.left-h.left-12);
   if(Number.isFinite(available)&&available>=240&&available<h.width)node.style.setProperty('max-width',available+'px');
  };
  const schedule=()=>{if(current()&&frame===null)frame=requestAnimationFrame(place);};
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;
  const focus=()=>schedule();
  const record={scene,node,drawer,schedule,dispose(){retired=true;if(frame!==null)cancelAnimationFrame(frame);frame=null;observer?.disconnect();scene.removeEventListener('focusin',focus);scene.removeEventListener('focusout',focus);globalThis.window?.removeEventListener('resize',schedule);restore();record.scene=null;record.node=null;record.drawer=null;scene=null;node=null;drawer=null;root=null;}};
  owned.current=record;for(const target of [scene,node,drawer].filter(Boolean))observer?.observe(target);scene.addEventListener('focusin',focus);scene.addEventListener('focusout',focus);globalThis.window?.addEventListener('resize',schedule);place();
 };
 // Reconcile every actual commit: a stable ref object can acquire a new scene
 // after early loading/auth branches, or change on workspace replacement.
 useLayoutEffect(()=>{reconcile();});
 useEffect(()=>{reconcile();});
 useLayoutEffect(()=>()=>detach(),[sceneElement]);
}
