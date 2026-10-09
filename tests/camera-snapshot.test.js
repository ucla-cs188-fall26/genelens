import test from 'node:test';import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {attachCameraSnapshot,CAMERA_SNAPSHOT_EVENT} from '../shared/camera-snapshot.js';
test('diagnostic reads immutable copies without updating camera; projection agrees with THREE',()=>{
  const camera=new PerspectiveCamera(36,1.4,.1,1000),target=new Vector3(0,0,0);camera.position.set(8,5,24);camera.lookAt(target);camera.updateMatrixWorld();
  const before=camera.toJSON();camera.updateMatrixWorld=()=>{throw Error('No writes');};camera.updateProjectionMatrix=()=>{throw Error('No writes');};
  const canvas=new EventTarget(),dispose=attachCameraSnapshot(canvas,()=>({camera,target}));const point=[4,0,0],detail={point};canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail}));
  new Vector3(...point).project(camera).toArray().forEach((value,index)=>assert.ok(Math.abs(value-detail.snapshot.projected[index])<1e-12));assert.deepEqual(camera.toJSON(),before);assert.ok(Object.isFrozen(detail.snapshot.position));
  camera.position.x=9;target.x=1;point[0]=7;assert.equal(detail.snapshot.position[0],8);assert.equal(detail.snapshot.target[0],0);assert.equal(detail.snapshot.point[0],4);
  dispose();const next={point:[1,2,3]};canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail:next}));assert.equal(next.snapshot,undefined);
});
test('invalid diagnostic point never invokes camera reader',()=>{const canvas=new EventTarget(),dispose=attachCameraSnapshot(canvas,()=>{throw Error('No read');});for(const point of [null,[1,2],[1,2,NaN]])canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail:{point}}));dispose();});
test('resource diagnostics are copied on demand and are not total memory estimates',()=>{const canvas=new EventTarget(),camera=new PerspectiveCamera(),renderer={info:{memory:{geometries:3,textures:4},programs:[{}]}},detail={point:[0,0,-2]};let reads=0;const dispose=attachCameraSnapshot(canvas,()=>{reads++;return {camera,renderer};});assert.equal(reads,0);canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail}));assert.deepEqual(detail.snapshot.resources,{geometries:3,textures:4,programs:1});renderer.info.memory.textures=9;assert.equal(detail.snapshot.resources.textures,4);assert.ok(Object.isFrozen(detail.snapshot.resources));dispose();});
