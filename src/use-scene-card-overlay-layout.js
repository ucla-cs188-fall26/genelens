import {useLayoutEffect} from 'react';

/** Demand-frame notification for the current scene's separate information box.
 * Geometry only; no scientific input, action or source authority is captured.
 */
export function useSceneCardOverlayLayout(canvas,invalidate,owner){
 useLayoutEffect(()=>{
  let scene=canvas?.closest?.('.scene'),information=null,notify=invalidate;
  if(!scene)return;
  let active=true;
  const request=()=>{if(active)notify?.();};
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{if(active&&information&&entries.some(entry=>entry.target===information))request();}):null;
  const bind=()=>{
   if(!active)return;
   const next=scene.querySelector?.('.scene-view-information')??null;
   if(next===information)return;
   if(information)resize?.unobserve(information);information=next;
   if(information)resize?.observe(information);
  };
  const mutation=typeof MutationObserver==='function'?new MutationObserver(records=>{
   if(!active)return;
   if(!records.some(entry=>entry.type==='childList'||entry.target===information))return;
   bind();request();
  }):null;
  bind();mutation?.observe(scene,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden']});
  return()=>{active=false;mutation?.disconnect();resize?.disconnect();notify=null;information=null;scene=null;};
 },[canvas,invalidate,owner]);
}
