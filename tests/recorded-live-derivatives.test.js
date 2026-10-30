import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {Group} from 'three';
extend({Group});
import {api} from '../src/api.js';
import {initialState,applyAction} from '../shared/model.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {motifNavigationTargets} from '../shared/result-navigation.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationOwner,workspacePublicationScope} from '../src/owned-workspace-publication.js';
import {prepareOwnedSavedRunSession,readOwnedRecordedSessionRun} from '../src/owned-recorded-run-session.js';
import {prepareOwnedRecordedRunDerivatives,prepareOwnedRecordedRunExport} from '../src/owned-recorded-run-derivatives.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
async function fixture(run,{research=false,codon=false,privateState=false,longId=0,livePadding=0,assembly=false,featureCount=25}={}){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A'}},loadRef={current:0},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),previous=globalThis.fetch;let cap,session;
 try{
  const initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'fixture',start:100,sequence:'AACCGGTT',tracks:[]}}),result=assembly?{sequence:'AACCGGTT',unknown:{full:['a','b']}}:codon?{sequence:'ATGGCC',unknown:{full:['a','b']}}:research?{fluxes:{R:-2},unknown:{full:['a','b']}}:{pattern:'CC',hits:Array.from({length:featureCount},()=>({start:2,end:4,strand:'+',sequence:'CC',unknown:{preserved:true}})),unknown:{full:['a','b']}},manifest=finishAnalysisRun(await createAnalysisRun({module:assembly?'assembly':codon?'codon':research?'metabolic':'motif',scope:research?'scenario':undefined,input:{...(assembly?{reads:['AAC','CGG','TT']}:{}),sequence:initial.sequence,pattern:'CC',extra:'\u0001\ud83d\ude00'},state:initial,workspaceId:'A'}),'completed',{output:result,...(longId?{id:'R'.repeat(longId)}:{})}),event={id:'record',type:research?'research':'analysis',revision:1,userId:'u',payload:{kind:assembly?'assembly':codon?'codon':research?'metabolic':'motif',input:manifest.inputs,manifest,result}},raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:1,initial,state:applyAction(initial,event),events:[event]};
  if(livePadding)raw.state.unknownLiveOnly='Z'.repeat(livePadding);
  globalThis.fetch=async(...args)=>{if(String(args[0]).startsWith('blob:'))return previous(...args);const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});let work=await api('/workspaces/A',undefined,{workspacePublication:cap}),adopt=owner.prepareAccept(work);workRef.current=work;assert.equal(adopt.commit(),true);owner.finishRead(cap);cap=null;
  session=await prepareOwnedSavedRunSession(work.state[research?'researchRuns':'analyses'][0],work,{scope,owner:{},isCurrent:()=>true});session.completePublication();
  if(privateState){const request={revision:1,format:'bed',text:'fixture\t1\t2'},next={...raw,revision:2,events:[...raw.events,{id:'import',revision:2,type:'batch',userId:'u',payload:{actions:[]}}]};cap=await owner.beginDocumentTrackImport({sourceId:'A',revision:1,source:work,request,isCurrent:()=>true,canPublish:()=>false});globalThis.fetch=async()=>{const text=JSON.stringify({workspace:next});return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};const ack=await api('/workspaces/A/import-tracks',request,{workspacePublication:cap}),accept=owner.prepareCanonicalAccept(ack.workspace);workRef.current=ack.workspace;assert.equal(accept.commit(),true);owner.finishRead(cap);cap=null;work=ack.workspace;}
  await run({scope,owner,governor,authRef,workRef,work,session,value:session.value});
 }finally{if(cap)owner.finishRead(cap);session?.release();owner.retire();governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}
}

