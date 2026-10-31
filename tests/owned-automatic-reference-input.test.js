import test from 'node:test';
import assert from 'node:assert/strict';
import {automaticPublicationFixture as nativeFixture} from './helpers/owned-automatic-publication-source-fixture.js';
import {automaticOutputInput,automaticOutputZero as zero} from './helpers/owned-automatic-output-source-fixture.js';
import {prepareOwnedAutomaticWorkspaceBase} from '../src/owned-automatic-workspace-base.js';
import {prepareOwnedCanonicalRecordedDisplayState} from '../src/owned-recorded-display-state.js';
import {prepareOwnedOriginalAutomaticFamily} from '../src/owned-original-automatic-family.js';
import {prepareOwnedAutomaticReferenceBase,readOwnedAutomaticReferenceBase} from '../src/owned-automatic-reference-base.js';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
import {prepareReferenceStreamPresentation} from '../shared/reference-stream-presentation.js';
import {fetchReferenceRegion} from '../src/reference-region-client.js';
import {createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {automaticSource} from '../shared/automatic-analysis.js';
import {automaticAnalysisSourceManifest,automaticAnalysisStateFrame} from '../shared/automatic-input-state-frame.js';
import {prepareOwnedAutomaticReferenceInput,isOwnedAutomaticReferenceInput} from '../src/owned-automatic-reference-input.js';
import {api} from '../src/api.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {useActualHook} from './helpers/actual-automatic-input-hook.js';
import {useOwnedAutomaticReferenceInput} from '../src/use-owned-automatic-reference-input.js';
import {runAutomaticAnalysis} from '../shared/automatic-analysis.js';
import {applyAction} from '../shared/model.js';
const task=()=>{const input=automaticOutputInput();input.state.browseLocation={genome:'hg38',chrom:'chr1',start:0,end:16};input.state.sequenceRevision={id:'actual-native-revision',unknown:{preserved:['native-only']}};return input;};
async function fixture(run,{chrom='chr1'}={}){return nativeFixture(async native=>{const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),originalFetch=globalThis.fetch;let workspaceBase,display,family,ledger,store,consumer,pRoot;
 try{workspaceBase=await prepareOwnedAutomaticWorkspaceBase(native.workspace,{scope:native.scope});display=await prepareOwnedCanonicalRecordedDisplayState(native.workspace,{scope:native.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});family=await prepareOwnedOriginalAutomaticFamily({scope:native.scope,workspaceId:'A'});ledger=createGovernedEvidenceResourceLedger({governor:native.governor,actorId:'u',sessionToken:native.scope.sessionToken,isCurrent:()=>native.scope.ledger.owns(native.scope),...policy.reference});
 globalThis.fetch=async url=>{const q=new URL(url,'http://fixture');if(q.pathname!=='/api/region')return originalFetch(url);const start=Number(q.searchParams.get('start')),end=Number(q.searchParams.get('end'));return new Response(JSON.stringify({genome:'hg38',chrom:q.searchParams.get('chrom'),start,end,sequence:'ACGT'.repeat(Math.ceil((end-start)/4)).slice(0,end-start),source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-30T00:00:00Z'}),{headers:{'content-type':'application/json'}});};
 store=createReferenceSequenceStore({actorId:'u',sessionToken:native.scope.sessionToken,isCurrent:()=>native.scope.ledger.owns(native.scope),resources:{ledger,...policy.reference},request:fetchReferenceRegion});consumer=store.acquire({source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom,start:0,end:16,consumerId:'actual-viewport',generation:{},purpose:'visible-sequence'});await consumer.ready;pRoot=await prepareReferenceStreamPresentation(consumer.coverage());
 await run({native,workspaceBase,display,family,ledger,store,consumer,pRoot,prepare:options=>prepareOwnedAutomaticReferenceBase(workspaceBase.value,display.value,pRoot,{family,scope:native.scope,workspaceId:'A',...options}),retire(){consumer.release();store.dispose();ledger.dispose();native.owner.retire();native.governor.dispose();}});
 }finally{pRoot?.abandon();consumer?.release();store?.dispose();ledger?.dispose();family?.release();display?.release();workspaceBase?.release();globalThis.fetch=originalFetch;}
 },{inputTask:task()});}

const prepare=f=>prepareOwnedAutomaticReferenceInput({family:f.family,scope:f.native.scope,workspaceId:'A',root:f.pRoot,readWorkspace:()=>f.native.workspace,readDisplay:async()=>f.display.value});
function cleanup(input,app,worker){input?.abandon();app?.release();worker?.release();}
function viewHead(workspace,payload){const raw=JSON.parse(JSON.stringify(workspace)),event={id:'actual-view-'+(raw.revision+1),type:'view',payload,userId:'u',revision:raw.revision+1};raw.state=applyAction(raw.state,event);raw.events.push(event);raw.revision++;return raw;}

test('actual P input retains original source and fixed input-frame values with two preheld physical roles',()=>fixture(async f=>{
 const expected=automaticSource({state:f.native.workspace.state,reference:f.pRoot.value,referenceLocation:f.display.state,browsingReference:true,owner:'A',actorId:'u'}),input=await prepare(f);let app,worker;
 try{app=input.claim('app');worker=input.claim('worker');assert.ok(app&&worker);assert.equal(input.claim('app'),null);assert.equal(input.claim('worker'),null);input.completePublication();
 const source=input.project({state:f.native.workspace.state,referenceLocation:f.display.state,owner:'A',actorId:'u',range:{domain:'reference',assembly:'hg38',contig:'chr1',start:2,end:8}});
 assert.deepEqual(source.state,expected.state);assert.deepEqual(source.range,{start:2,end:8});
 const manifest=automaticAnalysisSourceManifest(source.state),frame=input.frameState(manifest,[],null);
 assert.deepEqual(frame,automaticAnalysisStateFrame(expected.state,manifest,[],null));assert.equal(JSON.stringify(frame),JSON.stringify(automaticAnalysisStateFrame(expected.state,manifest,[],null)));
 assert.equal(isOwnedAutomaticReferenceInput(input.value,f.native.scope),true);assert.equal(isOwnedAutomaticReferenceInput({...input.value},f.native.scope),false);
 }finally{cleanup(input,app,worker);}
}));

test('genuine neutral native VIEW head does not retire the independent P input or change its source predicate',()=>fixture(async f=>{
 const input=await prepare(f);let app=input.claim('app'),worker=input.claim('worker'),cap;const predicate=input.isCurrent,originalFetch=globalThis.fetch;
 try{input.completePublication();const raw=viewHead(f.native.workspace,{center:11,span:12}),text=JSON.stringify(raw);
 globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});
 cap=await f.native.owner.beginRead({workspaceId:'A',isCurrent:()=>true});const next=await api('/workspaces/A',undefined,{workspacePublication:cap});const acceptance=f.native.owner.prepareAccept(next);f.native.workRef.current=next;assert.equal(acceptance.commit(),true);f.native.owner.finishRead(cap);cap=null;
 assert.equal(f.workspaceBase.isCurrent(),false,'strict old Native/display proof is retired');assert.equal(input.isCurrent,predicate);assert.equal(input.isCurrent(),true,'genuine P+actor lifetime survives neutral Native head');
 assert.equal(input.project({state:next.state,referenceLocation:raw.state.browseLocation,owner:'A',actorId:'u'}).state.sequence,'ACGTACGTACGTACGT');
 }finally{if(cap)f.native.owner.finishRead(cap);globalThis.fetch=originalFetch;cleanup(input,app,worker);}
}));

test('actor retirement denies reads immediately while raw App and Worker inputs remain charged until separate cleanup',()=>fixture(async f=>{
 const input=await prepare(f);let app=input.claim('app'),worker=input.claim('worker'),source=input.project({state:f.native.workspace.state,referenceLocation:f.display.state,owner:'A',actorId:'u'}),frame=input.frameState(automaticAnalysisSourceManifest(source.state),[],null);
 const publicWorkerSnapshot=structuredClone(frame),reader=input.executionKeyReader;reader.readExecutionKey({state:frame,settings:{},owner:'A',domain:'reference'});assert.equal(reader.diagnostics().retainedSlots,2);input.completePublication();f.retire();
 assert.equal(input.isCurrent(),false);assert.equal(input.project({state:f.native.workspace.state,referenceLocation:f.display.state,owner:'A',actorId:'u'}),null);
 assert.equal(frame.sequence,'ACGTACGTACGTACGT');assert.ok(f.native.governor.diagnostics().used.retainedBytes>0);
 source=null;app.release();app=null;assert.equal(frame.sequence,'ACGTACGTACGTACGT','Worker/cache still owns its original source interval');assert.equal(reader.diagnostics().retainedSlots,2);
 worker.release();worker=null;assert.equal(frame.sequence,null);assert.equal(frame.reference,null);assert.equal(reader.diagnostics().retainedSlots,0,'actual raw primitive source slots and their owned JSON buffers clear before refund');assert.equal(publicWorkerSnapshot.sequence,'ACGTACGTACGTACGT','original public Worker clone is never mutated');frame=null;input.abandon();
}));

test('P-only retirement cancels the actual blocked source grant before capacity release without refunding raw roles',()=>fixture(async f=>{
 const p=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),ledger=f.native.scope.ledger,block=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,rowSlots:p.evidence.capacity.rowSlots-p.evidence.structureReserve.rowSlots-ledger.diagnostics().used.rowSlots}});await block.ready;
 let pending=prepare(f);pending.catch(()=>{});try{await new Promise(setImmediate);f.pRoot.release();await assert.rejects(pending,{name:'AbortError'});pending=null;assert.equal(block.snapshot().status,'admitted');assert.ok(f.native.governor.diagnostics().used.retainedBytes>0,'original P App/scene remain independently held');}
 finally{await pending?.catch(()=>{});block.release();block.finish();}
}));

