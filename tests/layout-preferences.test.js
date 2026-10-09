import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialLayoutPreferences,splitPresentation,releaseLayoutPointer} from '../shared/layout-preferences.js';
test('layout defaults migrate existing users but respect explicit preferences',()=>{
  assert.equal(initialLayoutPreferences(null,true).layout,'studio');
  assert.equal(initialLayoutPreferences(null,false).layout,'immersive');
  assert.equal(initialLayoutPreferences({layout:'studio'},false).layout,'studio');
  assert.equal(initialLayoutPreferences({layout:'invalid'},false).layout,'immersive');
});
test('arrangements are separate and presentation commands cannot enter document history',()=>{
  const prefs=initialLayoutPreferences({arrangements:{studio:{dockHeight:40}}});
  assert.equal(prefs.arrangements.studio.dockHeight,40);
  assert.equal(prefs.arrangements.immersive.dockHeight,28);
  assert.deepEqual(splitPresentation({dockHeight:33,pinnedCards:[],center:22}),[{dockHeight:33,pinnedCards:[]},{center:22}]);
});
test('lost capture keeps the layout barrier while the selection pointer remains down',()=>{
  const pointers=new Set([7]);
  assert.equal(releaseLayoutPointer(pointers,{type:'lostpointercapture',pointerId:7,buttons:1}),false);assert.equal(pointers.size,1);
  assert.equal(releaseLayoutPointer(pointers,{type:'lostpointercapture',pointerId:7,buttons:0},1),false);assert.equal(pointers.size,1);
  assert.equal(releaseLayoutPointer(pointers,{type:'pointerup',pointerId:7,buttons:1},3),false);assert.equal(pointers.size,1);
  assert.equal(releaseLayoutPointer(pointers,{type:'pointerup',pointerId:7,buttons:0},1),true);assert.equal(pointers.size,0);
  pointers.add(8);assert.equal(releaseLayoutPointer(pointers,{type:'pointercancel',pointerId:8,buttons:1},1),true);assert.equal(pointers.size,0);
});
