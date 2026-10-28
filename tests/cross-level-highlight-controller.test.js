import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedHighlight} from './helpers/highlight-controller.js';
import {retainedHighlightAction,withRecoveryStorage} from './helpers/retained-highlight-action.js';

test('one mounted owner preserves custom biological anchor across right pan, wheel, chromosome→sequence LOD and strand',{timeout:60000},async()=>{
 for(const strand of ['+','-'])await mountedHighlight(async f=>{
  const dna=f.document.sequence;await f.pointer('pointerdown',-5.05);await f.pointer('pointermove',3.05);const x=f.camera.position.x,y=f.camera.position.y;await f.pointer('pointermove',4.05,0,{buttons:3});assert.notEqual(f.camera.position.x,x,'horizontal broad pan remains available');await f.pointer('pointermove',4.05,.3,{buttons:3});assert.notEqual(f.camera.position.y,y);assert.equal(f.captured,1);
  await f.wheel(-120);await f.transition({sceneLevel:'sequence',view:{center:110,span:20}});await f.frame();await f.pointer('pointermove',strand==='-'?-3.05:3.05);await f.pointer('pointerup',strand==='-'?-3.05:3.05);
  assert.equal(f.requests.length,1);assert.equal(f.requests[0].payload.anchor.domain,'project');assert.equal(f.requests[0].payload.anchor.strand,strand);assert.equal(f.requests[0].payload.anchor.start,5);assert.equal(f.requests[0].payload.anchor.end,13);assert.equal(f.document.sequence,dna);assert.equal(f.captured,0);assert.equal(f.releases,1);
 },{strand});
});

test('horizontal-only right motion in sequence pans canonical genomic window without moving original highlight anchor',{timeout:60000},()=>mountedHighlight(async f=>{
 await f.transition({view:{center:160,span:40}});await f.pointer('pointerdown',-5.05);const initialStart=50;await f.pointer('pointermove',3.05,0,{buttons:3});assert.equal(f.panEvents.length,1);assert.notEqual(f.view.center,160);await f.render();await f.frame();await f.pointer('pointerup',3.05);assert.equal(f.requests.length,1);const anchor=f.requests[0].payload.anchor;assert.ok(anchor.start===initialStart||anchor.end-1===initialStart,'initial biological base is retained');assert.equal(anchor.domain,'project');
},{level:'sequence',length:120}));

test('captured off-selected reference B waits unsaved through browse ACK and saves frozen interval only explicitly',{timeout:60000},()=>mountedHighlight(async f=>{
 const dna=f.document.sequence,gate=f.holdNavigation();await f.pointer('pointerdown',0,5.05);await f.pointer('pointermove',0,3.05);await f.wheel(-120);await f.render();await f.pointer('pointerup',0,3.05);assert.equal(f.requests.length,0);assert.match(f.status(),/Waiting for chr2 navigation.*not saved/);assert.equal(f.captured,0);
 gate.resolve();await f.render();await f.frame();assert.equal(f.requests.length,0,'navigation completion never saves');assert.match(f.status(),/Unsaved highlight/);await f.click('Save highlight');assert.equal(f.requests.length,1);const anchor=f.requests[0].payload.anchor;assert.deepEqual([anchor.assembly,anchor.contig,anchor.start,anchor.end],['hg38','chr2',2704,3614]);assert.equal(f.document.sequence,dna);
},{genome:'hg38',chrom:'chr1',sceneChrom:'chr2',origin:1000,length:20,level:'genome'}));

test('cancel or navigation failure after pending release never submits or revives hidden work',{timeout:60000},async()=>{
 for(const ending of ['cancel','failure'])await mountedHighlight(async f=>{const gate=f.holdNavigation();await f.pointer('pointerdown',0,5.05);await f.pointer('pointermove',0,3.05);await f.wheel(-120);await f.render();await f.pointer('pointerup',0,3.05);if(ending==='cancel'){await f.click('Cancel highlight');gate.resolve();}else gate.reject(Error('Saved destination unavailable'));await f.render();await f.frame();assert.equal(f.requests.length,0);assert.match(f.status(),ending==='cancel'?/cancelled/:/Navigation failed.*not saved/);assert.equal(f.button('Save highlight'),null);},{genome:'hg38',chrom:'chr1',sceneChrom:'chr2',origin:1000,length:20,level:'genome'});
});

