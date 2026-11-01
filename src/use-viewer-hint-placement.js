import {useRef,useLayoutEffect,useEffect} from 'react';

/** Geometry-only help placement. No source, camera, focus or visibility changes. */
export function useViewerHintPlacement(sceneElement){
 const owned=useRef(null);
 const detach=()=>{const record=owned.current;owned.current=null;record?.dispose();};
 const reconcile=(refreshExisting=true)=>{
  let scene=sceneElement?.current,node=scene?.querySelector?.(':scope > #viewer-keyboard-hint'),root=scene?.closest?.('.app'),drawer=root?.querySelector?.('.tool-drawer'),dock=root?.querySelector?.('.studio-bottom-dock'),rail=root?.querySelector?.('.studio-toolrail');
  if(owned.current?.scene===scene&&owned.current?.node===node&&owned.current?.drawer===drawer&&owned.current?.dock===dock&&owned.current?.rail===rail){if(refreshExisting)owned.current?.schedule();return;}
  detach();if(!scene||!node)return;
  let retired=false,frame=null;const original=node.style.getPropertyValue('max-width'),priority=node.style.getPropertyPriority('max-width'),originalLeft=node.style.getPropertyValue('left'),leftPriority=node.style.getPropertyPriority('left'),originalBottom=node.style.getPropertyValue('bottom'),bottomPriority=node.style.getPropertyPriority('bottom');
  const current=()=>!retired&&owned.current?.scene===scene&&sceneElement.current===scene&&node.parentElement===scene&&scene.isConnected!==false;
  const restore=()=>{if(original)node.style.setProperty('max-width',original,priority);else node.style.removeProperty('max-width');if(originalLeft)node.style.setProperty('left',originalLeft,leftPriority);else node.style.removeProperty('left');if(originalBottom)node.style.setProperty('bottom',originalBottom,bottomPriority);else node.style.removeProperty('bottom');};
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
   const obstacles=[...(scene.querySelectorAll?.('.scene-record-card,.scene-view-information')??[]),...(dock?[dock]:[]),...(rail?[rail]:[])].filter(element=>element.getClientRects().length).map(element=>element.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
   // Moving only rightward terminates in at most one step per actual obstacle.
   // Preserve the previous drawer repair when no readable free slot remains.
   for(let attempt=0;attempt<=obstacles.length;attempt++){
    const currentRect=node.getBoundingClientRect(),collisions=obstacles.filter(r=>currentRect.left<r.right&&currentRect.right>r.left&&currentRect.top<r.bottom&&currentRect.bottom>r.top);
    if(!collisions.length)break;
    const nextLeft=Math.max(...collisions.map(r=>r.right))+12,width=Math.floor(right-nextLeft);
    if(nextLeft<=currentRect.left||width<240)break;
    node.style.setProperty('left',(node.offsetLeft+nextLeft-currentRect.left)+'px');node.style.setProperty('max-width',width+'px');
   }
   const colliding=rect=>obstacles.filter(r=>rect.left<r.right&&rect.right>r.left&&rect.top<r.bottom&&rect.bottom>r.top);
   if(!colliding(node.getBoundingClientRect()).length)return;
   const saved=['left','max-width','bottom'].map(property=>({property,value:node.style.getPropertyValue(property),priority:node.style.getPropertyPriority(property)}));
   restore();const baseBottom=parseFloat(globalThis.getComputedStyle?.(node).bottom);let best=null;
   // Finite left-side candidates preserve240px readability. Lift only as far
   // as actual intersecting chrome requires, with measured height/top bounds.
   const railRect=rail?.getClientRects().length?rail.getBoundingClientRect():null;
   const leftSlots=new Set([h.left,...(railRect?.width&&railRect.height?[railRect.right+12]:[])].filter(left=>left>=h.left&&right-left>=240));
   if(Number.isFinite(baseBottom))for(const left of leftSlots)for(const width of new Set([right,...obstacles.map(r=>r.left-12)].map(edge=>Math.floor(edge-left)).filter(width=>width>=240&&width<=right-left))){
    restore();node.style.setProperty('left',(node.offsetLeft+left-h.left)+'px');node.style.setProperty('max-width',width+'px');let valid=false,offset=baseBottom;
    for(let attempt=0;attempt<=obstacles.length;attempt++){
     const measured=node.getBoundingClientRect(),blocked=colliding(measured);
     if(!blocked.length){valid=true;break;}
     const bottom=Math.min(...blocked.map(r=>r.top))-12;
     if(bottom>=measured.bottom||bottom-measured.height<a.top+12)break;
     offset=baseBottom+h.bottom-bottom;node.style.setProperty('bottom',offset+'px');
    }
    const measured=node.getBoundingClientRect();
    if(valid&&measured.top>=a.top+12&&(!best||measured.bottom>best.bottom||measured.bottom===best.bottom&&width>best.width))best={left,width,offset,bottom:measured.bottom};
   }
   restore();if(best){if(best.left!==h.left)node.style.setProperty('left',(node.offsetLeft+best.left-h.left)+'px');node.style.setProperty('max-width',best.width+'px');node.style.setProperty('bottom',best.offset+'px');}
   else for(const entry of saved){if(entry.value)node.style.setProperty(entry.property,entry.value,entry.priority);else node.style.removeProperty(entry.property);}
  };
  const schedule=()=>{if(current()&&frame===null)frame=requestAnimationFrame(place);};
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;
  const changes=typeof MutationObserver==='function'?new MutationObserver(records=>{if(!current())return;if(records.some(entry=>entry.type==='childList'||entry.target===dock||entry.target===rail||entry.target?.matches?.('.scene-record-card,.scene-view-information')))schedule();}):null;
  const focus=()=>schedule();
  const record={scene,node,drawer,dock,rail,schedule,dispose(){retired=true;if(frame!==null)cancelAnimationFrame(frame);frame=null;observer?.disconnect();changes?.disconnect();scene.removeEventListener('focusin',focus);scene.removeEventListener('focusout',focus);globalThis.window?.removeEventListener('resize',schedule);restore();record.scene=null;record.node=null;record.drawer=null;record.dock=null;record.rail=null;scene=null;node=null;drawer=null;dock=null;rail=null;root=null;}};
  owned.current=record;changes?.observe(scene,{subtree:true,childList:true,attributes:true,attributeFilter:['style','open','hidden']});if(dock)changes?.observe(dock,{attributes:true,attributeFilter:['style','hidden','class']});if(rail)changes?.observe(rail,{attributes:true,attributeFilter:['style','hidden','class']});for(const target of [scene,node,drawer,dock,rail].filter(Boolean))observer?.observe(target);scene.addEventListener('focusin',focus);scene.addEventListener('focusout',focus);globalThis.window?.addEventListener('resize',schedule);place();
 };
 // Reconcile every actual commit: a stable ref object can acquire a new scene
 // after early loading/auth branches, or change on workspace replacement.
 useLayoutEffect(()=>{reconcile();});
 // Passive reconciliation can acquire late DOM, but layout already owns the
 // stable-owner placement for this commit (including ancestor-only movement).
 useEffect(()=>{reconcile(false);});
 useLayoutEffect(()=>()=>detach(),[sceneElement]);
}