test('Native head retirement during construction cancels before capacity release rather than certifying an old display',()=>fixture(async f=>{
 const p=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),ledger=f.native.scope.ledger,block=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,rowSlots:p.evidence.capacity.rowSlots-p.evidence.structureReserve.rowSlots-ledger.diagnostics().used.rowSlots}});await block.ready;
 let settled=false,pending=prepare(f);const rejected=assert.rejects(pending,{name:'AbortError'}).then(()=>{settled=true;});let cap;const originalFetch=globalThis.fetch;
 try{await new Promise(setImmediate);const raw=viewHead(f.native.workspace,{center:12}),text=JSON.stringify(raw);globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});
 cap=await f.native.owner.beginRead({workspaceId:'A',isCurrent:()=>true});const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=f.native.owner.prepareAccept(next);f.native.workRef.current=next;assert.equal(accepted.commit(),true);f.native.owner.finishRead(cap);cap=null;
 await new Promise(setImmediate);assert.equal(settled,true,'strict construction proof retirement cancels sibling grants without freeing the blocker');assert.equal(block.snapshot().status,'admitted');await rejected;pending=null;
 }finally{globalThis.fetch=originalFetch;if(cap)f.native.owner.finishRead(cap);block.release();block.finish();await rejected;}
}));

test('old role cleanup is idempotent and cannot refund a later genuine P input',()=>fixture(async f=>{
 const A=await prepare(f),a=A.claim('app'),w=A.claim('worker');A.completePublication();const B=await prepare(f),b=B.claim('app'),v=B.claim('worker');B.completePublication();
 const reader=B.executionKeyReader;reader.readExecutionKey({state:B.frameState(automaticAnalysisSourceManifest(f.native.workspace.state),[],null),settings:{},owner:'A',domain:'reference'});
 try{cleanup(A,a,w);a.release();w.release();A.abandon();assert.equal(B.isCurrent(),true);assert.equal(B.frameState(automaticAnalysisSourceManifest(f.native.workspace.state),[],null).sequence,'ACGTACGTACGTACGT');assert.equal(reader.diagnostics().retainedSlots,2,'old cleanup cannot clear the future source cache');}
 finally{cleanup(A,a,w);cleanup(B,b,v);}
}));

