import {useLayoutEffect,useState} from 'react';

export function genomeSearchPopupPlacement(anchor,viewport,naturalHeight,{margin=8,gap=4,maxHeight=440}={}){
 if(!anchor||!viewport||![anchor.left,anchor.top,anchor.right,anchor.bottom,viewport.left,viewport.top,viewport.width,viewport.height,naturalHeight].every(Number.isFinite)||viewport.width<=0||viewport.height<=0||naturalHeight<=0)return null;
 const width=Math.min(Math.max(0,anchor.right-anchor.left),Math.max(0,viewport.width-2*margin)),left=Math.max(viewport.left+margin,Math.min(anchor.left,viewport.left+viewport.width-margin-width));
 const first=viewport.top+margin,last=Math.max(first,viewport.top+viewport.height-margin),belowTop=Math.max(first,Math.min(last,anchor.bottom+gap)),aboveBottom=Math.max(first,Math.min(last,anchor.top-gap));
 const below=last-belowTop,above=aboveBottom-first,up=above>below,height=Math.min(maxHeight,naturalHeight,up?above:below);
 return {left,top:up?aboveBottom-height:belowTop,width,maxHeight:height};
}
function observedViewport(view){
 const viewport=view.visualViewport;
 return viewport&&[viewport.width,viewport.height,viewport.offsetLeft,viewport.offsetTop].every(Number.isFinite)&&viewport.width>0&&viewport.height>0?{left:viewport.offsetLeft,top:viewport.offsetTop,width:viewport.width,height:viewport.height}:{left:0,top:0,width:view.innerWidth,height:view.innerHeight};
}
// Measure the actual anchor and visible viewport. This is local presentation;
// neither opening/reflow nor list scrolling navigates or changes scientific data.
export function useGenomeSearchPopup(anchorRef,listRef,matches){
 const [placement,setPlacement]=useState(null);
 useLayoutEffect(()=>{
  const anchor=anchorRef.current,list=listRef.current,view=anchor?.ownerDocument?.defaultView;
  if(!matches.length||!anchor||!list||!view||!anchor.getBoundingClientRect)return;
  let live=true;
  const current=()=>live&&anchorRef.current===anchor&&listRef.current===list&&anchor.isConnected!==false&&list.isConnected!==false;
  const measure=()=>{
   if(!current())return;
   const bounds=anchor.getBoundingClientRect(),border=Math.max(0,(list.offsetHeight||0)-(list.clientHeight||0)),next=genomeSearchPopupPlacement(bounds,observedViewport(view),list.scrollHeight+border);
   if(!next||!current())return;
   const style={left:next.left-bounds.left-(anchor.clientLeft||0),top:next.top-bounds.top-(anchor.clientTop||0),right:'auto',width:next.width,maxHeight:next.maxHeight,boxSizing:'border-box'};
   setPlacement(previous=>previous?.list===list&&Object.keys(style).every(key=>Object.is(previous.style[key],style[key]))?previous:{list,style});
  };
  const outerScroll=event=>{if(event.target===list||list.contains?.(event.target))return;measure();};
  measure();const Observer=view.ResizeObserver??globalThis.ResizeObserver,observer=typeof Observer==='function'?new Observer(measure):null;observer?.observe(anchor);observer?.observe(list);
  view.addEventListener('resize',measure);view.addEventListener('scroll',outerScroll,true);const visual=view.visualViewport;visual?.addEventListener?.('resize',measure);visual?.addEventListener?.('scroll',measure);
  return()=>{live=false;observer?.disconnect();view.removeEventListener('resize',measure);view.removeEventListener('scroll',outerScroll,true);visual?.removeEventListener?.('resize',measure);visual?.removeEventListener?.('scroll',measure);};
 },[anchorRef,listRef,matches]);
 return placement?.list===listRef.current?placement.style:undefined;
}
