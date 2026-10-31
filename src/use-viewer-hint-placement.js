import {useRef,useLayoutEffect,useEffect} from 'react';

/** Geometry-only help placement. No source, camera, focus or visibility changes. */
export function useViewerHintPlacement(sceneElement){
 const owned=useRef(null);
 const detach=()=>{const record=owned.current;owned.current=null;record?.dispose();};
 const reconcile=()=>{
  let scene=sceneElement?.current,node=scene?.querySelector?.(':scope > #viewer-keyboard-hint'),root=scene?.closest?.('.app'),drawer=root?.querySelector?.('.tool-drawer');
  if(owned.current?.scene===scene&&owned.current?.node===node&&owned.current?.drawer===drawer){owned.current?.schedule();return;}
  detach();if(!scene||!node)return;
  let retired=false,frame=null;const original=node.style.getPropertyValue('max-width'),priority=node.style.getPropertyPriority('max-width'),originalLeft=node.style.getPropertyValue('left'),leftPriority=node.style.getPropertyPriority('left');
  const current=()=>!retired&&owned.current?.scene===scene&&sceneElement.current===scene&&node.parentElement===scene&&scene.isConnected!==false;
  const restore=()=>{if(original)node.style.setProperty('max-width',original,priority);else node.style.removeProperty('max-width');if(originalLeft)node.style.setProperty('left',originalLeft,leftPriority);else node.style.removeProperty('left');};
  const place=()=>{
   frame=null;if(!current())return;restore();
   const a=scene.getBoundingClientRect(),h=node.getBoundingClientRect(),d=drawer?.getBoundingClientRect();
   // Preserve the established small-screen composition; no side-slot claim is
   // made where an open drawer leaves insufficient readable horizontal space.
   if(a.width<761||!h.width||!h.height)return;
   const drawerOverlaps=!!d?.width&&!!d.height&&!!drawer.getClientRects().length&&h.left<d.right&&h.right>d.left&&h.top<d.bottom&&h.bottom>d.top;
   const right=drawerOverlaps?Math.min(d.left-12,a.right-12):a.right-12,available=Math.floor(right-h.left);
   if(!(Number.isFinite(available)&&available>=240))return;
   if(available<h.width)node.style.setProperty('max-width',available+'px');
   const obstacles=[...(scene.querySelectorAll?.('.scene-record-card,.scene-view-information')??[])].filter(element=>element.getClientRects().length).map(element=>element.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
   // Moving only rightward terminates in at most one step per actual obstacle.
   // Preserve the previous drawer repair when no readable free slot remains.
   for(let attempt=0;attempt<=obstacles.length;attempt++){
    const currentRect=node.getBoundingClientRect(),collisions=obstacles.filter(r=>currentRect.left<r.right&&currentRect.right>r.left&&currentRect.top<r.bottom&&currentRect.bottom>r.top);
    if(!collisions.length)break;
    const nextLeft=Math.max(...collisions.map(r=>r.right))+12,width=Math.floor(right-nextLeft);
    if(nextLeft<=currentRect.left||width<240)break;
    node.style.setProperty('left',(node.offsetLeft+nextLeft-currentRect.left)+'px');node.style.setProperty('max-width',width+'px');
   }
  };
  const schedule=()=>{if(current()&&frame===null)frame=requestAnimationFrame(place);};
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;
  const changes=typeof MutationObserver==='function'?new MutationObserver(records=>{if(!current())return;if(records.some(entry=>entry.type==='childList'||entry.target?.matches?.('.scene-record-card,.scene-view-information')))schedule();}):null;
  const focus=()=>schedule();
  const record={scene,node,drawer,schedule,dispose(){retired=true;if(frame!==null)cancelAnimationFrame(frame);frame=null;observer?.disconnect();changes?.disconnect();scene.removeEventListener('focusin',focus);scene.removeEventListener('focusout',focus);globalThis.window?.removeEventListener('resize',schedule);restore();record.scene=null;record.node=null;record.drawer=null;scene=null;node=null;drawer=null;root=null;}};
  owned.current=record;changes?.observe(scene,{subtree:true,childList:true,attributes:true,attributeFilter:['style','open','hidden']});for(const target of [scene,node,drawer].filter(Boolean))observer?.observe(target);scene.addEventListener('focusin',focus);scene.addEventListener('focusout',focus);globalThis.window?.addEventListener('resize',schedule);place();
 };
 // Reconcile every actual commit: a stable ref object can acquire a new scene
 // after early loading/auth branches, or change on workspace replacement.
 useLayoutEffect(()=>{reconcile();});
 useEffect(()=>{reconcile();});
 useLayoutEffect(()=>()=>detach(),[sceneElement]);
}
