import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRequire} from 'node:module';
import {mountedSceneEvidence} from './helpers/staged-scene-fixture.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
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

test('actual scientific and ephemeral gates both bind shared-scale presentation copies without replacing source gate',()=>mountedSceneEvidence(async f=>{
 let scientificCurrent=true;const listeners=new Set(),scientific={isCurrent:()=>scientificCurrent,subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);}},track={...f.a,sharedScale:true,[AUTOMATIC_PRESENTATION_GATE]:scientific};
 await f.render({data:{...f.props.data,tracks:[track]}});await f.scheduler.drain();const mesh=f.meshes()[0];assert.ok(mesh);const ray=f.rayFor(mesh),hits=[];mesh.raycast(ray,hits);assert.ok(hits.length);const click=mesh.__r3f.handlers.onClick,event=()=>({instanceId:0,object:mesh,intersections:[{object:mesh,instanceId:0}],point:new THREE.Vector3(),stopPropagation(){}});
 click(event());assert.equal(f.selected[0][0][AUTOMATIC_PRESENTATION_GATE],scientific);assert.equal(f.selected[0][1].candidates[0][AUTOMATIC_PRESENTATION_GATE],scientific);
 scientificCurrent=false;await act(async()=>{for(const listener of [...listeners])listener();});const retired=[];mesh.raycast(ray,retired);assert.equal(retired.length,0);click(event());assert.equal(f.selected.length,1);assert.equal(f.scheduler.size,0);await f.close();assert.equal(listeners.size,0);
}));

test('actual actor and history ABA retire old mesh callbacks while a fresh current source becomes usable',()=>mountedSceneEvidence(async f=>{
 await f.scheduler.drain();const old=f.meshes()[0],click=old.__r3f.handlers.onClick,ray=f.rayFor(old),event=()=>({instanceId:0,object:old,intersections:[{object:old,instanceId:0}],point:new THREE.Vector3(),stopPropagation(){}});
 await f.render({userId:'B'});assert.equal(f.meshes().length,0);assert.equal(f.scheduler.size,1);await f.scheduler.drain();await f.render({userId:'A',historyIndex:3,isLive:false});assert.equal(f.meshes().length,0);await f.scheduler.drain();await f.render({historyIndex:null,isLive:true});assert.equal(f.meshes().length,0);click(event());const stale=[];old.raycast(ray,stale);assert.equal(stale.length,0);assert.equal(f.selected.length,0);await f.scheduler.drain();const current=f.meshes()[0];assert.ok(current);current.__r3f.handlers.onClick({instanceId:0,object:current,intersections:[{object:current,instanceId:0}],point:new THREE.Vector3(),stopPropagation(){}});assert.equal(f.selected.length,1);
}));

test('actual unchanged hover and irrelevant selection reuse completed geometry with no scheduled projection work',()=>mountedSceneEvidence(async f=>{
 await f.scheduler.drain();const original=f.meshes()[0],version=original.instanceMatrix.version;
 await f.render({onHover(){},peers:[],selectedFeature:{id:'absent',name:'not a source record',start:10000}});assert.equal(f.scheduler.size,0);assert.equal(f.meshes()[0],original);assert.equal(original.instanceMatrix.version,version);
}));

test('actual disconnect and reconnect creates a fresh projection lifetime without reviving old meshes',()=>mountedSceneEvidence(async f=>{
 await f.scheduler.drain();const old=f.meshes()[0],ray=f.rayFor(old);await f.remount();assert.equal(f.meshes().length,0);assert.equal(f.scheduler.size,1);const stale=[];old.raycast(ray,stale);assert.equal(stale.length,0);await f.scheduler.drain();const fresh=f.meshes()[0];assert.ok(fresh);assert.notEqual(fresh,old);const current=[];fresh.raycast(f.rayFor(fresh),current);assert.ok(current.length);await f.close();assert.equal(f.scheduler.size,0);assert.ok(f.roots.every(root=>root.closed));
}));

test('pending gene source explicitly qualifies derived transcript context rather than implying absence',()=>mountedSceneEvidence(async f=>{
 await f.scheduler.drain();await f.render({data:{...f.props.data,tracks:[f.a,{id:'gene-source',kind:'genes',label:'Gene source',features:[]}]}});assert.match(f.text(),/Transcript context includes ready sources only; pending or failed sources are not absent annotations/);assert.ok(f.meshes().some(mesh=>mesh.userData.trackId==='A'));await f.close();assert.equal(f.scheduler.size,0);
}));
