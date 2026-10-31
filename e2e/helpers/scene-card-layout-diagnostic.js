import {scenePopupBounds,scenePopupObstacles,clippedPopupObstacle} from '../../src/scene-popup.js';
import {interactionEnvelope} from '../../shared/adaptive-presentation.js';

/** Demand-only reads of original DOM geometry and existing camera diagnostics. */
export async function readSceneCardLayout(scene){
 const originalBounds=await scene.evaluate(scenePopupBounds);
 const selector=scenePopupObstacles.toString().match(/querySelectorAll\('([^']+)'\)/)?.[1];
 if(!selector)throw Error('Original canonical obstacle selector unavailable');
 const actual=await scene.evaluate((node,selector)=>{
  const rect=node=>{const r=node.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
  const root=node.closest('[data-scene-popup-root]')||node.closest('.studio-app'),canvas=node.querySelector('canvas'),cameraRead=point=>{const detail={point};canvas.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));if(!detail.snapshot)throw Error('Original camera diagnostic unavailable');return detail.snapshot;};
  const camera=cameraRead([0,0,0]),projected=[];
  for(const x of [-11,11])for(const y of [-1.8,1.8])for(const z of [-1.8,1.8])projected.push({point:[x,y,z],projected:cameraRead([x,y,z]).projected});
  return {scene:rect(node),canvas:rect(canvas),camera,projected,cards:[...node.querySelectorAll('.scene-record-card')].map(card=>({label:card.getAttribute('aria-label'),order:Number(card.dataset.cardOrder),anchor:{x:Number(card.dataset.anchorX),y:Number(card.dataset.anchorY)},collision:card.dataset.collision,rect:rect(card),offsetWidth:card.offsetWidth,offsetHeight:card.offsetHeight})),chrome:root?[...root.querySelectorAll(selector)].filter(element=>element.getClientRects().length).map(element=>({tag:element.tagName,className:element.className,rect:rect(element)})):[]};
 },selector);
 const bounds={...originalBounds,rect:actual.scene};
 if(actual.projected.some(item=>!item.projected?.every(Number.isFinite)))throw Error('Finite original projection required');
 const points=actual.projected.map(({projected:p})=>({x:(p[0]+1)*actual.canvas.width/2,y:(1-p[1])*actual.canvas.height/2,z:p[2]}));
 return {...actual,bounds,obstacles:actual.chrome.map(item=>({...item,clipped:clippedPopupObstacle(item.rect,bounds)})),protectedEnvelope:interactionEnvelope(points,bounds),qualification:'Original DOM bounds/obstacle functions and existing demand-only camera snapshot. Eight original +/-11, +/-1.8 corners reconstructed with measured Canvas CSS size. No frame/camera/DOM/scientific state write; manual placement is not inferred from automatic geometry.'};
}