test('canonical workspace actor replay permission source edit and unrelated navigation retire active highlight',{timeout:60000},async()=>{
 for(const change of [{workspaceId:'other'},{userId:'other'},{isLive:false},{canEdit:false},{edit:{start:1,end:1,sequence:'TT'}},{newNavigation:{genome:'custom',chrom:'other',start:0,end:10}}])await mountedHighlight(async f=>{await f.pointer('pointerdown',-5.05);await f.pointer('pointermove',3.05);await f.transition(change);await f.frame();await f.pointer('pointerup',3.05);assert.equal(f.requests.length,0);assert.equal(f.captured,0);assert.match(f.status(),/not saved|changed/);});
});

test('ambiguous failed Save retains frozen preview without fresh retry and same-turn duplicate click cannot dispatch twice',{timeout:60000},()=>mountedHighlight(async f=>{
 const navigation=f.holdNavigation();await f.pointer('pointerdown',0,5.05);await f.pointer('pointermove',0,3.05);await f.wheel(-120);await f.render();await f.pointer('pointerup',0,3.05);navigation.resolve();await f.render();await f.frame();const gate=f.holdSave(),save=f.button('Save highlight');assert.ok(save);await act(async()=>{const first=save.props.onClick(),second=save.props.onClick();assert.equal(f.requests.length,1);gate.reject(Error('Disk unavailable'));await Promise.all([first,second]);});await f.frame();assert.match(f.status(),/unconfirmed.*may be saved or retained locally.*recovery controls/);assert.equal(f.button('Save highlight'),null);await act(async()=>save.props.onClick());assert.equal(f.requests.length,1);assert.equal(f.document.annotations.length,0);await f.click('Dismiss highlight preview');assert.match(f.status(),/submitted request may still complete or be retained/);
},{genome:'hg38',chrom:'chr1',sceneChrom:'chr2',origin:1000,length:20,level:'genome'}));

test('only synchronous App preparation failure permits deliberate fresh Save without duplicate request',{timeout:60000},()=>mountedHighlight(async f=>{
 await f.pointer('pointerdown',-5.05);await f.pointer('pointermove',3.05);await f.pointer('pointerup',3.05);assert.equal(f.requests.length,0);assert.match(f.status(),/was not submitted.*Source preparation failed/);assert.ok(f.button('Save highlight'));await f.click('Save highlight');assert.equal(f.requests.length,1);assert.equal(f.document.annotations.length,1);assert.equal(f.document.sequence,'A'.repeat(20));
},{prepareFailure:true}));

test('actual transport retained annotation recovers original ID after lost ACK without fresh Save or duplicate DNA annotation',{timeout:60000},()=>withRecoveryStorage(()=>mountedHighlight(async f=>{
 const dna=f.document.sequence;await f.pointer('pointerdown',-5.05);await f.pointer('pointermove',3.05);await f.pointer('pointerup',3.05);assert.match(f.status(),/save unconfirmed.*retained locally/);assert.equal(f.requests.length,1);assert.equal(f.button('Save highlight'),null);const retained=f.journal();assert.equal(retained.length,1);assert.equal(retained[0].request.id,f.requests[0].id);assert.equal(f.server.state.annotations.length,1,'original actually committed before ACK loss');await f.click('Dismiss highlight preview');assert.match(f.status(),/submitted request may still complete/);assert.equal(f.journal().length,1,'dismissal cannot delete retained operation');const recovered=await f.recover();assert.equal(recovered.status,'saved');assert.equal(f.journal().length,0);assert.equal(f.sent.length,2);assert.equal(f.sent[0].id,f.sent[1].id);assert.equal(f.server.state.annotations.length,1);assert.equal(f.document.annotations.length,1);assert.equal(f.document.sequence,dna);assert.equal(f.requests.length,1,'no new action ID was issued');
},{actionFactory:retainedHighlightAction})));

test('Escape cancels one primary highlight and touch pinch drain never turns cancelled contacts into annotations',{timeout:60000},()=>mountedHighlight(async f=>{
 await f.pointer('pointerdown',-5.05);await f.pointer('pointermove',3.05);await f.escape();await f.pointer('pointerup',3.05);assert.equal(f.requests.length,0);assert.equal(f.captured,0);
 await f.pointer('pointerdown',-3.05,0,{pointerType:'touch',pointerId:1});await f.pointer('pointerdown',3.05,0,{pointerType:'touch',pointerId:2});await f.pointer('pointermove',5.05,0,{pointerType:'touch',pointerId:2});await f.pointer('pointerup',5.05,0,{pointerType:'touch',pointerId:2});await f.pointer('pointerup',-3.05,0,{pointerType:'touch',pointerId:1});assert.equal(f.requests.length,0);assert.equal(f.captured,0);
},{level:'chromosome'}));

