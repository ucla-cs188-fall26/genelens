import test from 'node:test';
import assert from 'node:assert/strict';
import {popupPosition,scenePopupBounds,scenePopupObstacles} from '../src/scene-popup.js';
test('scene popups prefer an adjacent position and flip away from the right edge',()=>{
  const bounds={left:60,top:40,right:1000,bottom:600,width:288,height:180};
  assert.deepEqual(popupPosition({...bounds,x:300,y:250}),{left:318,top:226,width:288,height:180});
  assert.deepEqual(popupPosition({...bounds,x:950,y:250}),{left:644,top:226,width:288,height:180});
});
test('scene popups clamp measured size above the dock and inside small viewports',()=>{
  assert.deepEqual(popupPosition({x:250,y:400,width:288,height:300,left:60,top:40,right:300,bottom:200}),{left:60,top:40,width:240,height:160});
});

const element=rect=>({getBoundingClientRect:()=>rect,getClientRects:()=>[rect]});
function popupFixture(isolated){
 const rect={left:100,top:100,right:900,bottom:600,width:800,height:500};
 const dock=element({left:100,top:450,right:900,bottom:650,width:800,height:200});
 const inspector=element({left:700,top:100,right:900,bottom:600,width:200,height:500});
 const toolbar=element({left:150,top:150,right:350,bottom:200,width:200,height:50});
 const localToolbar=element({left:400,top:200,right:500,bottom:250,width:100,height:50});
 const calls=[];
 const documentRoot={querySelector:selector=>{calls.push(`document:${selector}`);return selector==='.studio-bottom-dock'?dock:inspector;}};
 const workspace={querySelectorAll:()=>{calls.push('workspace:obstacles');return [toolbar];}};
 const embedded={querySelector:selector=>{calls.push(`isolated:${selector}`);return null;},querySelectorAll:()=>{calls.push('isolated:obstacles');return [localToolbar];}};
 const scene={getBoundingClientRect:()=>rect,ownerDocument:documentRoot,closest:selector=>selector==='[data-scene-popup-root]'?(isolated?embedded:null):selector==='.studio-app'?workspace:null};
 return {scene,calls};
}
test('ordinary scene retains document dock and inspector bounds and workspace obstacles',()=>{
 const {scene,calls}=popupFixture(false),bounds=scenePopupBounds(scene);
 assert.equal(bounds.right,592);assert.equal(bounds.bottom,342);
 assert.deepEqual(scenePopupObstacles(scene,bounds),[{left:60,top:44,width:196,height:62}]);
 assert.deepEqual(calls,['document:.studio-bottom-dock','document:.inspector','workspace:obstacles']);
});
test('explicit embedded scene root excludes all background chrome but retains its own obstacles',()=>{
 const {scene,calls}=popupFixture(true),bounds=scenePopupBounds(scene);
 assert.equal(bounds.right,788);assert.equal(bounds.bottom,460);
 assert.deepEqual(scenePopupObstacles(scene,bounds),[{left:294,top:94,width:112,height:62}]);
 assert.deepEqual(calls,['isolated:.studio-bottom-dock','isolated:.inspector','isolated:obstacles']);
});

test('visible first-use hints join canonical obstacles and dismissed hints do not reserve space',()=>{
 const rect={left:100,top:100,right:900,bottom:700,width:800,height:600};
 const hint=element({left:160,top:450,right:460,bottom:650,width:300,height:200});
 let visible=true,selector;
 const root={querySelectorAll:value=>{selector=value;return value.split(',').includes('.first-use-hints')?[{...hint,getClientRects:()=>visible?[hint.getBoundingClientRect()]:[]}]:[];}};
 const scene={closest:value=>value==='[data-scene-popup-root]'?null:root};
 const bounds={rect,left:60,top:40,right:788,bottom:560};
 assert.deepEqual(scenePopupObstacles(scene,bounds),[{left:60,top:344,width:306,height:212}]);
 assert.ok(selector.split(',').includes('.first-use-hints'));
 visible=false;assert.deepEqual(scenePopupObstacles(scene,bounds),[]);
});

test('visible evidence browser is an automatic card obstacle and disappearing browser releases its space',()=>{
 const rect={left:100,top:100,right:900,bottom:700,width:800,height:600},panel=element({left:600,top:150,right:850,bottom:350,width:250,height:200});
 let visible=true,selector;
 const root={querySelectorAll:value=>{selector=value;return value.split(',').includes('.scene-evidence-browser')?[{...panel,getClientRects:()=>visible?[panel.getBoundingClientRect()]:[]}]:[];}};
 const scene={closest:value=>value==='[data-scene-popup-root]'?null:root},bounds={rect,left:60,top:40,right:788,bottom:560};
 assert.deepEqual(scenePopupObstacles(scene,bounds),[{left:494,top:44,width:262,height:212}]);assert.ok(selector.split(',').includes('.scene-evidence-browser'));
 visible=false;assert.deepEqual(scenePopupObstacles(scene,bounds),[]);
});

test('embedded evidence browser obstacle stays inside its explicit scene root',()=>{
 const rect={left:100,top:100,right:900,bottom:700,width:800,height:600},local=element({left:200,top:200,right:400,bottom:300,width:200,height:100}),calls=[];
 const isolated={querySelectorAll:selector=>{calls.push('isolated');assert.ok(selector.split(',').includes('.scene-evidence-browser'));return [local];}},workspace={querySelectorAll:()=>{throw Error('background evidence browser must not be consulted');}};
 const scene={closest:selector=>selector==='[data-scene-popup-root]'?isolated:workspace};
 assert.deepEqual(scenePopupObstacles(scene,{rect,left:60,top:40,right:788,bottom:560}),[{left:94,top:94,width:212,height:112}]);assert.deepEqual(calls,['isolated']);
});

test('separate visible View information is a canonical card obstacle and disappears without reserving space',()=>{
 const rect={left:0,top:0,right:1440,bottom:1000,width:1440,height:1000},info=element({left:64,top:865,right:248,bottom:909,width:184,height:44});let visible=true;const root={querySelectorAll:selector=>selector.split(',').includes('.scene-view-information')?[{...info,getClientRects:()=>visible?[info.getBoundingClientRect()]:[]}]:[]},scene={closest:()=>root},bounds={rect,left:60,top:40,right:1428,bottom:960};assert.deepEqual(scenePopupObstacles(scene,bounds),[{left:60,top:859,width:194,height:56}]);visible=false;assert.deepEqual(scenePopupObstacles(scene,bounds),[]);
});
