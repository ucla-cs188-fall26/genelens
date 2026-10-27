import {observeSceneAfterRender} from './scene-after-render-observer.js';
﻿// Observe a real completed molecular render. Rendering alone never proves bases:
// the original exact model, uploaded instance counts, readable glyph visibility
// and installed native interaction owner must all independently remain current.
export function currentDetailedBaseModel(points,detailed){
 if(!detailed||!Array.isArray(points)||!points.length)return false;
 for(let i=0;i<points.length;i++){
  const point=points[i];if(!point||typeof point.base!=='string'||!/^[ACGTRYSWKMBDHVN]$/i.test(point.base)||!Number.isFinite(point.coord)||i&&point.coord!==points[i-1].coord+1)return false;
  try{if(typeof point.isCurrent==='function'&&point.isCurrent()!==true)return false;if(point.isCurrent!==undefined&&typeof point.isCurrent!=='function'&&point.isCurrent!==true)return false;}catch{return false;}
 }
 return true;
}
export function observeNavigationBases({scene,canvas,measurement,read}){
 if(!scene?.isScene||typeof scene.onAfterRender!=='function'||typeof read!=='function')throw TypeError('Actual molecular scene/read boundary required.');
 let active=true,exact=false,picking=false;
 const current=()=>{try{return active&&measurement?.isCurrent()===true;}catch{return false;}};
 const stop=observeSceneAfterRender(scene,()=>{
  if(exact&&picking||!current())return;
  let value;try{value=read();}catch{return;}
  if(!currentDetailedBaseModel(value?.points,value?.detailed)||!current())return;
  const count=value.points.length*2,glyphs=value.letters,pick=value.pickTargets,bonds=value.bonds;
  const displayed=mesh=>{for(let node=mesh;node;node=node.parent)if(node.visible===false)return false;return !!mesh;};
  // Visibility is updated by the existing camera/projected glyph size test.
  // A complete CPU lookup with unreadable/hidden glyphs is not usable base view.
  if(!glyphs?.visible||!displayed(glyphs)||glyphs.count!==count)return;
  if(!exact){try{exact=measurement.mark('exact-bases')===true;}catch{}}
  const pickable=[pick,bonds].some(mesh=>{if(!mesh?.visible||!displayed(mesh)||mesh.count!==count||typeof mesh.raycast!=='function'||mesh.userData?.genomicTarget!=='sequence'||mesh.userData.readyBases?.length!==value.points.length)return false;try{return mesh.userData.readyBases.every(ready=>typeof ready==='function'?ready()===true:ready===true);}catch{return false;}} );
  let inputAvailable=false;try{const rect=canvas?.getBoundingClientRect();inputAvailable=!!rect&&rect.width>0&&rect.height>0&&canvas.ownerDocument?.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)===canvas;}catch{}
  if(exact&&!picking&&inputAvailable&&current()&&canvas?.dataset?.interactionReady==='true'&&pickable){try{picking=measurement.mark('base-picking-ready')===true;}catch{}}
  return;
 });
 return Object.freeze({dispose(){active=false;stop();}});
}
