import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedSceneEvidence} from './helpers/staged-scene-fixture.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';

test('actual same-source viewport move keeps admitted full-resolution evidence projected without rebuilding complete admitted backing',()=>mountedSceneEvidence(async f=>{
 await f.scheduler.drain();const initial=f.meshes().find(m=>m.userData.trackId==='A');assert.ok(initial);const oldClick=initial.__r3f.handlers.onClick;const view={...f.props.view,center:f.props.view.center+1};await f.render({view});const current=f.meshes().find(m=>m.userData.trackId==='A'&&m.visible&&m.count>0);assert.ok(current,'A remains current source and overlaps the new viewport; pending projection must not blank it');const matrix=current.instanceMatrix.array;assert.ok(Math.abs(matrix[12]-((7.5-view.center)/view.span*22))<1e-5,'retained source is projected into NEW viewport, not stale pixels');assert.equal(f.scheduler.size,0,'complete admitted full-resolution backing needs no replacement allocation');oldClick({instanceId:0,stopPropagation(){}});assert.equal(f.selected.length,0,'old viewport callback cannot borrow the retained current source gate');current.__r3f.handlers.onClick({instanceId:0,intersections:[{object:current,instanceId:0}],object:current,point:{toArray:()=>[1,2,3]},stopPropagation(){}});assert.equal(f.selected.length,1);
}));
test('source retirement during viewport replacement removes old evidence and rejects old inspection',()=>mountedSceneEvidence(async f=>{
 let live=true;const listeners=new Set(),gate={isCurrent:()=>live,subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);}},track={...f.a,[AUTOMATIC_PRESENTATION_GATE]:gate};await f.render({data:{...f.props.data,tracks:[track]}});await f.scheduler.drain();const mesh=f.meshes().find(m=>m.userData.trackId==='A'),click=mesh.__r3f.handlers.onClick;await f.render({view:{...f.props.view,center:19}});await act(async()=>{live=false;for(const listener of [...listeners])listener();});const hits=[];mesh.raycast(f.rayFor(mesh),hits);assert.equal(hits.length,0);click({instanceId:0,stopPropagation(){}});assert.equal(f.selected.length,0);assert.ok(!f.meshes().some(m=>m.userData.trackId==='A'&&m.visible&&m.count>0));
}));
test('different source owner never borrows previous ready viewport evidence',()=>mountedSceneEvidence(async f=>{
 await f.scheduler.drain();await f.render({workspaceId:'other',view:{...f.props.view,center:19}});assert.equal(f.meshes().length,0);await f.scheduler.drain();assert.ok(f.meshes().some(m=>m.userData.trackId==='A'));
}));
