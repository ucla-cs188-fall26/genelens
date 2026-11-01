import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readOriginalLocalEvidenceTrackOrigin,readOriginalLocalEvidenceDesiredSource,useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {nativeSignalScene} from './helpers/native-signal-scene-fixture.js';
import {initialState,applyAction} from '../shared/model.js';
import {projectOverviewTracks} from '../shared/automatic-presentation.js';
import {api} from '../src/api.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {prepareSceneSignalObservation,readSceneSignalObservationSourceIdentity} from '../src/scene-signal-observation.js';
const rows=Array.from({length:512},(_,i)=>({id:'wide-'+i,start:1+i*18/512,end:1+i*18/512+.07+(i%3)*.01,value:Math.sin(i*1.7)*(1+i%11)}));
test('actual local filter and overview producer preserve paid native observations with per-source revocation',()=>nativeSignalScene(async f=>{
 const state=applyAction(initialState(),{id:'reference-load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT'.repeat(30),source:'UCSC',tracks:[{...f.nativeTrack,features:rows}]}}),raw={id:f.workspace.id,owner:'A',members:[{id:'A'}],revision:1,initial:state,state,events:[]},text=JSON.stringify(raw),prior=globalThis.fetch;let cap;
 try{cap=await f.owner.beginRead({workspaceId:raw.id,isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const work=await api('/workspaces/'+raw.id,undefined,{workspacePublication:cap}),accept=f.owner.prepareAccept(work);f.workRef.current=work;assert.equal(accept.commit(),true);f.owner.finishRead(cap);cap=null;globalThis.fetch=prior;
 const s=work.state,mapping={workspaceId:work.id,genome:s.genome,chrom:s.chrom,start:s.start,sequence:s.sequence,sequenceRevisionId:s.sequenceRevision?.id,reference:s.reference,strand:'+',historyIndex:null,draftPending:false,browsingReference:false},options={workspace:work,scope:f.scope,readWorkspace:()=>f.workRef.current,readMapping:()=>mapping,isCurrent:()=>f.workRef.current===work},view={...f.props.view,center:10,span:100002,geneView:false},data={...s,tracks:s.tracks};let admitted=0;
 const prepare=(track,output,opts)=>prepareSceneSignalObservation(track,output,{...options,...opts}).then(token=>{if(token)admitted++;return token;});prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping});
 await f.render({state:s,data,view,prepareSignalObservation:prepare});await f.scheduler.drain();for(let n=0;n<200&&!admitted;n++)await act(async()=>new Promise(resolve=>setImmediate(resolve)));assert.ok(admitted);assert.ok(f.meshes().some(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0));
 // These SIMULATED overview fields only activate the original metadata adapter;
 // no overview gene/coverage data fund or certify this genuine native signal.
 const matchingOverview={genome:'hg38',chrom:'chr1',size:1000000,genes:[],bins:[],track:{label:'SIMULATED chromosome annotation'}};
 let localEvidence,probeState=s,probeView=view,probeChrom=s.chrom,probeEnabled=true;const canvas={width:20,height:20},hookRoot=createRoot(canvas);
 function LocalEvidenceProbe(){localEvidence=useEvidenceTracks(probeState,{genome:s.genome,chrom:probeChrom,size:1000000},probeView,probeEnabled,work.id);return null;}
 await hookRoot.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 try{await act(async()=>hookRoot.render(React.createElement(LocalEvidenceProbe)));const waiting=localEvidence.tracks.find(t=>t.id==='signal');assert.ok(waiting);assert.equal(readOriginalLocalEvidenceTrackOrigin(waiting,{workspace:work,mapping}),null,'waiting empty wrapper is never numeric source proof');assert.equal(readOriginalLocalEvidenceDesiredSource(waiting,{workspace:work,mapping})?.track,s.tracks[0],'actual waiting producer exposes desired native identity only');for(let n=0;n<30&&!localEvidence?.tracks.some(t=>t.id==='signal'&&t.features.length===rows.length);n++)await act(async()=>new Promise(resolve=>setTimeout(resolve,10)));
 const local=localEvidence.tracks.find(t=>t.id==='signal');assert.ok(local);assert.equal(local.features.length,rows.length);assert.notEqual(local,s.tracks[0]);assert.notEqual(local.features,s.tracks[0].features,'original local filter creates another array even when every row overlaps');
 const projected=projectOverviewTracks({...data,tracks:localEvidence.tracks},{wideTrackView:view.span>100000,matchingOverview,state:s}),clone=projected.tracks.find(t=>t.id==='signal');assert.notEqual(clone,s.tracks[0]);assert.equal(clone.features,local.features);assert.equal(clone.kind,s.tracks[0].kind);assert.equal(clone.type,s.tracks[0].type);assert.equal(clone.scaleLock,s.tracks[0].scaleLock);assert.match(clone.label,/loaded interval only/);
 await f.render({data:projected});assert.ok(f.scheduler.size,'actual metadata-only source arrival schedules original staged work');const pending=f.meshes().filter(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0).length;await f.scheduler.drain();assert.ok(f.meshes().some(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0),'same actual original data returns after work');assert.ok(pending>0,'same native hg38 source through actual local evidence and overview producers must retain observed bars');
 const origin=readOriginalLocalEvidenceTrackOrigin(local,{workspace:work,mapping});assert.equal(origin?.track,s.tracks[0]);assert.equal(readOriginalLocalEvidenceTrackOrigin({...local},{workspace:work,mapping}),null,'caller wrapper cannot mint filter lineage');
 let revoked=0;const unsubscribe=origin.subscribe(()=>{if(!origin.isCurrent(work))revoked++;});
 const renderProbe=async()=>act(async()=>hookRoot.render(React.createElement(LocalEvidenceProbe)));
 const unrelated=Object.freeze({id:'unrelated',kind:'custom',source:'SIMULATED unrelated',features:Object.freeze([])});
 probeState={...s,tracks:Object.freeze([...s.tracks,unrelated])};await renderProbe();assert.equal(origin.isCurrent(work),true,'unrelated source arrival does not revoke unchanged A');assert.equal(revoked,0);
 probeState=s;probeView={...view,center:5,span:4};await renderProbe();for(let n=0;n<30&&!localEvidence.tracks.some(t=>t.id==='signal'&&t.features.length>0&&t.features.length<rows.length);n++)await act(async()=>new Promise(resolve=>setTimeout(resolve,10)));
 const partial=localEvidence.tracks.find(t=>t.id==='signal');assert.ok(partial.features.length>0&&partial.features.length<rows.length,'actual original filter genuinely selects partial rows');assert.ok(partial.features.every(row=>row.end>3&&row.start<7));assert.equal(readOriginalLocalEvidenceTrackOrigin(partial,{workspace:work,mapping})?.track,s.tracks[0],'partial array retains actual original saved-track lineage');assert.equal(origin.isCurrent(work),true,'viewport alone does not revoke biological source');
 probeState={...s,overlays:{...s.overlays,signal:false}};await renderProbe();assert.equal(origin.isCurrent(work),false,'actual local hide invalidates source even while native parent remains');assert.ok(revoked>0);unsubscribe();
 probeState={...s,tracks:Object.freeze([])};await renderProbe();assert.equal(origin.isCurrent(work),false,'actual source removal denies');
 probeState={...s,trackIntents:Object.freeze([unrelated])};await renderProbe();assert.equal(origin.isCurrent(work),false,'effective intent removal denies even if saved source remains');
 probeState={...s,tracks:Object.freeze([Object.freeze({...s.tracks[0],scaleLock:Object.freeze([-100,100])})])};await renderProbe();assert.equal(origin.isCurrent(work),false,'actual saved source/style replacement denies');
 probeState=s;probeChrom='chr2';await renderProbe();assert.equal(origin.isCurrent(work),false,'foreign locus denies original source');
 probeChrom=s.chrom;probeEnabled=false;await renderProbe();assert.equal(origin.isCurrent(work),false,'disabled hook denies');

 }finally{await act(async()=>hookRoot.unmount());}
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=prior;}
},{rows}));