const liveModule=()=>import('../src/owned-recorded-live-derivatives.js');
test('live derivatives use exact original canonical state and preserve all duplicate motif outputs',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule();
 const {resultLayers}=await import('../shared/result-layers.js');
 const {prepareSequenceProposal}=await import('../shared/sequence-proposal.js');
 const before={...f.governor.diagnostics().used};
 const h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve(),workQuantum:1});
 try{assert.deepEqual(h.layers,resultLayers({manifest:f.value.manifest,result:f.value.result},f.work.state));assert.equal(h.layers[0].features.length,25);assert.deepEqual(h.proposal,prepareSequenceProposal(f.value.manifest,f.value.result,f.work.state));assert.equal(h.isCurrent(),true);assert.equal(Object.isFrozen(h.layers),true);}finally{h.release();}
 assert.equal(h.layers,null);assert.equal(h.proposal,null);assert.deepEqual(f.governor.diagnostics().used,before);
}));
test('copied live workspace or recorded DTO cannot supply source authority',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule();const before={...f.governor.diagnostics().used};
 for(const [row,work] of [[{...f.value},f.work],[f.value,{...f.work}]])await assert.rejects(prepareOwnedRecordedLiveDerivatives(row,work,{scope:f.scope,isCurrent:()=>true}),{name:'UnpreparableInputError'});
 assert.deepEqual(f.governor.diagnostics().used,before);
}));
test('caller true cannot preserve live geometry across exact head replacement and ABA',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule();let turns=0;
 await assert.rejects(prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,workQuantum:1,schedule:()=>{if(++turns===1)f.workRef.current={...f.work};return Promise.resolve();}}),{name:'AbortError'});
 f.workRef.current=f.work;await assert.rejects(prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true}),{name:'UnpreparableInputError'});
}));

test('actual codon proposal matches original live applicability, difference, and validation bytes',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule(),{prepareSequenceProposal}=await import('../shared/sequence-proposal.js');
 const h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});try{assert.deepEqual(h.proposal,prepareSequenceProposal(f.value.manifest,f.value.result,f.work.state));assert.ok(h.proposal);assert.equal(h.proposal.candidate,'ATGGCC');assert.equal(Object.isFrozen(h.proposal),true);}finally{h.release();}
},{codon:true}));
test('retired live consumer keeps physical source and derivative backing until actual release ACK',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule(),h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});
 f.authRef.current={phase:'guest',userId:null};assert.equal(h.isCurrent(),false);f.session.release();f.owner.retire();f.governor.dispose();assert.ok(f.governor.diagnostics().used.retainedBytes>0);assert.equal(h.layers[0].features.length,25);h.release();h.release();assert.equal(h.layers,null);assert.deepEqual(f.governor.diagnostics().used,zero);
}));
test('both original source holds are captured before queued grant and cancel without leaked backing',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule();const capacity=f.scope.ledger.diagnostics().capacity,used=f.scope.ledger.diagnostics().used;
 const blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:capacity.transientBytes-used.transientBytes,retainedBytes:0,rowSlots:0,keySlots:0}});await blocker.ready;
 const controller=new AbortController(),pending=prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,signal:controller.signal,schedule:()=>Promise.resolve()});pending.catch(()=>{});
 assert.ok(f.scope.ledger.diagnostics().waiting>=2,'both source wrappers must already be queued');f.session.release();f.owner.retire();f.governor.dispose();assert.ok(f.governor.diagnostics().used.retainedBytes>0);controller.abort();await assert.rejects(pending,{name:'AbortError'});blocker.release();blocker.finish();assert.deepEqual(f.governor.diagnostics().used,zero);
}));

test('actual private canonical working body remains explicitly source-unqualified',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule(),{readOwnedWorkspacePublication}=await import('../src/owned-workspace-publication.js');assert.equal(readOwnedWorkspacePublication(f.work,f.scope),null);
 const h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});try{assert.equal(h.sourceQualified,false);assert.equal(h.origin,'PRIVATE-CANONICAL-WORKING-STATE');assert.equal(h.layers[0].features.length,25);}finally{h.release();}
},{privateState:true}));
test('scenario source-null keeps original nonspatial/proposal behavior without synthetic geometry',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule(),{prepareSequenceProposal}=await import('../shared/sequence-proposal.js');assert.equal(f.value.manifest.source,null);
 const h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});try{assert.deepEqual(h.layers,[]);assert.deepEqual(h.proposal,prepareSequenceProposal(f.value.manifest,f.value.result,f.work.state));}finally{h.release();}
},{research:true}));

