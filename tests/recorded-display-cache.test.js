import test from 'node:test';
import React,{act,useLayoutEffect} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {Group} from 'three';
extend({Group});
import {useOwnedRecordedPanelRenderer} from '../src/use-owned-recorded-panel-renderer.js';
import {createRecordedInspectionCoordinator} from '../src/recorded-inspection-coordinator.js';
import {mountedProviderUI,text as panelText} from './helpers/provider-ui-mounted.js';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER,COMPUTATION_RUN_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {prepareOwnedRecordedInspectionPublisher,readOwnedRecordedInspectionRenderers} from '../src/owned-recorded-inspection-publisher.js';
import {workspaceFieldStore as store} from '../src/workspace-field-owner.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
function response(value,header=WORKSPACE_SHAPE_HEADER){const text=JSON.stringify(value);return new Response(text,{headers:{[header]:JSON.stringify(workspaceJSONShape(text))}});}
async function fixture(){
 store.activateActor(null);store.activateActor('u');const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:null},loadRef={current:0},publication=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()}),previous=globalThis.fetch,calls=[];publication.bindGovernor(governor);
 const initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'fixture',start:100,sequence:'AACCGGTT',tracks:[]}}),result={pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'}]},manifest=finishAnalysisRun(await createAnalysisRun({module:'motif',input:{sequence:initial.sequence,pattern:'CC'},state:initial,workspaceId:'A'}),'completed',{output:result}),events=[{id:'analysis',revision:1,userId:'u',type:'analysis',payload:{kind:'motif',input:manifest.inputs,manifest,result}},{id:'research',revision:2,userId:'u',type:'research',payload:{kind:'metabolic',input:{original:true},manifest:{id:'scenario',workspaceId:'A',module:'metabolic',scope:'scenario',source:null,status:'completed',inputs:{original:true}},result:{all:['original',null]}}}],raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:2,initial,state:events.reduce(applyAction,initial),events};
 const nativeRecord={id:'recovered',workspaceId:'A',userId:'u',action:'optimization',provider:'local-optimizer',input:{kind:'motif',input:{sequence:'AACCGGTT',pattern:'CC'}},context:initial,status:'completed',output:result};
 const fetch=async(url,options={})=>{calls.push([url,options.method??'GET']);return url.includes('/computation-runs/')?response(nativeRecord,COMPUTATION_RUN_SHAPE_HEADER):response(raw);};globalThis.fetch=fetch;
 try{const work=await publication.read('/workspaces/A',{isCurrent:()=>true}),accept=publication.prepareAccept(work);loadRef.current++;workRef.current=work;assert.equal(accept.commit(),true);return {publication,governor,workRef,loadRef,statusRef,authRef,raw,calls,fetch,get work(){return workRef.current;},seedPrivate(){store.set(store.acquire('A','optimization','kind','motif'),'motif');for(const [field,value]of [['runManifest',work.state.analyses[0].manifest],['result',work.state.analyses[0].result],['resultInput',work.state.analyses[0].input],['input','{"large":9007199254740993,"same":1,"same":2']])store.set(store.acquire('A','optimization:tool:motif',field,value),value);},async privateWorking(){const request={revision:2,format:'bed',text:'fixture\t1\t2'},next={...raw,revision:3,events:[...raw.events,{id:'import',revision:3,type:'batch',userId:'u',payload:{actions:[]}}]};globalThis.fetch=async()=>{workRef.current={...work};return response({workspace:next});};const ack=await publication.readDocumentTrackImport(work,request,{isCurrent:()=>true}),token=publication.prepareCanonicalAccept(ack.workspace);workRef.current=ack.workspace;assert.equal(token.commit(),true);globalThis.fetch=fetch;},close(){publication.retire();store.activateActor(null);governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}};}catch(error){publication.retire();governor.dispose();globalThis.fetch=previous;throw error;}
}

import {prepareOwnedRecordedDisplayCache} from '../src/owned-recorded-display-cache.js';
import {readOwnedRecordedDisplayState} from '../src/owned-recorded-display-state.js';
import {createWorkspaceNavigation} from '../src/workspace-navigation.js';
import {prepareOwnedNavigationLocation} from '../src/owned-navigation-display-intent.js';