test('local document chromosome fallback excludes foreign unanchored rows but preserves explicit contig anchors',()=>nativeSignalScene(async f=>{
 const state=applyAction(initialState(),{id:'reference-load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT'.repeat(30),source:'UCSC',tracks:[{...f.nativeTrack,features:[...rows,{id:'explicit-chr2',start:1,end:2,value:3,anchor:{contig:'chr2'}}]}]}}),raw={id:f.workspace.id,owner:'A',members:[{id:'A'}],revision:1,initial:state,state,events:[]},text=JSON.stringify(raw),prior=globalThis.fetch;let cap;
 try{cap=await f.owner.beginRead({workspaceId:raw.id,isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const work=await api('/workspaces/'+raw.id,undefined,{workspacePublication:cap}),accept=f.owner.prepareAccept(work);f.workRef.current=work;assert.equal(accept.commit(),true);f.owner.finishRead(cap);cap=null;globalThis.fetch=prior;
 const s=work.state,view={...f.props.view,center:10,span:20};let localEvidence;
 const canvas={width:20,height:20},hookRoot=createRoot(canvas);
 function Probe(){localEvidence=useEvidenceTracks(s,{genome:'hg38',chrom:'chr2',size:1000000},view,true,work.id);return null;}
 await hookRoot.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 try{await act(async()=>hookRoot.render(React.createElement(Probe)));for(let n=0;n<30&&!localEvidence?.tracks.some(t=>t.id==='signal'&&t.features.length===rows.length);n++)await act(async()=>new Promise(resolve=>setTimeout(resolve,10)));
 assert.equal(s.chrom,'chr1');assert.equal(s.tracks[0].source,'SIMULATED original fixture');assert.equal(s.tracks[0].features.filter(row=>!row.anchor).length,rows.length);
 const foreign=localEvidence.tracks.find(track=>track.id==='signal');assert.ok(foreign,'saved enabled intent remains discoverable');
 assert.equal(foreign.features.length,1,'only independently contig-qualified rows can appear beyond the document chromosome');
 assert.equal(foreign.features[0].id,'explicit-chr2');assert.equal(readOriginalLocalEvidenceTrackOrigin(foreign,{workspace:work,mapping:{genome:'hg38',chrom:'chr2'}}),null,'explicit foreign row display is not native working-source observation authority');
 }finally{await act(async()=>hookRoot.unmount());}
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=prior;}
},{rows}));

test('actual local intent-only scale is normalized by its producer and retained roles revoke on scale edits',()=>nativeSignalScene(async f=>{
 const state=applyAction(initialState(),{id:'reference-load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT'.repeat(30),source:'UCSC',tracks:[{...f.nativeTrack,features:rows}]}});state.trackIntents=[{...state.tracks[0],features:[],scaleLock:[-100,100],units:'SIMULATED scalar'}];const raw={id:f.workspace.id,owner:'A',members:[{id:'A'}],revision:1,initial:state,state,events:[]},text=JSON.stringify(raw),prior=globalThis.fetch;let cap;
 try{cap=await f.owner.beginRead({workspaceId:raw.id,isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const work=await api('/workspaces/'+raw.id,undefined,{workspacePublication:cap}),accept=f.owner.prepareAccept(work);f.workRef.current=work;assert.equal(accept.commit(),true);f.owner.finishRead(cap);cap=null;globalThis.fetch=prior;
 const s=work.state;let probeState=s;const view={...f.props.view,center:10,span:20};let localEvidence;
 const canvas={width:20,height:20},hookRoot=createRoot(canvas);
 function Probe(){localEvidence=useEvidenceTracks(probeState,{genome:'hg38',chrom:'chr1',size:1000000},view,true,work.id);return null;}
 await hookRoot.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 try{await act(async()=>hookRoot.render(React.createElement(Probe)));for(let n=0;n<30&&!localEvidence?.tracks.some(t=>t.id==='signal'&&t.features.length===rows.length);n++)await act(async()=>new Promise(resolve=>setTimeout(resolve,10)));

 const track=localEvidence.tracks.find(t=>t.id==='signal'),mapping={genome:'hg38',chrom:'chr1',browsingReference:false};assert.equal(track.features.length,rows.length);assert.equal(track.scaleLock,s.trackIntents[0].scaleLock,'original JSON intent clone normalizes only its own two-scalar scale identity');
 const origin=readOriginalLocalEvidenceTrackOrigin(track,{workspace:work,mapping});assert.equal(origin?.track,s.tracks[0]);assert.equal(readOriginalLocalEvidenceDesiredSource({...track},{workspace:work,mapping}),null,'caller copies never inherit desired identity');
 let invalidated=0;const stop=origin.subscribe(()=>{if(!origin.isCurrent(work))invalidated++;});probeState={...s,trackIntents:Object.freeze([Object.freeze({...s.trackIntents[0],scaleLock:Object.freeze([-200,200])})])};await act(async()=>hookRoot.render(React.createElement(Probe)));assert.equal(origin.isCurrent(work),false,'intent-only scale edit invalidates independently of unchanged native source pointer');assert.ok(invalidated);stop();
 }finally{await act(async()=>hookRoot.unmount());}
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=prior;}
},{rows}));