test('repeated long run ID output is admitted without truncation or lost duplicate features',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule(),{resultLayers}=await import('../shared/result-layers.js');
 const h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});try{assert.equal(f.value.manifest.id.length,4000);assert.deepEqual(h.layers,resultLayers({manifest:f.value.manifest,result:f.value.result},f.work.state));for(const row of h.layers[0].features){assert.ok(row.id.startsWith(f.value.manifest.id));assert.ok(row.description.includes(f.value.manifest.id));}}finally{h.release();}
},{longId:4000}));
test('admission includes actual canonical-only payload beyond the selected immutable run',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule(),before={...f.governor.diagnostics().used};assert.equal(f.work.state.unknownLiveOnly.length,100000);assert.equal(JSON.stringify(f.value).includes('ZZZZZZZZZZ'),false);
 const h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});try{assert.ok(f.governor.diagnostics().used.retainedBytes-before.retainedBytes>=6400000,'live-state census must contribute to actual admitted output bound');}finally{h.release();}assert.deepEqual(f.governor.diagnostics().used,before);
},{livePadding:100000}));

test('original assembly read clone and full proposal execute only after actual payload admission',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule(),{prepareSequenceProposal}=await import('../shared/sequence-proposal.js'),expected=prepareSequenceProposal(f.value.manifest,f.value.result,f.work.state),original=globalThis.structuredClone,before={...f.governor.diagnostics().used};let clones=0,h;
 globalThis.structuredClone=value=>{clones++;assert.ok(f.governor.diagnostics().used.transientBytes>before.transientBytes);return original(value);};try{h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});assert.deepEqual(h.proposal,expected);assert.deepEqual(h.proposal.sourceSequences,['AAC','CGG','TT']);assert.ok(clones>0);}finally{globalThis.structuredClone=original;h?.release();}assert.deepEqual(f.governor.diagnostics().used,before);
},{assembly:true}));

test('cloned scope cannot mint canonical live-state authority',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule();await assert.rejects(prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:{...f.scope},isCurrent:()=>true}),{name:'UnpreparableInputError'});
}));
for(const featureCount of [25,1000])test('freeze schedule calls respect work quantum for '+featureCount+' complete features',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule();let freezeYields=0;const quantum=128,h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,workQuantum:quantum,schedule:marker=>{if(marker.phase==='canonical-derivative-freeze')freezeYields++;return Promise.resolve();}});
 try{assert.equal(h.layers[0].features.length,featureCount);assert.ok(freezeYields>0);assert.ok(freezeYields<=Math.ceil(64*featureCount/quantum)+8,'yield count follows quantum, not one timer per object');}finally{h.release();}
},{featureCount}));
test('current-head retirement during freeze rejects and refunds new payload before return',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule(),before={...f.governor.diagnostics().used};let freezeYields=0;
 await assert.rejects(prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,workQuantum:128,schedule:marker=>{if(marker.phase==='canonical-derivative-freeze'&&++freezeYields===1)f.workRef.current={...f.work};return Promise.resolve();}}),{name:'AbortError'});assert.equal(freezeYields,1);assert.deepEqual(f.governor.diagnostics().used,before);
},{featureCount:1000}));