test('actual local browse location builds the current display through its admitted producer',async()=>{
 const f=await fixture();let publisher,cache,root,location,held;const owner=new AbortController();
 try{
  publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});
  const navigation=createWorkspaceNavigation({work:f.work,user:{id:'u'},state:f.work.state,historyIndex:null,workRef:f.workRef,statusIdentity:f.statusRef,loadGeneration:f.loadRef,navigationPreviewRef:{current:null},publicationOwner:f.publication,documentOpenRead:{current:null},readCommittedDraftAcceptance:()=>({historyIndex:null})});
  root=await navigation.prepareRecordedBrowseIntent({genome:'hg38',chrom:'chr2',start:10,end:20});
  location=await prepareOwnedNavigationLocation(root.value,{scope:publisher.scope});f.loadRef.current++;assert.equal(root.activate(f.loadRef.current),true);
  const frame={key:Symbol('local browse'),workspace:f.work,historyIndex:null,hasLocalBrowse:true,recordedLocation:location.value};
  cache=await prepareOwnedRecordedDisplayCache({publisher,readFrame:()=>frame,signal:owner.signal});
  const value=await cache.read();assert.equal(cache.acknowledge(frame.key),true);held=await readOwnedRecordedDisplayState(value,publisher.scope).acquire();
  assert.equal(held.state.chrom,'chr2');assert.equal(held.state.sequence,'');assert.equal(f.work.state.sequence,'AACCGGTT');
 }finally{held?.release();cache?.release();owner.abort();location?.release();publisher?.release();root?.release();f.close();}
});
test('actual pose cache separates canceled waiters and committed replacement from borrowed cleanup',async()=>{
 const f=await fixture();let publisher,cache,borrow;const owner=new AbortController();try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});const baseline={...f.governor.diagnostics().used};let frame={key:Symbol('A'),workspace:f.work,historyIndex:null};cache=await prepareOwnedRecordedDisplayCache({publisher,readFrame:()=>frame,signal:owner.signal});const a=await cache.read();assert.equal(cache.acknowledge(frame.key),true);borrow=await readOwnedRecordedDisplayState(a,publisher.scope).acquire();const canceled=new AbortController();canceled.abort();await assert.rejects(cache.read({signal:canceled.signal}),{name:'AbortError'});assert.equal(await cache.read(),a);frame={...frame,key:Symbol('B')};const b=await cache.read();assert.notEqual(b,a);assert.ok(borrow.state);assert.equal(cache.acknowledge(frame.key),true);cache.release();cache=null;assert.ok(f.governor.diagnostics().used.retainedBytes>baseline.retainedBytes,'old actual consumer still owns its backing');borrow.release();borrow=null;assert.deepEqual(f.governor.diagnostics().used,baseline);
 }finally{borrow?.release();cache?.release();owner.abort();publisher?.release();f.close();}
});
test('typed historical prefix is preserved and a missing local intent never silently becomes canonical',async()=>{
 const f=await fixture();let publisher,cache,held;const owner=new AbortController();try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'research'});let frame={key:Symbol('history'),workspace:f.work,historyIndex:1};cache=await prepareOwnedRecordedDisplayCache({publisher,readFrame:()=>frame,signal:owner.signal});const value=await cache.read();cache.acknowledge(frame.key);held=await readOwnedRecordedDisplayState(value,publisher.scope).acquire();assert.equal(held.state.analyses.length,1);assert.equal(held.state.researchRuns.length,0,'future research event is excluded');frame={key:Symbol('local missing'),workspace:f.work,historyIndex:null,hasLocalBrowse:true};await assert.rejects(cache.read(),{name:'UnpreparableInputError'});assert.equal(cache.acknowledge(frame.key),false);
 }finally{held?.release();cache?.release();owner.abort();publisher?.release();f.close();}
});
test('PRIVATE current-body and prefix remain explicit after native generation retirement',async()=>{
 const f=await fixture();let publisher,cache,root,held;const owner=new AbortController();try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});const navigation=createWorkspaceNavigation({work:f.work,user:{id:'u'},state:f.work.state,historyIndex:null,workRef:f.workRef,statusIdentity:f.statusRef,loadGeneration:f.loadRef,navigationPreviewRef:{current:null},publicationOwner:f.publication,documentOpenRead:{current:null},readCommittedDraftAcceptance:()=>({historyIndex:null})});root=await navigation.prepareRecordedBrowseIntent({genome:'hg38',chrom:'chr2',start:10,end:20});f.loadRef.current++;assert.equal(root.activate(f.loadRef.current),true);assert.equal(f.publication.readSupport(f.work),null);let frame={key:Symbol('private working'),workspace:f.work,historyIndex:null};cache=await prepareOwnedRecordedDisplayCache({publisher,readFrame:()=>frame,signal:owner.signal});const value=await cache.read();cache.acknowledge(frame.key);held=await readOwnedRecordedDisplayState(value,publisher.scope).acquire();assert.equal(held.state.sequence,f.work.state.sequence);held.release();held=null;frame={key:Symbol('private history'),workspace:f.work,historyIndex:1};const history=await cache.read();cache.acknowledge(frame.key);held=await readOwnedRecordedDisplayState(history,publisher.scope).acquire();assert.equal(held.state.analyses.length,1);assert.equal(held.state.researchRuns.length,0);assert.equal(f.publication.readSupport(f.work),null,'private display does not renew native generation certificate');
 }finally{held?.release();cache?.release();owner.abort();publisher?.release();root?.release();f.close();}
});

