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
test('diagnostic RED: local hg38 signal without row anchors must not appear on another chromosome',()=>nativeSignalScene(async f=>{
 const state=applyAction(initialState(),{id:'reference-load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT'.repeat(30),source:'UCSC',tracks:[{...f.nativeTrack,features:rows}]}}),raw={id:f.workspace.id,owner:'A',members:[{id:'A'}],revision:1,initial:state,state,events:[]},text=JSON.stringify(raw),prior=globalThis.fetch;let cap;
 try{cap=await f.owner.beginRead({workspaceId:raw.id,isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const work=await api('/workspaces/'+raw.id,undefined,{workspacePublication:cap}),accept=f.owner.prepareAccept(work);f.workRef.current=work;assert.equal(accept.commit(),true);f.owner.finishRead(cap);cap=null;globalThis.fetch=prior;
 const s=work.state,view={...f.props.view,center:10,span:20};let localEvidence;
 const canvas={width:20,height:20},hookRoot=createRoot(canvas);
 function Probe(){localEvidence=useEvidenceTracks(s,{genome:'hg38',chrom:'chr2',size:1000000},view,true,work.id);return null;}
 await hookRoot.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 try{await act(async()=>hookRoot.render(React.createElement(Probe)));for(let n=0;n<30&&!localEvidence?.tracks.some(t=>t.id==='signal'&&t.features.length===rows.length);n++)await act(async()=>new Promise(resolve=>setTimeout(resolve,10)));
 assert.equal(s.chrom,'chr1');assert.equal(s.tracks[0].source,'SIMULATED original fixture');assert.ok(s.tracks[0].features.every(row=>!row.anchor));
 const foreign=localEvidence.tracks.find(track=>track.id==='signal');assert.ok(foreign,'saved enabled intent remains discoverable');
 assert.equal(foreign.features.length,0,'native working chr1 signal rows without independent contig anchors must not become chr2 reference observations');
 }finally{await act(async()=>hookRoot.unmount());}
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=prior;}
},{rows}));