test('actual prepared display derivative lookup binds exact session occurrence token scope and cleanup',()=>fixture(async f=>{
 const {prepareOwnedCanonicalRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),{prepareOwnedRecordedDisplayDerivatives,readOwnedRecordedDisplayDerivative}=await liveModule(),display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});let prepared;
 try{prepared=await prepareOwnedRecordedDisplayDerivatives(f.value,display.value,{scope:f.scope,isCurrent:()=>true});assert.equal(readOwnedRecordedDisplayDerivative(prepared,f.value,display.value,f.scope),prepared);assert.equal(prepared.layers[0].features.length,25);assert.equal(readOwnedRecordedDisplayDerivative({...prepared},f.value,display.value,f.scope),null);assert.equal(readOwnedRecordedDisplayDerivative(prepared,{...f.value},display.value,f.scope),null);assert.equal(readOwnedRecordedDisplayDerivative(prepared,f.value,{},f.scope),null);assert.equal(readOwnedRecordedDisplayDerivative(prepared,f.value,display.value,{...f.scope}),null);prepared.release();assert.equal(readOwnedRecordedDisplayDerivative(prepared,f.value,display.value,f.scope),null);assert.equal(prepared.layers,null);
 }finally{prepared?.release();display.release();}
}));

test('independent derivative consumers keep shared geometry charged after producer and actor retirement until both ACKs',()=>fixture(async f=>{
 const {prepareOwnedCanonicalRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),{prepareOwnedRecordedDisplayDerivatives,retainOwnedRecordedDisplayDerivative,readOwnedRecordedDisplayDerivative}=await liveModule();let display,root,app,scene;
 try{
  display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});root=await prepareOwnedRecordedDisplayDerivatives(f.value,display.value,{scope:f.scope,isCurrent:()=>true});
  app=await retainOwnedRecordedDisplayDerivative(root,f.value,display.value,{scope:f.scope});scene=await retainOwnedRecordedDisplayDerivative(root,f.value,display.value,{scope:f.scope});
  assert.equal(app.layers,root.layers);assert.equal(scene.layers,app.layers);assert.equal(app.proposal,root.proposal);const oldRoot=root;
  root.release();root=null;assert.equal(oldRoot.layers,null);assert.equal(readOwnedRecordedDisplayDerivative(oldRoot,f.value,display.value,f.scope),null);assert.equal(app.isCurrent(),false);assert.equal(app.layers[0].features.length,25);
  display.release();display=null;f.session.release();f.owner.retire();f.governor.dispose();assert.ok(f.governor.diagnostics().used.retainedBytes>0);
  app.release();assert.equal(app.layers,null);app=null;assert.equal(scene.layers[0].features.length,25);assert.ok(f.governor.diagnostics().used.retainedBytes>0);
  scene.release();assert.equal(scene.layers,null);scene=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{app?.release();scene?.release();root?.release();display?.release();}
}));

test('derivative retention refuses copied handle session display and scope without acquiring a hold',()=>fixture(async f=>{
 const {prepareOwnedCanonicalRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),{prepareOwnedRecordedDisplayDerivatives,retainOwnedRecordedDisplayDerivative}=await liveModule();let display,root;
 try{
  display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});root=await prepareOwnedRecordedDisplayDerivatives(f.value,display.value,{scope:f.scope,isCurrent:()=>true});const before={...f.governor.diagnostics().used};
  for(const [handle,session,token,scope]of [[{...root},f.value,display.value,f.scope],[root,{...f.value},display.value,f.scope],[root,f.value,{},f.scope],[root,f.value,display.value,{...f.scope}]])await assert.rejects(retainOwnedRecordedDisplayDerivative(handle,session,token,{scope}),{name:'UnpreparableInputError'});
  assert.deepEqual(f.governor.diagnostics().used,before);
 }finally{root?.release();display?.release();}
}));