test('copied family scope and unknown P root cannot authorize input or inspect proxy metadata',()=>fixture(async f=>{
 let reads=0;const unknown=new Proxy({},{get(){reads++;throw Error('foreign P metadata');},ownKeys(){reads++;throw Error('foreign P keys');}}),ports={family:f.family,scope:f.native.scope,workspaceId:'A',root:f.pRoot,readWorkspace:()=>f.native.workspace,readDisplay:()=>f.display.value};
 await assert.rejects(prepareOwnedAutomaticReferenceInput({...ports,scope:{...f.native.scope},readWorkspace:()=>{throw Error('must not read before genuine family proof');}}),{name:'AbortError'});
 await assert.rejects(prepareOwnedAutomaticReferenceInput({...ports,root:unknown}),{name:'AbortError'});assert.equal(reads,0);
}));

test('actual family retirement revokes input independently of live P and actor while its two roles still owe cleanup',()=>fixture(async f=>{
 const input=await prepare(f),app=input.claim('app'),worker=input.claim('worker'),frame=input.frameState(automaticAnalysisSourceManifest(f.native.workspace.state),[],null);input.completePublication();
 try{f.family.release();assert.equal(f.pRoot.isCurrent(),true);assert.equal(f.native.scope.ledger.owns(f.native.scope),true);assert.equal(input.isCurrent(),false);assert.equal(frame.sequence,'ACGTACGTACGTACGT');app.release();assert.equal(frame.sequence,'ACGTACGTACGTACGT');worker.release();assert.equal(frame.sequence,null);}
 finally{cleanup(input,app,worker);}
}));

