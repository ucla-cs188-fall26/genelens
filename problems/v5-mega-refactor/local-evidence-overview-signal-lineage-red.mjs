import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceTracks} from '../../src/useEvidenceTracks.js';
import {nativeSignalScene} from '../../tests/helpers/native-signal-scene-fixture.js';
import {initialState,applyAction} from '../../shared/model.js';
import {projectOverviewTracks} from '../../shared/automatic-presentation.js';
import {api} from '../../src/api.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../../server/workspace-json-publication.js';
import {prepareSceneSignalObservation,readSceneSignalObservationSourceIdentity} from '../../src/scene-signal-observation.js';
const rows=Array.from({length:512},(_,i)=>({id:'wide-'+i,start:1+i*18/512,end:1+i*18/512+.07+(i%3)*.01,value:Math.sin(i*1.7)*(1+i%11)}));
test('diagnostic RED: actual hg38 local evidence producer loses native signal lineage before overview adapter',()=>nativeSignalScene(async f=>{
 const state=applyAction(initialState(),{id:'reference-load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT'.repeat(30),source:'UCSC',tracks:[{...f.nativeTrack,features:rows}]}}),raw={id:f.workspace.id,owner:'A',members:[{id:'A'}],revision:1,initial:state,state,events:[]},text=JSON.stringify(raw),prior=globalThis.fetch;let cap;
 try{cap=await f.owner.beginRead({workspaceId:raw.id,isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const work=await api('/workspaces/'+raw.id,undefined,{workspacePublication:cap}),accept=f.owner.prepareAccept(work);f.workRef.current=work;assert.equal(accept.commit(),true);f.owner.finishRead(cap);cap=null;globalThis.fetch=prior;
 const s=work.state,mapping={workspaceId:work.id,genome:s.genome,chrom:s.chrom,start:s.start,sequence:s.sequence,sequenceRevisionId:s.sequenceRevision?.id,reference:s.reference,strand:'+',historyIndex:null,draftPending:false,browsingReference:false},options={workspace:work,scope:f.scope,readWorkspace:()=>f.workRef.current,readMapping:()=>mapping,isCurrent:()=>f.workRef.current===work},view={...f.props.view,center:10,span:100002,geneView:false},data={...s,tracks:s.tracks};let admitted=0;
 const prepare=(track,output,opts)=>prepareSceneSignalObservation(track,output,{...options,...opts}).then(token=>{if(token)admitted++;return token;});prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping});
 await f.render({state:s,data,view,prepareSignalObservation:prepare});await f.scheduler.drain();for(let n=0;n<200&&!admitted;n++)await act(async()=>new Promise(resolve=>setImmediate(resolve)));assert.ok(admitted);assert.ok(f.meshes().some(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0));
 // These SIMULATED overview fields only activate the original metadata adapter;
 // no overview gene/coverage data fund or certify this genuine native signal.
 const matchingOverview={genome:'hg38',chrom:'chr1',size:1000000,genes:[],bins:[],track:{label:'SIMULATED chromosome annotation'}};
 let localEvidence;const canvas={width:20,height:20},hookRoot=createRoot(canvas);
 function LocalEvidenceProbe(){localEvidence=useEvidenceTracks(s,{genome:s.genome,chrom:s.chrom,size:1000000},view,true,work.id);return null;}
 await hookRoot.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 try{await act(async()=>hookRoot.render(React.createElement(LocalEvidenceProbe)));for(let n=0;n<30&&!localEvidence?.tracks.some(t=>t.id==='signal'&&t.features.length===rows.length);n++)await act(async()=>new Promise(resolve=>setTimeout(resolve,10)));
 const local=localEvidence.tracks.find(t=>t.id==='signal');assert.ok(local);assert.equal(local.features.length,rows.length);assert.notEqual(local,s.tracks[0]);assert.notEqual(local.features,s.tracks[0].features,'original local filter creates another array even when every row overlaps');
 const projected=projectOverviewTracks({...data,tracks:localEvidence.tracks},{wideTrackView:view.span>100000,matchingOverview,state:s}),clone=projected.tracks.find(t=>t.id==='signal');assert.notEqual(clone,s.tracks[0]);assert.equal(clone.features,local.features);assert.equal(clone.kind,s.tracks[0].kind);assert.equal(clone.type,s.tracks[0].type);assert.equal(clone.scaleLock,s.tracks[0].scaleLock);assert.match(clone.label,/loaded interval only/);
 await f.render({data:projected});assert.ok(f.scheduler.size,'actual metadata-only source arrival schedules original staged work');const pending=f.meshes().filter(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0).length;await f.scheduler.drain();assert.ok(f.meshes().some(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0),'same actual original data returns after work');assert.ok(pending>0,'same native hg38 source through actual local evidence and overview producers must retain observed bars');
 }finally{await act(async()=>hookRoot.unmount());}
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=prior;}
},{rows}));