test('queued derivative retention captures backing before waiting and cancels on producer retirement',()=>fixture(async f=>{
 const {prepareOwnedCanonicalRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),{prepareOwnedRecordedDisplayDerivatives,retainOwnedRecordedDisplayDerivative}=await liveModule();let display,root,blocker,pending,lease;const controller=new AbortController();
 try{
  display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});const before={...f.governor.diagnostics().used};root=await prepareOwnedRecordedDisplayDerivatives(f.value,display.value,{scope:f.scope,isCurrent:()=>true});
  const diagnostics=f.scope.ledger.diagnostics();blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:0,retainedBytes:diagnostics.capacity.retainedBytes-diagnostics.used.retainedBytes,rowSlots:0,keySlots:0}});await blocker.ready;
  pending=retainOwnedRecordedDisplayDerivative(root,f.value,display.value,{scope:f.scope,signal:controller.signal});pending.then(value=>{lease=value;},()=>{});assert.ok(f.scope.ledger.diagnostics().waiting>0);root.release();root=null;
  await assert.rejects(pending,{name:'AbortError'});pending=null;blocker.release();blocker.finish();blocker=null;assert.deepEqual(f.governor.diagnostics().used,before);
 }finally{controller.abort();if(pending)await pending.then(value=>{lease=value;},()=>{});lease?.release();blocker?.release();blocker?.finish();root?.release();display?.release();}
}));

test('geometry slot preholds exact App and scene consumers before publication and retires them independently',()=>fixture(async f=>{
 const {prepareOwnedCanonicalRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),{prepareOwnedRecordedDisplayDerivatives}=await liveModule(),{prepareOwnedRecordedGeometrySlot}=await import('../src/owned-recorded-geometry-slot.js');let display,root,slot,app,scene;
 try{
  display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});root=await prepareOwnedRecordedDisplayDerivatives(f.value,display.value,{scope:f.scope,isCurrent:()=>true});slot=await prepareOwnedRecordedGeometrySlot(root,f.value,display.value,{scope:f.scope,isCurrent:()=>true});root=null;
  assert.equal(slot.snapshot(),null);assert.equal(slot.publish(),true);const receipt=slot.snapshot(),appOwner=Symbol('App');assert.ok(receipt);app=slot.capture(receipt,'app',appOwner);scene=slot.capture(receipt,'scene',Symbol('scene'));assert.equal(slot.capture(receipt,'app',appOwner),app);assert.equal(slot.capture(receipt,'app',Symbol('other root')),null);
  assert.equal(app.layers,scene.layers);assert.equal(slot.read(receipt).layers,app.layers);slot.retire();assert.equal(slot.snapshot(),null);assert.equal(slot.read(receipt),null);assert.equal(app.isCurrent(),false);assert.equal(app.layers[0].features.length,25);
  display.release();display=null;f.session.release();f.owner.retire();f.governor.dispose();app.release();app=null;assert.equal(scene.layers[0].features.length,25);assert.ok(f.governor.diagnostics().used.retainedBytes>0);scene.release();scene=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{app?.release();scene?.release();slot?.retire();slot?.acknowledgeUnmount('app');slot?.acknowledgeUnmount('scene');root?.release();display?.release();}
}));

test('geometry refresh swaps only a fully preheld authentic new display and keeps old presented aliases until ACK',()=>fixture(async f=>{
 const {prepareOwnedCanonicalRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),{prepareOwnedRecordedDisplayDerivatives}=await liveModule(),{prepareOwnedRecordedGeometrySlot}=await import('../src/owned-recorded-geometry-slot.js');let first,second,root,slot,app,scene,nextApp,nextScene;
 try{
  first=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});second=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});const before={...f.governor.diagnostics().used};
  root=await prepareOwnedRecordedDisplayDerivatives(f.value,first.value,{scope:f.scope,isCurrent:()=>true});slot=await prepareOwnedRecordedGeometrySlot(root,f.value,first.value,{scope:f.scope,isCurrent:()=>true});root=null;slot.publish();const old=slot.snapshot(),oldView=slot.read(old);app=slot.capture(old,'app',Symbol('App A'));scene=slot.capture(old,'scene',Symbol('scene A'));
  const request=new AbortController(),next=await slot.refresh(f.value,second.value,{signal:request.signal});request.abort();assert.notEqual(next,old);assert.equal(slot.snapshot(),next,'settled refresh stays current independently of pending intent and retired waiter');assert.equal(oldView.layers,null);assert.equal(app.isCurrent(),false);assert.equal(app.layers[0].features.length,25);
  assert.equal(slot.acknowledge(old,'app'),false,'an older actual commit cannot clear a future published receipt');assert.equal(slot.acknowledgeUnmount('scene'),false,'an old root cleanup cannot clear unclaimed slots in a live geometry family');nextApp=slot.capture(next,'app',Symbol('App B'));nextScene=slot.capture(next,'scene',Symbol('scene B'));assert.notEqual(nextApp.layers,app.layers);assert.deepEqual(nextApp.layers,app.layers);app.release();app=null;assert.equal(scene.layers[0].features.length,25);scene.release();scene=null;
  const active=slot.snapshot();await assert.rejects(slot.refresh({...f.value},second.value),{name:'UnpreparableInputError'});await assert.rejects(slot.refresh(f.value,{}),{name:'UnpreparableInputError'});assert.equal(slot.snapshot(),active,'bad refresh preserves the existing admitted geometry');
  slot.retire();nextApp.release();nextApp=null;nextScene.release();nextScene=null;slot.acknowledgeUnmount('app');slot.acknowledgeUnmount('scene');assert.deepEqual(f.governor.diagnostics().used,before);
 }finally{app?.release();scene?.release();nextApp?.release();nextScene?.release();slot?.retire();slot?.acknowledgeUnmount('app');slot?.acknowledgeUnmount('scene');root?.release();first?.release();second?.release();}
}));

