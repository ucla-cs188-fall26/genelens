import {useLayoutEffect} from 'react';

/** Demand-frame notification for the current scene's separate information box.
 * Geometry only; no scientific input, action or source authority is captured.
 */
export function useSceneCardOverlayLayout(canvas,invalidate,owner,cardIndex=0,cardRef){
 useLayoutEffect(()=>{
  let scene=canvas?.closest?.('.scene'),information=null,notify=invalidate,cards=new Map();
  if(!scene)return;
  let active=true;
  const request=()=>{if(active)notify?.();};
  const cardGeometry=node=>{const r=node.getBoundingClientRect();return (node===cardRef?.current?[r.width,r.height]:[r.left,r.top,r.width,r.height]).join(':');};
  const bindCards=()=>{
   const next=new Set([...(scene.querySelectorAll?.('.scene-record-card')??[])].filter(node=>node===cardRef?.current||Number(node.dataset.cardOrder)<cardIndex));
   for(const node of cards.keys())if(!next.has(node)){resize?.unobserve(node);cards.delete(node);}
   for(const node of next)if(!cards.has(node)){cards.set(node,cardGeometry(node));resize?.observe(node);}
  };
  const changedCards=()=>{let changed=false;for(const [node,before] of cards){const next=cardGeometry(node);if(next!==before){cards.set(node,next);changed=true;}}return changed;};
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{if(!active)return;if(entries.some(entry=>entry.target===information)||entries.some(entry=>cards.has(entry.target))&&changedCards())request();}):null;
  const bind=()=>{
   if(!active)return;
   const next=scene.querySelector?.('.scene-view-information')??null;
   if(next===information)return;
   if(information)resize?.unobserve(information);information=next;
   if(information)resize?.observe(information);
  };
  const mutation=typeof MutationObserver==='function'?new MutationObserver(records=>{
   if(!active)return;
   const structure=records.some(entry=>entry.type==='childList');
   if(structure){bind();bindCards();request();return;}
   if(records.some(entry=>entry.target===information)){bind();request();return;}
   if(records.some(entry=>cards.has(entry.target))&&changedCards())request();
  }):null;
  bind();bindCards();mutation?.observe(scene,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden','style']});
  return()=>{active=false;mutation?.disconnect();resize?.disconnect();notify=null;information=null;cards.clear();scene=null;};
 },[canvas,invalidate,owner,cardIndex]);
}
