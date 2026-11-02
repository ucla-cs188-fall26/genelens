import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRequire} from 'node:module';
import {mountedSceneEvidence} from './helpers/staged-scene-fixture.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {transcriptContextModels} from '../shared/transcript-context.js';
import {createEvidenceDependencySource,EVIDENCE_DEPENDENCY_SOURCE} from '../shared/evidence-selected-source.js';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
const THREE=createRequire(import.meta.url)('three');

for(const gene of [false,true])test('actual staged 3D '+(gene?'transcript part':'evidence instance')+' selector retains registered parent source and original inspection options',()=>mountedSceneEvidence(async f=>{
 const sessionToken={},zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},ledger=createEvidenceResourceLedger({actorId:'A',sessionToken,isCurrent:()=>true,capacity:zero,foregroundReserve:zero}),intent={id:'A',source:'UCSC',assembly:'hg38',catalogId:'catalog',sourceTrack:'provider',kind:gene?'genes':'custom'},scientific={isCurrent:()=>true},details=gene?{transcriptModel:{id:'TX',status:'noncoding',strand:'+',exons:[{start:5,end:10}]}}:{unknown:'Original metadata'};
 try{
  const token=createEvidenceDependencySource({intent,assembly:'hg38',workspaceId:'workspace',actorId:'A',sessionToken,ledger,isCurrent:()=>true,readScope:{workspaceId:'workspace',isCurrent:()=>true},sourceOwner:{isCurrent:()=>true}}),track={...f.a,...intent,[EVIDENCE_DEPENDENCY_SOURCE]:token,[AUTOMATIC_PRESENTATION_GATE]:scientific,features:[{...f.a.features[0],strand:'+',details}]};
  await f.render({data:{...f.props.data,tracks:[track]}});await f.scheduler.drain();const mesh=(gene?f.transcriptMeshes():f.meshes())[0];assert.ok(mesh);const hits=[];mesh.raycast(f.instanceRayFor(mesh),hits);assert.ok(hits.length);mesh.__r3f.handlers.onClick({instanceId:0,object:mesh,intersections:[{object:mesh,instanceId:0}],point:new THREE.Vector3(1,2,3),ctrlKey:true,stopPropagation(){}});assert.equal(f.selected.length,1);assert.deepEqual(f.selected[0][1].world,[1,2,3]);assert.equal(f.selected[0][1].zoom,true);if(!gene){assert.equal(f.selected[0][0].details,details);assert.equal(f.selected[0][0][AUTOMATIC_PRESENTATION_GATE],scientific);}assert.equal(f.selected[0][0][EVIDENCE_DEPENDENCY_SOURCE],token,'actual original selector must retain canonical parent source');if(!gene)assert.equal(f.selected[0][1].candidates[0][EVIDENCE_DEPENDENCY_SOURCE],token);
 }finally{ledger.dispose();}
}));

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
 await f.render({view:{...f.props.view,center:518}});assert.ok(f.meshes().includes(mesh),'retained lane stays drawn while its window is prepared');const staleHits=[];mesh.raycast(oldRay,staleHits);assert.equal(staleHits.length,0,'Literal retired raycast must not accept old coordinates');await act(async()=>oldClick({instanceId:0,object:mesh,intersections:[{object:mesh,instanceId:0}],point:new THREE.Vector3(),stopPropagation(){}}));assert.equal(f.selected.length,0);await f.close();assert.equal(f.scheduler.size,0);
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

const elements=node=>React.isValidElement(node)?[node,...React.Children.toArray(node.props.children).flatMap(elements)]:[];

test('actual staged 3D overflow chooser retains source routing while preserving original record details and Ctrl intent',()=>mountedSceneEvidence(async f=>{
 const sessionToken={},zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},ledger=createEvidenceResourceLedger({actorId:'A',sessionToken,isCurrent:()=>true,capacity:zero,foregroundReserve:zero}),intent={id:'A',source:'UCSC',assembly:'hg38',catalogId:'catalog',sourceTrack:'provider',kind:'custom'};
 try{
  const token=createEvidenceDependencySource({intent,assembly:'hg38',workspaceId:'workspace',actorId:'A',sessionToken,ledger,isCurrent:()=>true,readScope:{workspaceId:'workspace',isCurrent:()=>true},sourceOwner:{isCurrent:()=>true}}),features=Array.from({length:3600},(_,index)=>({id:'row-'+index,name:'Original '+index,start:Math.floor(index/3.6),end:Math.floor(index/3.6)+1})),track={...f.a,...intent,[EVIDENCE_DEPENDENCY_SOURCE]:token,features};
  await f.render({data:{...f.props.data,tracks:[track]},view:{...f.props.view,center:500,span:1000},selectedFeature:{...features[0],track:'A'}});await f.scheduler.drain();
  const overflow=f.roots.filter(root=>!root.closed).flatMap(root=>elements(root.tree)).find(node=>Array.isArray(node.props.records)&&String(node.props.label).includes('records'));assert.ok(overflow,'actual source projection must expose overflow records');assert.ok(overflow.props.records.length>0);const original=overflow.props.records[0],tree=await f.openOverflow(overflow),choice=elements(tree).find(node=>node.type==='select');assert.ok(choice);
  await act(async()=>{choice.props.onKeyDown({key:'Enter',ctrlKey:true});choice.props.onChange({target:{value:'0'}});});assert.equal(f.selected.length,1);assert.equal(f.selected[0][0].id,original.id);assert.equal(f.selected[0][0].details,original.details);assert.equal(f.selected[0][1].zoom,true);assert.equal(f.selected[0][0][EVIDENCE_DEPENDENCY_SOURCE],token,'overflow must retain the same canonical parent source as geometry');
 }finally{ledger.dispose();}
}));
const geneFixture=()=>{let active=true;const listeners=new Set(),scientific={isCurrent:()=>active,subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);}},gene={id:'gene',name:'Source gene',start:5,end:263,strand:'+',details:{exonStarts:Array.from({length:129},(_,i)=>5+i*2),exonEnds:Array.from({length:129},(_,i)=>6+i*2)}};return {scientific,revoke(){active=false;for(const listener of [...listeners])listener();},track:{id:'genes',kind:'genes',label:'Gene source',source:'declared',sourceVersion:'v1',features:[gene],[AUTOMATIC_PRESENTATION_GATE]:scientific}};};