test('published unpresented geometry retains queued slots until separate actual surface cleanup ACKs',()=>fixture(async f=>{
 const {prepareOwnedCanonicalRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),{prepareOwnedRecordedDisplayDerivatives}=await liveModule(),{prepareOwnedRecordedGeometrySlot}=await import('../src/owned-recorded-geometry-slot.js');let display,root,slot;
 try{
  display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});const before={...f.governor.diagnostics().used};root=await prepareOwnedRecordedDisplayDerivatives(f.value,display.value,{scope:f.scope,isCurrent:()=>true});slot=await prepareOwnedRecordedGeometrySlot(root,f.value,display.value,{scope:f.scope,isCurrent:()=>true});root=null;slot.publish();slot.retire();assert.ok(f.governor.diagnostics().used.retainedBytes>before.retainedBytes);
  slot.acknowledgeUnmount('app');assert.ok(f.governor.diagnostics().used.retainedBytes>before.retainedBytes);slot.acknowledgeUnmount('scene');assert.deepEqual(f.governor.diagnostics().used,before);
 }finally{slot?.retire();slot?.acknowledgeUnmount('app');slot?.acknowledgeUnmount('scene');root?.release();display?.release();}
}));

test('failed geometry slot admission leaves the caller original producer owned and unchanged',()=>fixture(async f=>{
 const {prepareOwnedCanonicalRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),{prepareOwnedRecordedDisplayDerivatives}=await liveModule(),{prepareOwnedRecordedGeometrySlot}=await import('../src/owned-recorded-geometry-slot.js');let display,root;
 try{
  display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});root=await prepareOwnedRecordedDisplayDerivatives(f.value,display.value,{scope:f.scope,isCurrent:()=>true});const before={...f.governor.diagnostics().used};
  await assert.rejects(prepareOwnedRecordedGeometrySlot(root,f.value,display.value,{scope:f.scope,isCurrent:()=>false}),{name:'AbortError'});assert.equal(root.isCurrent(),true);assert.equal(root.layers[0].features.length,25);assert.deepEqual(f.governor.diagnostics().used,before);
 }finally{root?.release();display?.release();}
}));

