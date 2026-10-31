import React,{useLayoutEffect,useRef} from 'react';
import {popupPosition,scenePopupBounds,scenePopupObstacles} from './scene-popup.js';
import {placeContextCards} from '../shared/adaptive-presentation.js';
import {useAutomaticDOMGate} from './use-automatic-dom-gate.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from '../shared/automatic-scene-gate.js';

export default function SceneTooltip({feature,chrom,sceneRef,pointerRef}) {
  const tooltip=useRef(null);
  const gateRef=useAutomaticDOMGate(feature[AUTOMATIC_PRESENTATION_GATE]);
  useLayoutEffect(()=>{
    const scene=sceneRef.current,node=tooltip.current;
    if(!scene||!node)return;
    let frame=null,retired=false;
    const place=()=>{
      frame=null;
      if(retired||!automaticGateCurrent(feature[AUTOMATIC_PRESENTATION_GATE]))return;
      const bounds=scenePopupBounds(scene),point=pointerRef.current||{x:bounds.rect.left+bounds.rect.width/2,y:bounds.rect.top+bounds.rect.height/2};
      node.style.maxWidth=`${Math.max(80,Math.min(280,bounds.right-bounds.left))}px`;
      node.style.maxHeight=`${Math.max(40,bounds.bottom-bounds.top)}px`;
      let position=popupPosition({...bounds,x:point.x-bounds.rect.left,y:point.y-bounds.rect.top,width:node.offsetWidth,height:node.offsetHeight,gap:20});
      const obstacles=scenePopupObstacles(scene,bounds);
      if(obstacles.some(item=>position.left<item.left+item.width&&position.left+position.width>item.left&&position.top<item.top+item.height&&position.top+position.height>item.top)){
        position=placeContextCards([{id:'pointer-tooltip',anchor:{x:point.x-bounds.rect.left,y:point.y-bounds.rect.top},width:position.width,height:position.height}],bounds,obstacles).cards[0];
      }
      node.style.transform=`translate(${position.left}px,${position.top}px)`;
    };
    const schedule=()=>{if(!retired&&automaticGateCurrent(feature[AUTOMATIC_PRESENTATION_GATE])&&frame===null)frame=requestAnimationFrame(place);};
    // Match scenePopupBounds' ownership scope. Workspace chrome remains mounted
    // when closed; observing its dimensions also catches deliberate reopening.
    const root=scene.closest('[data-scene-popup-root]')||scene.ownerDocument||document;
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;
    for(const target of new Set([scene,node,root.querySelector('.studio-bottom-dock'),root.querySelector('.inspector'),root.querySelector('.tool-drawer')].filter(Boolean)))observer?.observe(target);
    place();scene.addEventListener('pointermove',schedule);window.addEventListener('resize',schedule);
    return()=>{retired=true;if(frame!==null)cancelAnimationFrame(frame);frame=null;observer?.disconnect();scene.removeEventListener('pointermove',schedule);window.removeEventListener('resize',schedule);};
  },[feature,sceneRef,pointerRef]);
  return <div ref={node=>{tooltip.current=node;return gateRef(node);}} className="molecule-tooltip" role="tooltip" style={{top:0,left:0,right:'auto',overflow:'hidden'}}>
    <span>{feature.trackLabel||feature.kind}</span><strong>{feature.name||feature.label||feature.id||'Evidence record'}</strong>
    {Number.isFinite(feature.start)&&Number.isFinite(feature.end)&&<small>{feature.chrom||feature.anchor?.contig||chrom}:{(feature.start+1).toLocaleString()}–{feature.end.toLocaleString()}{['+','-'].includes(feature.strand)?` · ${feature.strand} strand`:''}</small>}
    {(feature.signal||Object.hasOwn(feature,'value'))&&<small>Value: {feature.value==null?'Unavailable':String(feature.value)}{feature.units?` ${feature.units}`:''}</small>}
    {feature.minimumSignalMarker&&<small>Small observed values use a minimum {feature.minimumSignalMarker}px marker; zero stays on the baseline.</small>}
    {feature.source&&<small>Source: {feature.source}</small>}
    {feature.description&&<small>{feature.description}</small>}
    <small>Click to inspect</small>
  </div>;
}