test('actual Molecule-derived transcript geometry retires literal raycast click and hover after viewport replacement',()=>mountedSceneEvidence(async f=>{
 const {track}=geneFixture();let hovers=0;await f.render({data:{...f.props.data,tracks:[track]},view:{...f.props.view,center:150,span:300},onHover:()=>hovers++});await f.scheduler.drain();const mesh=f.transcriptMeshes()[0];assert.ok(mesh);const ray=f.instanceRayFor(mesh),hits=[];mesh.raycast(ray,hits);assert.ok(hits.length);const click=mesh.__r3f.handlers.onClick,hover=mesh.__r3f.handlers.onPointerOver,event=()=>({instanceId:0,point:new THREE.Vector3(1,2,3),ctrlKey:false,stopPropagation(){}});click(event());assert.equal(f.selected.length,1);assert.match(f.selected[0][0].kind,/Exon|CDS|UTR/);
 await f.render({view:{...f.props.view,center:650}});const beforeHover=hovers,stale=[];mesh.raycast(ray,stale);assert.equal(stale.length,0);click(event());hover(event());assert.equal(f.selected.length,1);assert.equal(hovers,beforeHover);
}));

test('actual transcript model and parts overflow callbacks retire with Molecule viewport even under retained canonical model props',()=>mountedSceneEvidence(async f=>{
 await f.transcriptSpace();const {track,scientific}=geneFixture(),models=transcriptContextModels([track],{min:0,max:300});await f.render({data:{...f.props.data,tracks:[track]},view:{...f.props.view,center:150,span:300},transcriptModels:models,transcriptScope:'retained-fixture-scope'});await f.scheduler.drain();
 const section=f.roots.filter(root=>!root.closed).flatMap(root=>elements(root.tree)).find(node=>node.props.authority?.part);assert.ok(section);const modelAction=section.props.authority.model;const sectionTree=await f.openSection(section),overflow=elements(sectionTree).find(node=>node.props.records===section.props.parts);assert.ok(overflow);assert.equal(overflow.props.records.length,129);
 const overflowTree=await f.openOverflow(overflow),select=elements(overflowTree).find(node=>node.type==='select');assert.ok(select);const choose=select.props.onChange;await act(async()=>{modelAction(models[0]);choose({target:{value:'128'}});});assert.equal(f.selected.length,2);assert.equal(f.selected[0][0][AUTOMATIC_PRESENTATION_GATE],scientific);assert.equal(f.selected[1][0][AUTOMATIC_PRESENTATION_GATE],scientific);
 await f.render({view:{...f.props.view,center:650}});await act(async()=>{modelAction(models[0]);choose({target:{value:'128'}});});assert.equal(f.selected.length,2,'Retained real model/part chooser callbacks must not borrow replacement viewport');
}));

test('actual gene part raycast and callback refuse scientific source revocation before React commits removal',()=>mountedSceneEvidence(async f=>{
 const {track,revoke}=geneFixture();await f.render({data:{...f.props.data,tracks:[track]},view:{...f.props.view,center:150,span:300}});await f.scheduler.drain();const mesh=f.transcriptMeshes()[0];assert.ok(mesh);const ray=f.instanceRayFor(mesh),positive=[];mesh.raycast(ray,positive);assert.ok(positive.length);const click=mesh.__r3f.handlers.onClick;
 await act(async()=>{revoke();const stale=[];mesh.raycast(ray,stale);assert.equal(stale.length,0);click({instanceId:0,point:new THREE.Vector3(),stopPropagation(){}});assert.equal(f.selected.length,0);});
}));
