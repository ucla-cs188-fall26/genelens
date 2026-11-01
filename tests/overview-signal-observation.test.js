import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {nativeSignalScene} from './helpers/native-signal-scene-fixture.js';
import {initialState,applyAction} from '../shared/model.js';
import {projectOverviewTracks,readOriginalOverviewTrackOrigin} from '../shared/automatic-presentation.js';
import {api} from '../src/api.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {prepareSceneSignalObservation,readSceneSignalObservationSourceIdentity} from '../src/scene-signal-observation.js';
const rows=Array.from({length:512},(_,i)=>({id:'wide-'+i,start:1+i*18/512,end:1+i*18/512+.07+(i%3)*.01,value:Math.sin(i*1.7)*(1+i%11)}));
test('actual wide sequence overview metadata clone preserves observed native signal through original staged replacement',()=>nativeSignalScene(async f=>{
 const state=applyAction(initialState(),{id:'reference-load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT'.repeat(30),source:'UCSC',tracks:[{...f.nativeTrack,features:rows}]}}),raw={id:f.workspace.id,owner:'A',members:[{id:'A'}],revision:1,initial:state,state,events:[]},text=JSON.stringify(raw),prior=globalThis.fetch;let cap;
 try{cap=await f.owner.beginRead({workspaceId:raw.id,isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const work=await api('/workspaces/'+raw.id,undefined,{workspacePublication:cap}),accept=f.owner.prepareAccept(work);f.workRef.current=work;assert.equal(accept.commit(),true);f.owner.finishRead(cap);cap=null;globalThis.fetch=prior;
 const s=work.state,mapping={workspaceId:work.id,genome:s.genome,chrom:s.chrom,start:s.start,sequence:s.sequence,sequenceRevisionId:s.sequenceRevision?.id,reference:s.reference,strand:'+',historyIndex:null,draftPending:false,browsingReference:false},options={workspace:work,scope:f.scope,readWorkspace:()=>f.workRef.current,readMapping:()=>mapping,isCurrent:()=>f.workRef.current===work},view={...f.props.view,center:10,span:100002,geneView:false},data={...s,tracks:s.tracks};let admitted=0;
 const prepare=(track,output,opts)=>prepareSceneSignalObservation(track,output,{...options,...opts}).then(token=>{if(token)admitted++;return token;});prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping});
 await f.render({state:s,data,view,prepareSignalObservation:prepare});await f.scheduler.drain();for(let n=0;n<200&&!admitted;n++)await act(async()=>new Promise(resolve=>setImmediate(resolve)));assert.ok(admitted);assert.ok(f.meshes().some(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0));
 // These SIMULATED overview fields only activate the original metadata adapter;
 // no overview gene/coverage data fund or certify this genuine native signal.
 const matchingOverview={genome:'hg38',chrom:'chr1',size:1000000,genes:[],bins:[],track:{label:'SIMULATED chromosome annotation'}};
 const projected=projectOverviewTracks(data,{wideTrackView:view.span>100000,matchingOverview,state:s}),clone=projected.tracks.find(t=>t.id==='signal');assert.notEqual(clone,s.tracks[0]);assert.equal(clone.features,s.tracks[0].features);assert.equal(clone.kind,s.tracks[0].kind);assert.equal(clone.type,s.tracks[0].type);assert.equal(clone.scaleLock,s.tracks[0].scaleLock);assert.match(clone.label,/loaded interval only/);
 await f.render({data:projected});assert.ok(f.scheduler.size,'actual metadata-only source arrival schedules original staged work');const pending=f.meshes().filter(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0).length;await f.scheduler.drain();assert.ok(f.meshes().some(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0),'same actual original data returns after work');assert.ok(pending>0,'same paid native source must not blank merely because original overview producer labels its loaded interval');
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=prior;}
},{rows}));

test('only original metadata producer receipts preserve exact source features and mathematical style identity',()=>{
 const features=Object.freeze([Object.freeze({start:0,end:1,value:.5})]),track={id:'s',kind:'conservation',type:'bigWig',features,scaleLock:Object.freeze([-1,1]),units:'SIMULATED'},data={tracks:[track],start:0,end:10},options={wideTrackView:true,matchingOverview:{genes:[],bins:[]},state:{end:10}},output=projectOverviewTracks(data,options).tracks.find(t=>t.id==='s');
 assert.equal(readOriginalOverviewTrackOrigin(output),track);assert.equal(readOriginalOverviewTrackOrigin({...output}),null);assert.equal(output.features,features);assert.ok(Object.isFrozen(output));track.scaleLock=Object.freeze([-2,2]);assert.equal(readOriginalOverviewTrackOrigin(output),null,'changed actual scale cannot reuse old receipt');
});
test('metadata receipt writing preserves original accessor read behavior and refuses accessor source identity without evaluating it again',()=>{
 let kinds=0,types=0,features=0;const track={id:'s',get kind(){kinds++;return 'conservation';},get type(){types++;return 'bigWig';},get features(){features++;return [];}};const output=projectOverviewTracks({tracks:[track],start:0,end:10},{wideTrackView:true,matchingOverview:{genes:[],bins:[]},state:{end:10}}).tracks.find(t=>t.id==='s');assert.equal(kinds,2);assert.equal(types,1);assert.equal(features,1);assert.equal(readOriginalOverviewTrackOrigin(output),null);assert.equal(kinds,2);assert.equal(types,1);assert.equal(features,1);
});