test('newer queued geometry refresh cancels its predecessor and cancelled waiter preserves the current receipt',()=>fixture(async f=>{
 const {prepareOwnedCanonicalRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),{prepareOwnedRecordedDisplayDerivatives}=await liveModule(),{prepareOwnedRecordedGeometrySlot}=await import('../src/owned-recorded-geometry-slot.js');let first,second,third,root,slot,blocker,b,c;const cancel=new AbortController();
 try{
  first=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});second=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});third=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});
  root=await prepareOwnedRecordedDisplayDerivatives(f.value,first.value,{scope:f.scope,isCurrent:()=>true});slot=await prepareOwnedRecordedGeometrySlot(root,f.value,first.value,{scope:f.scope,isCurrent:()=>true});root=null;slot.publish();const receipt=slot.snapshot(),before={...f.governor.diagnostics().used},diagnostics=f.scope.ledger.diagnostics();
  blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:0,retainedBytes:diagnostics.capacity.retainedBytes-diagnostics.used.retainedBytes,rowSlots:0,keySlots:0}});await blocker.ready;
  b=slot.refresh(f.value,second.value);b.catch(()=>{});await new Promise(setImmediate);assert.ok(f.scope.ledger.diagnostics().waiting>0);c=slot.refresh(f.value,third.value,{signal:cancel.signal});c.catch(()=>{});await assert.rejects(b,{name:'AbortError'});b=null;cancel.abort();await assert.rejects(c,{name:'AbortError'});c=null;assert.equal(slot.snapshot(),receipt);assert.equal(slot.read(receipt).layers[0].features.length,25);
  blocker.release();blocker.finish();blocker=null;assert.deepEqual(f.governor.diagnostics().used,before);
 }finally{cancel.abort();slot?.retire();await Promise.allSettled([b,c].filter(Boolean));slot?.acknowledgeUnmount('app');slot?.acknowledgeUnmount('scene');blocker?.release();blocker?.finish();root?.release();first?.release();second?.release();third?.release();}
}));

test('admitted replacement Canvas keeps geometry after old actual root cleanup and releases only its own aliases',()=>fixture(async f=>{
 const {prepareOwnedCanonicalRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),{prepareOwnedRecordedDisplayDerivatives}=await liveModule(),{prepareOwnedRecordedGeometrySlot}=await import('../src/owned-recorded-geometry-slot.js');let display,root,slot,oldLease,newLease,oldRoot,newRoot,oldGroup,newGroup;const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function Surface({lease,onGroup}){const node=useRef();useLayoutEffect(()=>{const actual=node.current;onGroup(actual);return()=>{actual.userData={};lease.release();};},[lease]);return React.createElement('group',{ref:node,userData:{layers:lease.layers}});}
 async function mount(lease,onGroup){const canvas={width:20,height:20},mounted=createRoot(canvas);await mounted.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>mounted.render(React.createElement(Surface,{lease,onGroup})));return mounted;}
 try{
  display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});root=await prepareOwnedRecordedDisplayDerivatives(f.value,display.value,{scope:f.scope,isCurrent:()=>true});slot=await prepareOwnedRecordedGeometrySlot(root,f.value,display.value,{scope:f.scope,isCurrent:()=>true});root=null;slot.publish();const receipt=slot.snapshot(),oldOwner=Symbol('old Canvas'),newOwner=Symbol('new Canvas');oldLease=slot.capture(receipt,'scene',oldOwner);oldRoot=await mount(oldLease,node=>{oldGroup=node;});
  const first=slot.prepareCapture(receipt,'scene',newOwner),second=slot.prepareCapture(receipt,'scene',newOwner);[newLease]=await Promise.all([first,second]);assert.equal(await second,newLease);assert.notEqual(oldLease,newLease);assert.equal(slot.capture(receipt,'scene',newOwner),newLease);assert.equal(newLease.layers,oldLease.layers);newRoot=await mount(newLease,node=>{newGroup=node;});
  slot.retire();slot.acknowledgeUnmount('app');display.release();display=null;f.session.release();f.owner.retire();f.governor.dispose();assert.equal(oldLease.isCurrent(),false);assert.equal(newLease.isCurrent(),false);assert.equal(newGroup.userData.layers[0].features.length,25);
  await act(async()=>oldRoot.unmount());oldRoot=null;oldLease=null;assert.deepEqual(oldGroup.userData,{});assert.equal(newGroup.userData.layers[0].features.length,25);assert.ok(f.governor.diagnostics().used.retainedBytes>0,'new actual root still owns its geometry after old cleanup');
  await act(async()=>newRoot.unmount());newRoot=null;newLease=null;assert.deepEqual(newGroup.userData,{});slot.acknowledgeUnmount('scene');assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{if(oldRoot)await act(async()=>oldRoot.unmount());if(newRoot)await act(async()=>newRoot.unmount());oldLease?.release();newLease?.release();slot?.retire();slot?.acknowledgeUnmount('app');slot?.acknowledgeUnmount('scene');root?.release();display?.release();globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}));

