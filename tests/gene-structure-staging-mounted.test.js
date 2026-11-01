import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {createRequire} from 'node:module';
import {mountedSceneEvidence} from './helpers/staged-scene-fixture.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {transcriptContextModels} from '../shared/transcript-context.js';
const THREE=createRequire(import.meta.url)('three');
const mountedGene=run=>mountedSceneEvidence(run,{renderer:'GeneStructure'});
const event=mesh=>({instanceId:0,object:mesh,intersections:[{object:mesh,instanceId:0}],point:new THREE.Vector3(1,2,3),ctrlKey:true,stopPropagation(){}});

test('actual GeneStructure fixture retains original current evidence and reference context independently of staging',()=>mountedGene(async f=>{
 await f.scheduler.drain();assert.match(f.text(),/Reference gene annotations/);const mesh=f.meshes().find(mesh=>mesh.userData.trackId==='A');assert.ok(mesh);const hits=[];mesh.raycast(f.instanceRayFor(mesh),hits);assert.ok(hits.length);mesh.__r3f.handlers.onClick(event(mesh));assert.equal(f.selected.length,1);assert.equal(f.selected[0][0].id,'a');assert.equal(f.selected[0][0].name,'Original A');assert.equal(f.selected[0][1].zoom,true);assert.deepEqual(f.selected[0][1].world,[1,2,3]);
}));

test('actual GeneStructure defers non-gene evidence to owned scheduled work without initial interactive marks',()=>mountedGene(async f=>{
 assert.equal(f.meshes().length,0,'cold current layer must stage rather than synchronously project');assert.equal(f.scheduler.size,3,'shared scheduler owns one catalogue, one parts/membership and one evidence continuation');await f.scheduler.drain();assert.ok(f.meshes().some(mesh=>mesh.userData.trackId==='A'));assert.equal(f.scheduler.size,0);
}));

test('actual GeneStructure retains ready source while independently staging newly arrived evidence',()=>mountedGene(async f=>{
 await f.scheduler.drain();const ready=f.meshes().find(mesh=>mesh.userData.trackId==='A');assert.ok(ready);const b={id:'B',kind:'custom',features:Array.from({length:4096},(_,index)=>({id:'b'+index,name:'B'+index,start:index%30,end:index%30+1}))};
 await f.render({data:{...f.props.data,tracks:[f.a,b]}});assert.equal(f.meshes().find(mesh=>mesh.userData.trackId==='A'),ready,'unchanged ready source must not flash or restart');assert.equal(f.meshes().some(mesh=>mesh.userData.trackId==='B'),false,'unfinished source has no interactive partial marks');assert.equal(f.scheduler.size,1);await f.scheduler.drain();assert.ok(f.meshes().some(mesh=>mesh.userData.trackId==='B'));
}));

test('actual GeneStructure viewport retirement rejects captured old callbacks while a reused mesh gets fresh projection',()=>mountedGene(async f=>{
 await f.scheduler.drain();const old=f.meshes()[0],click=old.__r3f.handlers.onClick,oldRaycast=old.raycast,ray=f.instanceRayFor(old);const before=[];old.raycast(ray,before);assert.ok(before.length);
 await f.render({view:{...f.props.view,center:19}});click(event(old));const stale=[];oldRaycast.call(old,ray,stale);assert.equal(f.selected.length,0);assert.equal(stale.length,0,'captured retired viewport raycast cannot occlude fresh picking');const current=f.meshes()[0];assert.equal(current,old,'complete same-source admission keeps its allocated mesh');assert.notEqual(current.raycast,oldRaycast,'retained mesh installs a fresh viewport raycast');const hits=[];current.raycast(f.instanceRayFor(current),hits);assert.ok(hits.length,'new viewport raycast can pick current geometry');await f.scheduler.drain();current.__r3f.handlers.onClick(event(current));assert.equal(f.selected.length,1);
}));

test('actual GeneStructure actor/history ABA and unmount retire pending work and old source controls',()=>mountedGene(async f=>{
 await f.scheduler.drain();const old=f.meshes()[0],click=old.__r3f.handlers.onClick;await f.render({userId:'B'});assert.equal(f.meshes().length,0);await f.scheduler.drain();await f.render({userId:'A',historyIndex:3,isLive:false});await f.scheduler.drain();await f.render({historyIndex:null,isLive:true});click(event(old));assert.equal(f.selected.length,0);await f.close();assert.equal(f.scheduler.size,0);assert.ok(f.roots.every(root=>root.closed));
}));