test('actual original hook keeps one Worker through neutral VIEW and terminates before its P field-cell ACK',()=>fixture(async f=>{
 const previous={Worker:globalThis.Worker,window:globalThis.window,act:globalThis.IS_REACT_ACT_ENVIRONMENT},canvas={width:10,height:10},mounted=createRoot(canvas),workers=[];
 const settings={motifs:false,orfs:true,orfMinLength:3,guides:false,primers:false,suppressTranscriptLayer:true},taskOwner={},readWorkspace=()=>f.native.workspace,readDisplay=async()=>f.display.value;
 let latest=null,rawFrame=null,publicResult=null,closed=false,cap,locationOverride=null,displayFrameKey=Symbol('actual initial display');const noSource=()=>false;
 class ControlledWorker{
  constructor(){this.posts=[];this.cache=new Map();workers.push(this);}
  postMessage(message){if(message.type==='cancel')return;rawFrame=message.input.state;this.posts.push(structuredClone(message));}
  terminate(){assert.equal(rawFrame.sequence,'ACGTACGTACGTACGT','physical Worker slot is live through actual termination');this.terminated=true;this.cache.clear();}
 }
 function Harness(){
  const owned=useOwnedAutomaticReferenceInput({family:f.family,scope:f.native.scope,workspaceId:'A',root:f.pRoot,owner:taskOwner,readWorkspace,readDisplay,displayFrameKey});
  const source=owned.input?.project({state:f.native.workspace.state,referenceLocation:locationOverride??f.native.workspace.state.browseLocation,owner:'A',actorId:'u'})??{state:{...f.native.workspace.state,sequence:'',reference:''},range:null,domain:'reference',isCurrent:noSource};
  const result=useActualHook({state:source.state,range:source.range,owner:'A',taskOwner,settings,domain:source.domain,coverage:source.coverage,isSourceCurrent:source.isCurrent,ownedReferenceInput:owned.input});
  useLayoutEffect(()=>{latest=result;return()=>{latest=null;};},[result]);return null;
 }
 const render=()=>act(async()=>{mounted.render(React.createElement(Harness));await new Promise(setImmediate);});
 try{globalThis.Worker=ControlledWorker;globalThis.window={};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 await mounted.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render();
 assert.equal(workers.length,1);const worker=workers[0],request=worker.posts[0];publicResult=runAutomaticAnalysis(request.input,worker.cache);
 await act(async()=>worker.onmessage({data:{id:request.id,key:request.key,result:publicResult}}));assert.equal(latest.status,'ready');assert.equal(latest.result.source.sequence,'ACGTACGTACGTACGT');
 const originalFetch=globalThis.fetch,raw=viewHead(f.native.workspace,{center:13}),text=JSON.stringify(raw);
 try{globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});cap=await f.native.owner.beginRead({workspaceId:'A',isCurrent:()=>true});const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=f.native.owner.prepareAccept(next);f.native.workRef.current=next;assert.equal(accepted.commit(),true);f.native.owner.finishRead(cap);cap=null;}finally{globalThis.fetch=originalFetch;}
 displayFrameKey=Symbol('actual neutral view display');await render();assert.equal(workers.length,1);assert.equal(worker.posts.length,1,'neutral view does not rescan');assert.equal(latest.status,'ready');assert.equal(worker.terminated,undefined);
 locationOverride={genome:'hg38',chrom:'chr2'};await render();assert.equal(worker.terminated,true);assert.equal(latest.status,'unavailable');assert.equal(rawFrame.sequence,'ACGTACGTACGTACGT','selected P interval retains its independent cache role across temporary source guard failure');
 locationOverride=null;await render();assert.equal(workers.length,2);assert.equal(workers[1].posts.length,1,'fresh valid original source can use a new Worker without reviving a released P slot');
 await act(async()=>f.pRoot.release());assert.equal(workers[1].terminated,true);assert.equal(rawFrame.sequence,null,'private old React input frame is cleared only after both roles ACK');assert.equal(publicResult.source.sequence,'ACGTACGTACGTACGT','original public result/export data remains intact');rawFrame=null;publicResult=null;
 await act(async()=>mounted.unmount());closed=true;
 }finally{if(cap)f.native.owner.finishRead(cap);if(!closed)await act(async()=>mounted.unmount());latest=null;rawFrame=null;publicResult=null;for(const [key,value]of Object.entries({Worker:previous.Worker,window:previous.window,IS_REACT_ACT_ENVIRONMENT:previous.act})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}));