test('cancelled queued replacement metadata leaves the old Canvas consumer current and fully owned',()=>fixture(async f=>{
 const {prepareOwnedCanonicalRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),{prepareOwnedRecordedDisplayDerivatives}=await liveModule(),{prepareOwnedRecordedGeometrySlot}=await import('../src/owned-recorded-geometry-slot.js');let display,root,slot,oldLease,newLease,blocker,pending;const controller=new AbortController();
 try{
  display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});root=await prepareOwnedRecordedDisplayDerivatives(f.value,display.value,{scope:f.scope,isCurrent:()=>true});slot=await prepareOwnedRecordedGeometrySlot(root,f.value,display.value,{scope:f.scope,isCurrent:()=>true});root=null;slot.publish();const receipt=slot.snapshot(),oldOwner=Symbol('old'),newOwner=Symbol('new');oldLease=slot.capture(receipt,'scene',oldOwner);const before={...f.governor.diagnostics().used},diagnostics=f.scope.ledger.diagnostics();
  blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:0,retainedBytes:diagnostics.capacity.retainedBytes-diagnostics.used.retainedBytes,rowSlots:0,keySlots:0}});await blocker.ready;pending=slot.prepareCapture(receipt,'scene',newOwner,{signal:controller.signal});pending.then(value=>{newLease=value;},()=>{});await new Promise(setImmediate);assert.ok(f.scope.ledger.diagnostics().waiting>0);controller.abort();await assert.rejects(pending,{name:'AbortError'});pending=null;
  assert.equal(slot.capture(receipt,'scene',oldOwner),oldLease);assert.equal(slot.capture(receipt,'scene',newOwner),null);assert.equal(oldLease.isCurrent(),true);assert.equal(oldLease.layers[0].features.length,25);blocker.release();blocker.finish();blocker=null;assert.deepEqual(f.governor.diagnostics().used,before);
 }finally{controller.abort();slot?.retire();if(pending)await pending.catch(()=>{});oldLease?.release();newLease?.release();slot?.acknowledgeUnmount('app');slot?.acknowledgeUnmount('scene');blocker?.release();blocker?.finish();root?.release();display?.release();}
}));

test('pre-aborted or unknown replacement cannot consume the prepared original surface hold',()=>fixture(async f=>{
 const {prepareOwnedCanonicalRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),{prepareOwnedRecordedDisplayDerivatives}=await liveModule(),{prepareOwnedRecordedGeometrySlot}=await import('../src/owned-recorded-geometry-slot.js');let display,root,slot,lease;
 try{
  display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});root=await prepareOwnedRecordedDisplayDerivatives(f.value,display.value,{scope:f.scope,isCurrent:()=>true});slot=await prepareOwnedRecordedGeometrySlot(root,f.value,display.value,{scope:f.scope,isCurrent:()=>true});root=null;slot.publish();const receipt=slot.snapshot(),owner=Symbol('surface'),before={...f.governor.diagnostics().used},controller=new AbortController();controller.abort();await assert.rejects(slot.prepareCapture(receipt,'scene',owner,{signal:controller.signal}),{name:'AbortError'});await assert.rejects(slot.prepareCapture({},'scene',owner),{name:'AbortError'});assert.deepEqual(f.governor.diagnostics().used,before);lease=slot.capture(receipt,'scene',owner);assert.ok(lease);assert.equal(lease.layers[0].features.length,25);
 }finally{lease?.release();slot?.retire();slot?.acknowledgeUnmount('app');slot?.acknowledgeUnmount('scene');root?.release();display?.release();}
}));
