import {useState,useLayoutEffect,useEffect,useRef,useMemo} from 'react';
const fields=['left','top','width','height'];
const same=(a,b)=>a===b||!!a&&!!b&&a.scene===b.scene&&a.host===b.host&&fields.every(key=>a[key]===b[key]);
/** UI placement only: exact scene parent, not a DOM query or source authority. */
export function useViewportFeedbackPlacement(sceneElement){
 const [placement,setPlacement]=useState(null),measureRef=useRef(null),serial=useRef(0);
 const measure=()=>{
  const scene=sceneElement?.current,host=scene?.parentElement;let next=null;
  if(scene&&host&&scene.isConnected!==false&&host.isConnected!==false&&host.contains(scene)){
   const a=scene.getBoundingClientRect(),b=host.getBoundingClientRect();
   const values={left:a.left-b.left-(host.clientLeft||0)+(host.scrollLeft||0),top:a.top-b.top-(host.clientTop||0)+(host.scrollTop||0),width:a.width,height:a.height};
   if(fields.every(key=>Number.isFinite(values[key]))&&values.width>0&&values.height>0)next={scene,host,...values};
  }
  if(!same(placement,next))setPlacement(next);
 };
 useLayoutEffect(()=>{measureRef.current=measure;measure();return()=>{measureRef.current=null;};});
 // Ref attachment may occur on a later sibling after the first layout effect.
 useEffect(()=>{measureRef.current?.();},[sceneElement]);
 useEffect(()=>{
  if(!placement)return;const update=()=>measureRef.current?.(),observer=typeof ResizeObserver==='function'?new ResizeObserver(update):null;
  observer?.observe(placement.scene);observer?.observe(placement.host);globalThis.window?.addEventListener?.('resize',update);
  return()=>{observer?.disconnect();globalThis.window?.removeEventListener?.('resize',update);};
 },[placement?.scene,placement?.host]);
 const key=useMemo(()=>String(++serial.current),[placement?.scene,placement?.host]);
 const isCurrent=()=>!!placement&&sceneElement?.current===placement.scene&&placement.scene.parentElement===placement.host&&placement.host.contains(placement.scene)&&placement.scene.isConnected!==false&&placement.host.isConnected!==false;
 return {placement,key,isCurrent,style:placement?{position:'absolute',left:placement.left,top:placement.top,width:placement.width,height:placement.height,pointerEvents:'none'}:undefined};
}