test('exact20s confirmation boundary settles unsaved preview and late ACK cannot revive timed-out or cancelled work',{timeout:60000},()=>mountedHighlight(async f=>{
 const gate=f.holdNavigation();await f.pointer('pointerdown',0,5.05);await f.pointer('pointermove',0,3.05);await f.wheel(-120);const retainedTimer=f.captureTimer();await f.render();await f.pointer('pointerup',0,3.05);await f.tick(19999);assert.match(f.status(),/Waiting/);await f.tick(1);assert.match(f.status(),/Navigation remains unconfirmed.*not saved.*restart/);assert.equal(f.button('Save highlight'),null);assert.equal(f.requests.length,0);
 gate.resolve();await f.render();await f.frame();assert.match(f.status(),/unconfirmed/);assert.equal(f.requests.length,0);assert.equal(f.button('Save highlight'),null);await f.click('Cancel highlight');await f.pointer('pointerdown',-3.05);retainedTimer();await f.tick(20000);await f.pointer('pointerup',3.05);assert.equal(f.requests.length,1,'new deliberate gesture is independent of expired timer');assert.equal(f.timerCount(),0);
},{genome:'hg38',chrom:'chr1',sceneChrom:'chr2',origin:1000,length:20,level:'genome'}));
test('actual highlight atlas wheel classifies trackpad pan before requesting source navigation and opens only on pinch',async()=>{
 await mountedHighlight(async f=>{const gate=f.holdNavigation();await f.pointer('pointerdown',0,5.05);await f.pointer('pointermove',0,3.05);const before=f.view;await f.wheel(-120);await f.render();assert.equal(f.view,before);assert.doesNotMatch(f.status(),/Waiting for|Navigation/);assert.equal(f.requests.length,0);await f.wheel(-120,{ctrlKey:true});await f.render();await f.pointer('pointerup',0,3.05);assert.match(f.status(),/Waiting for chr2/);assert.equal(f.requests.length,0);await f.escape();gate.resolve();await f.render();assert.equal(f.requests.length,0);},{genome:'hg38',chrom:'chr1',sceneChrom:'chr2',origin:1000,length:20,level:'genome',navigationProfile:'trackpad'});
});

test('actual highlight atlas leaves browser-owned Ctrl-wheel native under Mouse profile',async()=>{
 await mountedHighlight(async f=>{await f.pointer('pointerdown',0,5.05);await f.pointer('pointermove',0,3.05);const before=f.view;await f.wheel(-120,{ctrlKey:true});await f.render();assert.equal(f.view,before);assert.doesNotMatch(f.status(),/Waiting for|Navigation/);assert.equal(f.requests.length,0);await f.escape();},{genome:'hg38',chrom:'chr1',sceneChrom:'chr2',origin:1000,length:20,level:'genome'});
});
import {Vector2,Vector3,Plane,Raycaster} from 'three';
import {sequenceDragPlaneNormal} from '../src/scene-targets.js';
for(const position of [[-12,10,21],[21,21,0]])test('actual captured ordinary selection right-pan shares literal ray-plane camera compensation at '+position.join(','),async()=>{
 await mountedHighlight(async f=>{f.camera.position.set(...position);f.camera.lookAt(0,0,0);f.camera.updateMatrixWorld();const original=f.camera.position.clone(),normal=sequenceDragPlaneNormal(f.camera.getWorldDirection(new Vector3()).toArray()),plane=new Plane(new Vector3(...normal),0),ray=new Raycaster(),point=y=>{ray.setFromCamera(new Vector2(0,-y/800*2+1),f.camera);return ray.ray.intersectPlane(plane,new Vector3());},expected=point(400).sub(point(370)),genomic=expected.x*f.view.span/22;expected.x=0;
 await f.pointerClient('pointerdown',{clientX:500,clientY:400});assert.equal(f.captured,1);await f.pointerClient('pointermove',{clientX:500,clientY:370},{buttons:3});assert.equal(f.panEvents.length,1);assert.ok(Math.abs(f.panEvents[0]-genomic)<1e-10);assert.ok(f.camera.position.distanceTo(original.clone().add(expected))<1e-10);assert.ok(f.controls.current.target.distanceTo(expected)<1e-10);await f.escape();assert.equal(f.captured,0);assert.equal(f.requests.length,0);
 },{level:'sequence',interactionMode:'inspect',sequenceSurface:true});
});