test('actual GeneStructure staged evidence preserves independent original scientific payload gate',()=>mountedGene(async f=>{
 let live=true;const listeners=new Set(),scientific={isCurrent:()=>live,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}},details={unknown:'ORIGINAL'};
 const track={...f.a,[AUTOMATIC_PRESENTATION_GATE]:scientific,features:[{...f.a.features[0],details}]};await f.render({data:{...f.props.data,tracks:[track]}});await f.scheduler.drain();const mesh=f.meshes()[0];assert.ok(mesh);const click=mesh.__r3f.handlers.onClick;click(event(mesh));assert.equal(f.selected[0][0][AUTOMATIC_PRESENTATION_GATE],scientific);assert.equal(f.selected[0][0].details,details);
 await act(async()=>{live=false;for(const listener of [...listeners])listener();});click(event(mesh));assert.equal(f.selected.length,1);await f.close();assert.equal(listeners.size,0);
}));

test('actual GeneStructure transcript geometry also refuses a retired scientific source rather than gating evidence lanes only',()=>mountedGene(async f=>{
 let live=true;const listeners=new Set(),scientific={isCurrent:()=>live,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
 const gene={id:'TX',name:'TX',start:5,end:12,strand:'+',details:{transcriptModel:{id:'TX',status:'noncoding',strand:'+',exons:[{start:5,end:12}]}}};await f.render({data:{...f.props.data,tracks:[{id:'gene-source',kind:'genes',source:'SIMULATED',sourceVersion:'v1',[AUTOMATIC_PRESENTATION_GATE]:scientific,features:[gene]}]}});await f.scheduler.drain();const mesh=f.transcriptMeshes()[0];assert.ok(mesh,'actual transcript geometry mounted');const click=mesh.__r3f.handlers.onClick;click(event(mesh));assert.equal(f.selected.length,1);
 await act(async()=>{live=false;for(const listener of [...listeners])listener();});click(event(mesh));assert.equal(f.selected.length,1,'old transcript source cannot borrow current view authority');
}));

test('actual GeneStructure rechecks original model identity after a reentrant inspection predicate',()=>mountedGene(async f=>{
 let armed=false;const metadata={id:'TX',status:'noncoding',strand:'+',exons:[{start:5,end:12}]},gene={id:'TX',name:'TX',start:5,end:12,strand:'+',details:{transcriptModel:metadata}};
 await f.render({canInspectTranscript:()=>{if(armed)metadata.id='changed-during-permission';return true;},data:{...f.props.data,tracks:[{id:'gene-source',kind:'genes',source:'SIMULATED',sourceVersion:'v1',features:[gene]}]}});await f.scheduler.drain();const mesh=f.transcriptMeshes()[0];assert.ok(mesh);mesh.__r3f.handlers.onClick(event(mesh));assert.equal(f.selected.length,1);
 armed=true;mesh.__r3f.handlers.onClick(event(mesh));assert.equal(f.selected.length,1,'permission callback cannot rebrand the original model during admission');
}));

test('actual GeneStructure reflects committed inspection permission changes without leaving a visible dead target',()=>mountedGene(async f=>{
 const gene={id:'TX',name:'TX',start:5,end:12,strand:'+',details:{transcriptModel:{id:'TX',status:'noncoding',strand:'+',exons:[{start:5,end:12}]}}};await f.render({canInspectTranscript:()=>true,data:{...f.props.data,tracks:[{id:'genes',kind:'genes',source:'SIMULATED',sourceVersion:'v1',features:[gene]}]}});await f.scheduler.drain();const mesh=f.transcriptMeshes()[0];assert.ok(mesh);assert.equal(mesh.visible,true);
 await f.render({canInspectTranscript:()=>false});assert.equal(mesh.visible,false,'current permission revocation must notify physical gate subscribers');mesh.__r3f.handlers.onClick(event(mesh));assert.equal(f.selected.length,0);
 await f.render({canInspectTranscript:()=>true});assert.equal(mesh.visible,true);mesh.__r3f.handlers.onClick(event(mesh));assert.equal(f.selected.length,1);
}));

test('actual canonical producer replacement retires fixed sourceRecordKey gene geometry and version callbacks without scientific gate',()=>mountedGene(async f=>{
 const first={id:'genes',kind:'genes',source:'SIMULATED',sourceVersion:'v1',features:[{id:'TX',sourceRecordKey:'fixed-original-key',name:'TX',sourceVersion:'v1',start:5,end:12,strand:'+',details:{transcriptModel:{id:'TX',status:'noncoding',strand:'+',cdsSegments:[],exons:[{start:5,end:12}]}}}]};
 const options={min:0,max:36},models=transcriptContextModels([first],options);await f.render({data:{...f.props.data,tracks:[first]},transcriptModels:models});await f.scheduler.drain();const old=f.transcriptMeshes()[0];assert.ok(old);const click=old.__r3f.handlers.onClick,raycast=old.raycast,ray=f.instanceRayFor(old);click(event(old));assert.equal(f.selected.length,1);
 const next=structuredClone(first);next.sourceVersion='v2';next.features[0].sourceVersion='v2';next.features[0].details.transcriptModel.exons[0].end=11;const replacement=transcriptContextModels([next],options);assert.notEqual(replacement,models);assert.notEqual(replacement[0],models[0]);assert.equal(replacement[0].sourceRecordKey,models[0].sourceRecordKey);assert.equal(models[0].details.transcriptModel.exons[0].end,12,'published old graph remains unchanged');
 await f.render({data:{...f.props.data,tracks:[next]},transcriptModels:replacement});click(event(old));assert.equal(f.selected.length,1);const stale=[];raycast.call(old,ray,stale);assert.equal(stale.length,0,'captured original raycast cannot borrow a new model epoch');await f.scheduler.drain();const current=f.transcriptMeshes()[0];assert.ok(current);current.__r3f.handlers.onClick(event(current));assert.equal(f.selected.length,2);assert.equal(f.selected[1][0].end,11);assert.equal(f.selected[1][0].details.source.version,'v2','original geometry payload records source version inside details.source');
}));

test('actual GeneStructure stages canonical membership instead of spreading or indexing the full model list during render',()=>mountedGene(async f=>{
 const track={id:'gene-source',kind:'genes',source:'SIMULATED',sourceVersion:'v1',features:[{id:'TX',name:'TX',start:5,end:12,strand:'+',details:{transcriptModel:{id:'TX',status:'noncoding',strand:'+',exons:[{start:5,end:12}]}}}]},models=transcriptContextModels([track],{min:0,max:36});let iterations=0;
 // Declared loop instrumentation, with unchanged original iteration output.
 Object.defineProperty(models,Symbol.iterator,{value:function*(){iterations++;yield*Array.prototype.values.call(this);}});
 await f.render({data:{...f.props.data,tracks:[track]},transcriptModels:models});assert.equal(iterations,0,'actual GeneStructure must not copy/index every canonical model in render');
 await f.scheduler.drain();assert.ok(iterations>0,'all canonical membership is prepared in scheduled work');const current=f.transcriptMeshes()[0];assert.ok(current);current.__r3f.handlers.onClick(event(current));assert.equal(f.selected.length,1);
}));

test('actual GeneStructure consumes staged exon header and part geometry without duplicate selected parsing during render',()=>mountedGene(async f=>{
 let insideWork=false,outsideExons=0,outsideParts=0;const exonArray=[{start:5,end:12}],metadata={id:'TX',status:'noncoding',strand:'+'},details={exonEnds:'12,',transcriptModel:metadata};
 Object.defineProperty(details,'exonStarts',{enumerable:true,get(){if(!insideWork)outsideExons++;return '5,';}});Object.defineProperty(metadata,'exons',{enumerable:true,get(){if(!insideWork)outsideParts++;return exonArray;}});
 const step=f.scheduler.step.bind(f.scheduler);f.scheduler.step=()=>{insideWork=true;try{step();}finally{insideWork=false;}};
 await f.render({data:{...f.props.data,tracks:[{id:'genes',kind:'genes',source:'SIMULATED',sourceVersion:'v1',features:[{id:'TX',name:'TX',start:5,end:12,strand:'+',details}]}]}});await f.scheduler.drain();
 assert.equal(outsideExons,0,'Gene header must consume exact scheduled exon count');assert.equal(outsideParts,0,'selected geometry must consume exact scheduled part records');assert.ok(f.transcriptMeshes().length);
}));
