import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readOriginalLocalEvidenceTrackOrigin,useEvidenceTracks} from '../../src/useEvidenceTracks.js';
import {nativeSignalScene} from '../../tests/helpers/native-signal-scene-fixture.js';
import {initialState,applyAction} from '../../shared/model.js';
import {projectEvidenceData,projectOverviewTracks} from '../../shared/automatic-presentation.js';
import {api} from '../../src/api.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER,ACTION_ACK_SHAPE_HEADER} from '../../server/workspace-json-publication.js';
import {prepareSceneSignalObservation,readSceneSignalObservationSourceIdentity} from '../../src/scene-signal-observation.js';
import {browsingState} from '../../shared/browsing.js';
import {createGovernedEvidenceResourceLedger} from '../../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../../shared/evidence-runtime-policy.js';
const rows=Array.from({length:4096},(_,i)=>({id:'wide-'+i,start:100090+i%20,end:100091+i%20+Math.floor(i/20)%3,value:(i%7===0?-1:1)*(1+(i*37)%997+i/100000)}));
test('diagnostic: exact budgeted TRACK producer through overview and compact VIEW native ACK',()=>nativeSignalScene(async f=>{
 let state=applyAction(initialState(),{id:'reference-load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:50000,sequence:'ACGT'.repeat(25000),source:'SIMULATED',tracks:[]}});state=applyAction(state,{type:'track',payload:{...f.nativeTrack,features:rows,scaleLock:[-1000,1000],units:'SIMULATED scalar observations',status:'ready',completeness:{complete:true,returned:rows.length}}});const raw={id:f.workspace.id,owner:'A',members:[{id:'A'}],revision:1,initial:state,state,events:[]},text=JSON.stringify(raw),prior=globalThis.fetch;let cap;
 try{cap=await f.owner.beginRead({workspaceId:raw.id,isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});let work=await api('/workspaces/'+raw.id,undefined,{workspacePublication:cap}),accept=f.owner.prepareAccept(work);f.workRef.current=work;assert.equal(accept.commit(),true);f.owner.finishRead(cap);cap=null;globalThis.fetch=prior;
 const s=work.state,mapping={workspaceId:work.id,genome:s.genome,chrom:s.chrom,start:s.start,sequence:s.sequence,sequenceRevisionId:s.sequenceRevision?.id,reference:s.reference,strand:'+',historyIndex:null,draftPending:false,browsingReference:false},options={workspace:work,scope:f.scope,readWorkspace:()=>f.workRef.current,readMapping:()=>mapping,isCurrent:()=>f.workRef.current===work},view={...f.props.view,center:100000,span:120000,geneView:false},data={...s,tracks:s.tracks};let admitted=0;
 const prepare=(track,output,opts)=>prepareSceneSignalObservation(track,output,{...options,...opts,workspace:f.workRef.current}).then(token=>{if(token)admitted++;return token;});prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping,workspace:f.workRef.current});
 // These SIMULATED overview fields only activate the original metadata adapter;
 // no overview gene/coverage data fund or certify this genuine native signal.
 const matchingOverview={genome:'hg38',chrom:'chr1',size:2000000,genes:[],bins:[],track:{label:'SIMULATED chromosome annotation'}};
 let localEvidence;const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),sessionToken={},ledger=createGovernedEvidenceResourceLedger({governor:f.governor,actorId:'A',sessionToken,isCurrent:()=>true,...policy.evidence}),resources={...policy.evidence,preparationSupport:true,ledger},acquisition={actorId:'A',sessionToken,isCurrent:()=>true,catalog:[],resources};const canvas={width:20,height:20},hookRoot=createRoot(canvas);
 function LocalEvidenceProbe(){localEvidence=useEvidenceTracks(work.state,{genome:s.genome,chrom:s.chrom,size:2000000},view,true,work.id,null,acquisition);return null;}
 await hookRoot.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 try{await act(async()=>hookRoot.render(React.createElement(LocalEvidenceProbe)));for(let n=0;n<30&&!localEvidence?.tracks.some(t=>t.id==='signal'&&t.features.length===rows.length);n++)await act(async()=>new Promise(resolve=>setTimeout(resolve,10)));
 const local=localEvidence.tracks.find(t=>t.id==='signal');assert.ok(local);assert.equal(local.features.length,rows.length);assert.notEqual(local,s.tracks[0]);assert.notEqual(local.features,s.tracks[0].features,'original local filter creates another array even when every row overlaps');

 const compose=overview=>{const displayed=browsingState(work.state),sourceData={...displayed,tracks:displayed.tracks},context={sourceData,state:displayed,historyIndex:null,draftPending:false,workspaceId:work.id,analyses:[],evidenceTracks:localEvidence.tracks,hasEvidenceIntent:localEvidence.hasIntent};return projectOverviewTracks(projectEvidenceData(context,null),{wideTrackView:true,matchingOverview:overview,state:displayed});};
 const first=compose(null),displayed=browsingState(work.state);await f.render({state:displayed,data:first,view,prepareSignalObservation:prepare});await f.scheduler.drain();const samples=[];const visible=()=>f.meshes().filter(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0).length;
 samples.push({phase:'initial',visible:visible(),admitted,browsingReference:displayed.browsingReference,localOrigin:!!readOriginalLocalEvidenceTrackOrigin(local,{workspace:work,mapping}),identity:prepare.sourceIdentity(local)===work.state.tracks[0],scaleIdentity:local.scaleLock===work.state.tracks[0].scaleLock});
 for(let n=0;n<200&&!admitted;n++)await act(async()=>new Promise(resolve=>setImmediate(resolve)));assert.ok(admitted,'first original optional snapshot actually admitted');
 await f.render({data:compose(matchingOverview)});samples.push({phase:'overview-pending',visible:visible(),admitted});await f.scheduler.drain();
 view.span=115756.835;await act(async()=>hookRoot.render(React.createElement(LocalEvidenceProbe)));await f.render({data:compose(matchingOverview),view:{...view}});samples.push({phase:'zoom-pending',visible:visible(),admitted,waitingStatus:localEvidence.tracks.find(t=>t.id==='signal')?.status});await f.scheduler.drain();
 const request={id:'actual-view',revision:work.revision,type:'view',payload:{center:view.center,span:view.span},compact:true};cap=await f.owner.beginViewAction({workspace:work,request,isCurrent:()=>true});const ackText=JSON.stringify({event:{id:request.id,type:'view',payload:request.payload,userId:'A',revision:work.revision+1,time:1},revision:work.revision+1});globalThis.fetch=async()=>new Response(ackText,{headers:{[ACTION_ACK_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(ackText))}});const ack=await api('/workspaces/'+work.id+'/events',request,{workspacePublication:cap}),next=await f.owner.prepareViewActionWorkspace(cap,ack),accepted=f.owner.prepareAccept(next);f.workRef.current=next;assert.equal(accepted.commit(),true);f.owner.finishRead(cap);cap=null;work=next;globalThis.fetch=prior;
 await act(async()=>hookRoot.render(React.createElement(LocalEvidenceProbe)));await f.render({state:browsingState(work.state),data:compose(matchingOverview),view:{...view}});samples.push({phase:'ack-pending',visible:visible(),admitted,nativeSame:work.state.tracks[0]===s.tracks[0]});await f.scheduler.drain();console.log(JSON.stringify(samples));assert.ok(samples.every(sample=>sample.visible>0),'each actual producer/native ACK stage retains observed signal');
 }finally{await act(async()=>hookRoot.unmount());ledger.dispose();}
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=prior;}
},{rows}));