import {createRecordedDisplayFrameReader} from '../src/recorded-display-frame-reader.js';
test('Main frame reader rotates exact committed pose identity without promoting raw UI selectors',async()=>{
 const f=await fixture();let publisher;try{
 publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});
 let history=null,preview=null,local=null;const read=createRecordedDisplayFrameReader({publisher,readWorkspace:()=>f.work,readHistory:()=>history,readPreview:()=>preview,readLocalBrowse:()=>local,readGeneration:()=>f.loadRef.current});
 const a=read();assert.equal(read().key,a.key);history=1;const b=read();assert.notEqual(b.key,a.key);history=null;assert.notEqual(read().key,a.key,'A to B to A creates a new actual pose');
 local={workspaceId:'foreign',recordedLocation:{}};assert.equal(read().hasLocalBrowse,false);local={workspaceId:'A',location:{chrom:'raw'},recordedLocation:null};assert.equal(read().hasLocalBrowse,true);assert.equal(read().recordedLocation,null,'raw UI location does not become authority');
 publisher.release();assert.equal(read(),null);
 }finally{publisher?.release();f.close();}
});

for(const persistedBrowse of [false,true])test('actual native ACK '+(persistedBrowse?'persisted browse':'null browse')+' choice is not a fabricated private override',async()=>{
 const f=await fixture();let publisher,cache,held;const owner=new AbortController();
 try{if(persistedBrowse){const event={id:'native-browse',revision:3,type:'browse',userId:'u',payload:{genome:'hg38',chrom:'chr2',start:10,end:20}},next={...f.raw,revision:3,events:[...f.raw.events,event]};next.state=next.events.reduce(applyAction,next.initial);globalThis.fetch=async()=>response(next);const work=await f.publication.read('/workspaces/A',{isCurrent:()=>true}),accept=f.publication.prepareAccept(work);f.workRef.current=work;assert.equal(accept.commit(),true);}
 publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});
 // Exact original accept() publication: this is a UI choice, not a source token.
 const local={workspaceId:f.work.id,location:f.work.state.browseLocation||null},readFrame=createRecordedDisplayFrameReader({publisher,readWorkspace:()=>f.work,readHistory:()=>null,readPreview:()=>null,readLocalBrowse:()=>local,readGeneration:()=>f.loadRef.current});cache=await prepareOwnedRecordedDisplayCache({publisher,readFrame,signal:owner.signal});const value=await cache.read();cache.acknowledge(readFrame().key);held=await readOwnedRecordedDisplayState(value,publisher.scope).acquire();const {browsingState}=await import('../shared/browsing.js');assert.deepEqual(held.state,browsingState(f.work.state));assert.equal(held.state.browsingReference,persistedBrowse);assert.equal(f.work.state.sequence,'AACCGGTT');
 }finally{held?.release();cache?.release();owner.abort();publisher?.release();f.close();}
});
