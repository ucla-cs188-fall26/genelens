import {resolveSceneLevel} from '../shared/scene-level.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from 'three';
import {readGenomicProjection, keyboardViewIntent} from '../shared/viewer-navigation.js';

const view={center:500,span:200};
function camera(x=0,z=30){const result=new PerspectiveCamera(36,1,0.1,1000);result.position.set(x,0,z);result.lookAt(0,0,0);result.updateMatrixWorld();return result;}
test('actual front/rear/RC projection determines horizontal coordinate direction',()=>{
 for(const [pose,strand,expected] of [[camera(),'+',520],[camera(),'-',480],[camera(0,-30),'+',480],[camera(0,-30),'-',520]]){
  const projection=readGenomicProjection(pose,{view,strand,level:'sequence'});
  assert.equal(keyboardViewIntent({key:'ArrowRight',view,projection}).view.center,expected);
  assert.equal(keyboardViewIntent({key:'ArrowLeft',view,projection}).view.center,1000-expected);
 }
});
test('edge-on, broad LOD and missing projection never guess a horizontal direction',()=>{
 for(const projection of [null,readGenomicProjection(camera(30,0),{view,strand:'+',level:'sequence'}),readGenomicProjection(camera(),{view,strand:'+',level:'genome'})]){
  assert.equal(keyboardViewIntent({key:'ArrowRight',view,projection}).status,'unavailable');
 }
});
test('zoom anchors and bounds retain explicit 1.15 and 10 percent contracts',()=>{
 const projection=readGenomicProjection(camera(),{view,strand:'+',level:'sequence'});
 const result=keyboardViewIntent({key:'ArrowUp',view,projection,anchor:450});
 assert.equal(result.view.span,200/1.15);
 assert.equal(result.view.center,450+50/1.15);
 assert.equal(keyboardViewIntent({key:'ArrowRight',view:{center:900,span:200},projection,bounds:{start:0,end:1000}}).status,'noop');
 assert.equal(keyboardViewIntent({key:'ArrowUp',view:{center:5,span:12},anchor:5,bounds:{start:0,end:10}}).status,'noop');
 assert.equal(keyboardViewIntent({key:'ArrowUp',view,anchor:Infinity}).view.center,500);
});
test('a visible vertical genomic axis reports missing horizontal component and offers vertical pan orbit and head-on reset',()=>{const projection=[{coordinate:400,x:0,y:-1},{coordinate:600,x:0,y:1}],result=keyboardViewIntent({key:'ArrowRight',view,projection});assert.equal(result.status,'unavailable');assert.match(result.reason,/No horizontal genomic component/);assert.match(result.reason,/Pan vertically, orbit, or reset/);assert.doesNotMatch(result.reason,/edge-on/);});


test('shared displayed context retains original explicit atlas priority and large-span legacy chromosome fallback',()=>{for(const [input,level]of [[{sceneLevel:'genome',span:72},'genome'],[{sceneLevel:'chromosome',span:72},'chromosome'],[{sceneLevel:'sequence',span:5000000},'chromosome'],[{span:5000000},'chromosome'],[{span:4999999},'sequence']])assert.equal(resolveSceneLevel(input),level);});
