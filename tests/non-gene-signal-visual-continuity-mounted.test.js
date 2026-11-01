import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {nativeSignalScene} from './helpers/native-signal-scene-fixture.js';
import {mountedSceneEvidence} from './helpers/staged-scene-fixture.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
const THREE=createRequire(import.meta.url)('three');

test('mutable signal source retains original asynchronous projection and stale interaction refusal',()=>mountedSceneEvidence(async f=>{
 const sourceGate={isCurrent:()=>true,subscribe:()=>()=>{}},rows=Array.from({length:8},(_,index)=>({id:'signal-'+index,start:1+index*2,end:2+index*2,value:.5}));
 const track={id:'signal',kind:'conservation',label:'SIMULATED original signal',source:'SIMULATED fixture',sourceVersion:'same-v1',versionStatus:'consistent',features:rows,[AUTOMATIC_PRESENTATION_GATE]:sourceGate};
 await f.render({data:{...f.props.data,tracks:[track]},view:{...f.props.view,center:10,span:20}});await f.scheduler.drain();
 const old=f.meshes().find(mesh=>mesh.userData.trackId==='signal');assert.ok(old,'actual ready signal mesh exists');const oldRay=f.instanceRayFor(old),hits=[];old.raycast(oldRay,hits);assert.ok(hits.length);const oldClick=old.__r3f.handlers.onClick;
 await f.render({view:{...f.props.view,center:10,span:19}});assert.ok(f.scheduler.size,'original successor projection is held');
 const stale=[];old.raycast(oldRay,stale);assert.equal(stale.length,0,'old viewport is not current inspectable data');oldClick({instanceId:0,object:old,intersections:[{object:old,instanceId:0}],point:new THREE.Vector3(),stopPropagation(){}});assert.equal(f.selected.length,0,'retired viewport click cannot select');
 const pendingVisible=f.meshes().filter(mesh=>mesh.userData.trackId==='signal'&&mesh.visible&&mesh.count>0).length;
 await f.scheduler.drain();const next=f.meshes().find(mesh=>mesh.userData.trackId==='signal');assert.ok(next,'actual newly projected signal returns');next.__r3f.handlers.onClick({instanceId:0,object:next,intersections:[{object:next,instanceId:0}],point:new THREE.Vector3(),stopPropagation(){}});assert.equal(f.selected.length,1);assert.equal(f.selected[0][0].value,.5,'independent constant input has exact same current raw value');assert.equal(track.features,rows);assert.equal(sourceGate.isCurrent(),true);
 assert.equal(pendingVisible,0,'mutable legacy inputs do not qualify for immutable exact-row passthrough');
}));

test('actual native immutable exact signal rows remain visible with fresh geometry and viewport guards',()=>nativeSignalScene(async f=>{
 await f.render({state:f.workspace.state,data:{...f.workspace.state,tracks:[f.track]},view:{...f.props.view,center:10,span:20}});await f.scheduler.drain();const old=f.meshes().find(m=>m.userData.trackId==='signal'),ray=f.instanceRayFor(old),oldRay=old.raycast,oldClick=old.__r3f.handlers.onClick;assert.equal(old.count,8);
 await f.render({view:{...f.props.view,center:10,span:19}});const hits=[];oldRay.call(old,ray,hits);assert.equal(hits.length,0);oldClick({instanceId:0,object:old,point:new THREE.Vector3(),stopPropagation(){}});assert.equal(f.selected.length,0);
 const current=f.meshes().find(m=>m.userData.trackId==='signal'&&m.visible&&m.count===8);assert.ok(current,'same original immutable full rows need no asynchronous rebin or empty presentation');assert.equal(current.uuid,old.uuid);const fresh=[];current.raycast(f.instanceRayFor(current),fresh);assert.ok(fresh.length);current.__r3f.handlers.onClick({instanceId:0,object:current,intersections:[{object:current,instanceId:0}],point:new THREE.Vector3(),stopPropagation(){}});assert.equal(f.selected.length,1);assert.equal(f.selected[0][0].value,f.track.features[0].value);await f.scheduler.drain();assert.equal(f.meshes().find(m=>m.userData.trackId==='signal').count,8);
}));

test('actual native signal source retirement immediately hides reused rows and denies captured viewport actions',()=>nativeSignalScene(async f=>{
 await f.render({state:f.workspace.state,data:{...f.workspace.state,tracks:[f.track]},view:{...f.props.view,center:10,span:20}});await f.scheduler.drain();await f.render({view:{...f.props.view,center:10,span:19}});const mesh=f.meshes().find(m=>m.userData.trackId==='signal'),ray=f.instanceRayFor(mesh),oldRay=mesh.raycast,oldClick=mesh.__r3f.handlers.onClick;f.owner.retire();assert.equal(mesh.visible,false,'current source retirement hides geometry before another frame');const hits=[];oldRay.call(mesh,ray,hits);assert.equal(hits.length,0);oldClick({instanceId:0,object:mesh,intersections:[{object:mesh,instanceId:0}],point:new THREE.Vector3(),stopPropagation(){}});assert.equal(f.selected.length,0);
}));