test('pending intake retries its real Native head key and dispatches fresh original settings after admission',()=>fixture(async f=>{
 const previous={Worker:globalThis.Worker,window:globalThis.window,act:globalThis.IS_REACT_ACT_ENVIRONMENT},canvas={width:10,height:10},mounted=createRoot(canvas),workers=[],displayRoots=[],taskOwner={},noSource=()=>false;
 const p=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),ledger=f.native.scope.ledger,block=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,rowSlots:p.evidence.capacity.rowSlots-p.evidence.structureReserve.rowSlots-ledger.diagnostics().used.rowSlots}});await block.ready;
 let settings={motifs:false,orfs:false,orfMinLength:3,guides:false,primers:false,suppressTranscriptLayer:true},displayFrameKey=Symbol('pending old head'),cacheReady=false,latest=null,cap,closed=false;
 const readWorkspace=()=>f.native.workspace,readDisplay=async options=>{const value=await prepareOwnedCanonicalRecordedDisplayState(f.native.workspace,{scope:f.native.scope,signal:options.signal,isCurrent:()=>true,schedule:()=>Promise.resolve()});displayRoots.push(value);return value.value;};
 class ControlledWorker{constructor(){this.posts=[];workers.push(this);}postMessage(message){if(message.type!=='cancel')this.posts.push(structuredClone(message));}terminate(){this.terminated=true;}}
 function Harness(){const owned=useOwnedAutomaticReferenceInput({family:cacheReady?f.family:null,scope:f.native.scope,workspaceId:'A',root:f.pRoot,owner:taskOwner,readWorkspace,readDisplay,displayFrameKey});const source=owned.input?.project({state:f.native.workspace.state,referenceLocation:f.native.workspace.state.browseLocation,owner:'A',actorId:'u'})??{state:{...f.native.workspace.state,sequence:'',reference:''},range:null,domain:'reference',isCurrent:noSource};const result=useActualHook({state:source.state,range:source.range,owner:'A',taskOwner,settings,domain:source.domain,coverage:source.coverage,isSourceCurrent:source.isCurrent,ownedReferenceInput:owned.input});useLayoutEffect(()=>{latest=result;return()=>{latest=null;};},[result]);return null;}
 const render=()=>act(async()=>{mounted.render(React.createElement(Harness));await new Promise(setImmediate);});
 try{globalThis.Worker=ControlledWorker;globalThis.window={};globalThis.IS_REACT_ACT_ENVIRONMENT=true;await mounted.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render();assert.equal(workers.length,0,'cold real cache availability does not use a raw P fallback');cacheReady=true;await render();assert.equal(workers.length,0);
 const originalFetch=globalThis.fetch,raw=viewHead(f.native.workspace,{center:14}),text=JSON.stringify(raw);try{globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});cap=await f.native.owner.beginRead({workspaceId:'A',isCurrent:()=>true});const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=f.native.owner.prepareAccept(next);f.native.workRef.current=next;assert.equal(accepted.commit(),true);f.native.owner.finishRead(cap);cap=null;}finally{globalThis.fetch=originalFetch;}
 displayFrameKey=Symbol('actual new pending Native head');settings={...settings,orfs:true};await render();assert.equal(workers.length,0);block.release();block.finish();await render();assert.equal(workers.length,1);assert.equal(workers[0].posts.length,1);assert.equal(workers[0].posts[0].input.settings.orfs,true,'settings are fresh render state, not the pre-wait snapshot');assert.equal(workers[0].posts[0].input.state.sequence,'ACGTACGTACGTACGT');assert.equal(latest.status,'pending');await act(async()=>mounted.unmount());closed=true;assert.equal(workers[0].terminated,true);
 }finally{if(cap)f.native.owner.finishRead(cap);block.release();block.finish();if(!closed)await act(async()=>mounted.unmount());for(const root of displayRoots)root.release();latest=null;for(const [key,value]of Object.entries({Worker:previous.Worker,window:previous.window,IS_REACT_ACT_ENVIRONMENT:previous.act})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}));
