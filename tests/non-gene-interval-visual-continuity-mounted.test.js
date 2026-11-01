import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {prepareSceneSignalObservation,readSceneSignalObservationSourceIdentity} from '../src/scene-signal-observation.js';
import {nativeSignalScene} from './helpers/native-signal-scene-fixture.js';
// Genuine immutable native workspace rows; not arbitrary DTO source authority.
// Observed geometry stays noninteractive; fresh projection retains full records.
const rows=Array.from({length:512},(_,i)=>({id:'bed-'+i,start:1+i*18/512,end:1+i*18/512+.025,name:'SIMULATED interval '+i}));
test('native interval aggregates retain observed geometry with denied old actions during tiny zoom',()=>nativeSignalScene(async f=>{
 const state=f.workspace.state,mapping={workspaceId:f.workspace.id,genome:state.genome,chrom:state.chrom,start:state.start,sequence:state.sequence,sequenceRevisionId:state.sequenceRevision?.id,reference:state.reference,strand:'+',historyIndex:null,draftPending:false,browsingReference:false},options={workspace:f.workspace,scope:f.scope,readWorkspace:()=>f.workRef.current,readMapping:()=>mapping,isCurrent:()=>f.workRef.current===f.workspace};const prepare=(track,output,opts)=>prepareSceneSignalObservation(track,output,{...options,...opts});prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping});
 const data={...f.workspace.state,tracks:[f.nativeTrack]};await f.render({prepareSignalObservation:prepare,state:f.workspace.state,data,view:{...f.props.view,center:10,span:20}});await f.scheduler.drain();
 const old=f.meshes().find(mesh=>mesh.userData.trackId==='signal');assert.ok(old&&old.count>0&&old.count<=160&&old.count<rows.length,'actual ready bounded interval selection');const count=old.count,oldRay=old.raycast,oldClick=old.__r3f.handlers.onClick,ray=f.instanceRayFor(old);
 await f.render({view:{...f.props.view,center:10,span:19}});assert.ok(f.scheduler.size,'actual successor work remains held');assert.equal(f.held.isCurrent(),true,'same genuine physical source remains current');
 const hits=[];oldRay.call(old,ray,hits);assert.equal(hits.length,0,'old viewport intervals are not current hit targets');oldClick({instanceId:0,object:old,intersections:[{object:old,instanceId:0}],point:new Vector3(),stopPropagation(){}});assert.equal(f.selected.length,0,'old interval selection remains refused');
 const visible=f.meshes().filter(mesh=>mesh.userData.trackId==='signal'&&mesh.visible&&mesh.count>0).length;
 await f.scheduler.drain();const fresh=f.meshes().find(mesh=>mesh.userData.trackId==='signal');assert.ok(fresh&&fresh.count===count,'same bounded source returns after new projection');fresh.__r3f.handlers.onClick({instanceId:0,object:fresh,intersections:[{object:fresh,instanceId:0}],point:new Vector3(),stopPropagation(){}});assert.equal(f.selected.length,1);const selected=f.selected[0][0],members=selected.details?.aggregation?.originalFeatures??[selected];assert.ok(members.length>0&&members.every(member=>rows.some(row=>row.id===member.id&&row.start===member.start&&row.end===member.end)),'fresh aggregate preserves original interval membership and coordinates');
 assert.ok(visible>0,'already observed same-source BED intervals must not vanish while fresh viewport selection is preparing');
},{rows,configure:track=>({...track,kind:'custom',type:'bed'})}));


test('retiring native interval source synchronously hides its observed pending geometry',()=>nativeSignalScene(async f=>{
 const state=f.workspace.state,mapping={workspaceId:f.workspace.id,genome:state.genome,chrom:state.chrom,start:state.start,sequence:state.sequence,sequenceRevisionId:state.sequenceRevision?.id,reference:state.reference,strand:'+',historyIndex:null,draftPending:false,browsingReference:false},options={workspace:f.workspace,scope:f.scope,readWorkspace:()=>f.workRef.current,readMapping:()=>mapping,isCurrent:()=>f.workRef.current===f.workspace};
 const prepare=(track,output,opts)=>prepareSceneSignalObservation(track,output,{...options,...opts});prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping});
 await f.render({prepareSignalObservation:prepare,state,data:{...state,tracks:[f.nativeTrack]},view:{...f.props.view,center:10,span:20}});await f.scheduler.drain();await f.render({view:{...f.props.view,center:10,span:19}});
 const observed=f.meshes().find(mesh=>mesh.userData.trackId==='signal'&&mesh.visible&&mesh.count>0);assert.ok(observed);assert.equal(observed.userData.observation,'observed-updating');const ray=observed.raycast,click=observed.__r3f.handlers.onClick;f.owner.retire();assert.equal(observed.visible,false);const hits=[];ray.call(observed,f.instanceRayFor(observed),hits);assert.equal(hits.length,0);click({instanceId:0,object:observed,intersections:[{object:observed,instanceId:0}],point:new Vector3(),stopPropagation(){}});assert.equal(f.selected.length,0);
},{rows,configure:track=>({...track,kind:'custom',type:'bed'})}));
