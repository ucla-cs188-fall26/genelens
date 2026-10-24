import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRequire} from 'node:module';
import {mountedSceneEvidence} from './helpers/staged-scene-fixture.js';
const THREE=createRequire(import.meta.url)('three');

test('actual fixture current THREE raycast and inspection payload stay valid independently of staging capability',()=>mountedSceneEvidence(async f=>{
 await f.scheduler.drain();const mesh=f.meshes().find(mesh=>mesh.userData.trackId==='A');assert.ok(mesh);const hits=[];mesh.raycast(f.rayFor(mesh),hits);assert.ok(hits.length);
 mesh.__r3f.handlers.onClick({instanceId:0,object:mesh,intersections:[{object:mesh,instanceId:0}],point:new THREE.Vector3(1,2,3),ctrlKey:true,stopPropagation(){}});assert.equal(f.selected.length,1);assert.equal(f.selected[0][0].id,'a');assert.deepEqual(f.selected[0][1].world,[1,2,3]);assert.equal(f.selected[0][1].zoom,true);assert.equal(f.selected[0][1].candidates[0].id,'a');
}));

test('actual Molecule and actual EvidenceLanes stage a pending source then adopt original inspectable meshes',()=>mountedSceneEvidence(async f=>{
 assert.equal(f.meshes().length,0,'Pending source must have no stale interactable evidence mesh');assert.match(f.text(),/Preparing.*Source A|Source A.*preparing/i);assert.equal(f.scheduler.size,1);
 await f.scheduler.drain();const mesh=f.meshes().find(mesh=>mesh.userData.trackId==='A');assert.ok(mesh);const hits=[];mesh.raycast(f.rayFor(mesh),hits);assert.ok(hits.length,'Actual original THREE geometry must be pickable');
 mesh.__r3f.handlers.onClick({instanceId:0,object:mesh,intersections:[{object:mesh,instanceId:0}],point:new THREE.Vector3(1,2,3),ctrlKey:true,stopPropagation(){}});
 assert.equal(f.selected.length,1);assert.equal(f.selected[0][0].id,'a');assert.equal(f.selected[0][0].track,'A');assert.deepEqual(f.selected[0][1].world,[1,2,3]);assert.equal(f.selected[0][1].zoom,true);assert.equal(f.selected[0][1].candidates[0].id,'a');
}));

test('actual independent source completion preserves ready mesh and stale viewport raycasts retire synchronously at commit',()=>mountedSceneEvidence(async f=>{
 await f.scheduler.drain();const mesh=f.meshes().find(mesh=>mesh.userData.trackId==='A');assert.ok(mesh);const oldClick=mesh.__r3f.handlers.onClick,oldRay=f.rayFor(mesh),b={id:'B',kind:'conservation',label:'Source B',features:Array.from({length:1000},(_,i)=>({id:'b'+i,start:i/30,end:i/30+1,value:i}))};
 await f.render({data:{...f.props.data,tracks:[f.a,b]}});assert.equal(f.meshes().find(current=>current.userData.trackId==='A'),mesh);assert.equal(f.meshes().some(current=>current.userData.trackId==='B'),false);assert.match(f.text(),/Preparing.*Source B|Source B.*preparing/i);await f.scheduler.drain();assert.equal(f.meshes().find(current=>current.userData.trackId==='A'),mesh);assert.ok(f.meshes().some(current=>current.userData.trackId==='B'));
 await f.render({view:{...f.props.view,center:518}});assert.equal(f.meshes().length,0);const staleHits=[];mesh.raycast(oldRay,staleHits);assert.equal(staleHits.length,0,'Literal retired raycast must not accept old coordinates');await act(async()=>oldClick({instanceId:0,object:mesh,intersections:[{object:mesh,instanceId:0}],point:new THREE.Vector3(),stopPropagation(){}}));assert.equal(f.selected.length,0);await f.close();assert.equal(f.scheduler.size,0);
}));
