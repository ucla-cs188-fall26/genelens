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
import {prepareOwnedRecordedInspectionPublisher,readOwnedRecordedInspectionRenderers,readOwnedRecordedInspectionGeometry,claimOwnedRecordedInitialGeometry} from '../src/owned-recorded-inspection-publisher.js';
import {workspaceFieldStore as store} from '../src/workspace-field-owner.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
function response(value,header=WORKSPACE_SHAPE_HEADER){const text=JSON.stringify(value);return new Response(text,{headers:{[header]:JSON.stringify(workspaceJSONShape(text))}});}
async function fixture(){
 store.activateActor(null);store.activateActor('u');const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:null},loadRef={current:0},publication=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()}),previous=globalThis.fetch,calls=[];publication.bindGovernor(governor);
 const initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'fixture',start:100,sequence:'AACCGGTT',tracks:[]}}),result={pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'}]},manifest=finishAnalysisRun(await createAnalysisRun({module:'motif',input:{sequence:initial.sequence,pattern:'CC'},state:initial,workspaceId:'A'}),'completed',{output:result}),events=[{id:'analysis',revision:1,userId:'u',type:'analysis',payload:{kind:'motif',input:manifest.inputs,manifest,result}},{id:'research',revision:2,userId:'u',type:'research',payload:{kind:'metabolic',input:{original:true},manifest:{id:'scenario',workspaceId:'A',module:'metabolic',scope:'scenario',source:null,status:'completed',inputs:{original:true}},result:{all:['original',null]}}}],raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:2,initial,state:events.reduce(applyAction,initial),events};
 const nativeRecord={id:'recovered',workspaceId:'A',userId:'u',action:'optimization',provider:'local-optimizer',input:{kind:'motif',input:{sequence:'AACCGGTT',pattern:'CC'}},context:initial,status:'completed',output:result};
 const fetch=async(url,options={})=>{calls.push([url,options.method??'GET']);return url.includes('/computation-runs/')?response(nativeRecord,COMPUTATION_RUN_SHAPE_HEADER):response(raw);};globalThis.fetch=fetch;
 try{const work=await publication.read('/workspaces/A',{isCurrent:()=>true}),accept=publication.prepareAccept(work);loadRef.current++;workRef.current=work;assert.equal(accept.commit(),true);return {publication,governor,workRef,authRef,raw,calls,fetch,get work(){return workRef.current;},seedPrivate(){store.set(store.acquire('A','optimization','kind','motif'),'motif');for(const [field,value]of [['runManifest',work.state.analyses[0].manifest],['result',work.state.analyses[0].result],['resultInput',work.state.analyses[0].input],['input','{"large":9007199254740993,"same":1,"same":2']])store.set(store.acquire('A','optimization:tool:motif',field,value),value);},async privateWorking(){const request={revision:2,format:'bed',text:'fixture\t1\t2'},next={...raw,revision:3,events:[...raw.events,{id:'import',revision:3,type:'batch',userId:'u',payload:{actions:[]}}]};globalThis.fetch=async()=>{workRef.current={...work};return response({workspace:next});};const ack=await publication.readDocumentTrackImport(work,request,{isCurrent:()=>true}),token=publication.prepareCanonicalAccept(ack.workspace);workRef.current=ack.workspace;assert.equal(token.commit(),true);globalThis.fetch=fetch;},close(){publication.retire();store.activateActor(null);governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}};}catch(error){publication.retire();governor.dispose();globalThis.fetch=previous;throw error;}
}

import {prepareOwnedCanonicalRecordedDisplayState} from '../src/owned-recorded-display-state.js';
import {readOwnedRecordedInspectionDerivative,readOwnedRecordedInspectionDisplay} from '../src/owned-recorded-inspection-publisher.js';
import {readOwnedRecordedDisplayDerivative} from '../src/owned-recorded-live-derivatives.js';
test('publisher geometry surfaces are admitted before canonical publication and remain independently held through replacement cleanup',async()=>{
 const f=await fixture();let publisher,display,committed,extra;let slot,appGeometry,sceneGeometry;
 try{
  publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization',geometrySlots:true,readDisplay:async options=>{display=await prepareOwnedCanonicalRecordedDisplayState(f.work,options);return display.value;}});
  const entry=store.acquire('A','optimization','recordInspection',null,{persist:false}),prepared=await publisher.prepareSaved(f.work.state.analyses[0],f.work,{owner:Object.freeze({}),isCurrent:()=>true}),value=prepared.value;
  assert.equal(readOwnedRecordedInspectionGeometry(value),null,'pending preparation does not authorize a reader');
  let observed=0;const stop=store.subscribeRecordedSelection(()=>{
   const selected=store.recordedSelection()?.value;if(!selected)return;observed++;
   slot=readOwnedRecordedInspectionGeometry(selected);assert.ok(slot?.snapshot());assert.equal(readOwnedRecordedInspectionDerivative(selected),null,'transferred producer is exposed only through independently owned geometry surfaces');
   const renderers=readOwnedRecordedInspectionRenderers(selected);appGeometry=renderers.appRenderer.geometry;sceneGeometry=renderers.sceneRenderer.geometry;
   assert.ok(appGeometry?.isCurrent());assert.ok(sceneGeometry?.isCurrent());assert.equal(appGeometry.layers,sceneGeometry.layers);assert.equal(appGeometry.layers[0].features.length,1);
  });
  try{committed=prepared.commit(entry,store.receipt(entry));}finally{stop();}
  assert.ok(committed);assert.equal(observed,1);assert.equal(readOwnedRecordedInspectionGeometry({...value}),null);
  const firstOwner=Symbol('first pre-layout Canvas'),secondOwner=Symbol('second pre-layout Canvas');
  assert.equal(claimOwnedRecordedInitialGeometry(committed.sceneRenderer,'scene',firstOwner),sceneGeometry);
  assert.equal(claimOwnedRecordedInitialGeometry(committed.sceneRenderer,'scene',firstOwner),sceneGeometry,'same actual incarnation reuses its admitted original');
  assert.equal(claimOwnedRecordedInitialGeometry(committed.sceneRenderer,'scene',secondOwner),null,'second root cannot borrow the first before either layout commit');
  assert.equal(claimOwnedRecordedInitialGeometry({...committed.sceneRenderer},'scene',secondOwner),null);
  assert.equal(claimOwnedRecordedInitialGeometry(committed.appRenderer,'scene',secondOwner),null);
  extra=await slot.prepareCapture(slot.snapshot(),'scene',secondOwner);
  const layers=extra.layers;assert.equal(layers,sceneGeometry.layers);
  store.releaseTransient(entry,value);store.releaseRecordedSelection(store.recordedSelection());
  committed.panelRenderer.release();committed.appRenderer.release();assert.equal(appGeometry.layers,null);assert.equal(sceneGeometry.layers,layers);
  committed.sceneRenderer.release();assert.equal(sceneGeometry.layers,null);assert.equal(readOwnedRecordedInspectionGeometry(value),null);assert.equal(claimOwnedRecordedInitialGeometry(committed.sceneRenderer,'scene',firstOwner),null);
  assert.equal(extra.isCurrent(),false,'publisher cleanup retires use without pretending replacement aliases cleared');
  assert.equal(extra.layers,layers,'replacement retains its exact source backing until its own cleanup');
  publisher.release();publisher=null;display.release();display=null;f.publication.retire();store.activateActor(null);f.governor.dispose();
  assert.ok(f.governor.diagnostics().used.retainedBytes>0);extra.release();assert.equal(extra.layers,null);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{extra?.release();committed?.panelRenderer.release();committed?.appRenderer.release();committed?.sceneRenderer.release();publisher?.release();display?.release();f.close();}
});

test('cancelled prepared publisher geometry leaves no unpresented surface holds',async()=>{
 const f=await fixture();let publisher,display;
 try{
  publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization',geometrySlots:true,readDisplay:async options=>{display=await prepareOwnedCanonicalRecordedDisplayState(f.work,options);return display.value;}});
  const prepared=await publisher.prepareSaved(f.work.state.analyses[0],f.work,{owner:Object.freeze({}),isCurrent:()=>true});
  assert.equal(store.recordedSelection(),null);prepared.cancel();publisher.release();publisher=null;display.release();display=null;
  f.publication.retire();store.activateActor(null);f.governor.dispose();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{publisher?.release();display?.release();f.close();}
});

for(const panel of ['optimization','research'])test('publisher preholds actual '+panel+' display derivatives before canonical listeners',async()=>{
 const f=await fixture();let publisher,display,prepared,committed;try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel,readDisplay:async options=>{display=await prepareOwnedCanonicalRecordedDisplayState(f.work,options);return display.value;}});const row=f.work.state[panel==='research'?'researchRuns':'analyses'][0],entry=store.acquire('A',panel,'recordInspection',null,{persist:false});prepared=await publisher.prepareSaved(row,f.work,{owner:Object.freeze({}),isCurrent:()=>true});const value=prepared.value,seen=[];const stop=store.subscribeRecordedSelection(()=>{const selected=store.recordedSelection()?.value,handle=readOwnedRecordedInspectionDerivative(selected),token=readOwnedRecordedInspectionDisplay(selected);seen.push(readOwnedRecordedDisplayDerivative(handle,selected,token,publisher.scope));});committed=prepared.commit(entry,store.receipt(entry));stop();assert.ok(committed);assert.equal(seen.length,1);assert.ok(seen[0],'actual funded derivative is ready BEFORE any App observer');assert.equal(seen[0].isCurrent(),true,'commit does not retire the derivative candidate');assert.deepEqual(seen[0].layers,panel==='research'?[]:[{...seen[0].layers[0]}]);if(panel==='optimization')assert.equal(seen[0].layers[0].features.length,1);else assert.equal(value.manifest.source,null);store.releaseTransient(entry,value);store.releaseRecordedSelection(store.recordedSelection());
 }finally{prepared?.cancel();committed?.panelRenderer.release();committed?.appRenderer?.release();committed?.sceneRenderer?.release();publisher?.release();display?.release();f.close();}
});
test('configured invalid display refuses without replacing previous App output or falling back to legacy adapters',async()=>{
 const f=await fixture();let publisher,display,a,first,second;let invalid=false;try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization',readDisplay:async options=>{if(invalid)return {};display=await prepareOwnedCanonicalRecordedDisplayState(f.work,options);return display.value;}});const row=f.work.state.analyses[0],entry=store.acquire('A','optimization','recordInspection',null,{persist:false});first=await publisher.prepareSaved(row,f.work,{owner:Object.freeze({}),isCurrent:()=>true});a=first.commit(entry,store.receipt(entry));const previous=store.recordedSelection(),raw=store.value(entry);invalid=true;await assert.rejects(publisher.prepareSaved(row,f.work,{owner:Object.freeze({}),isCurrent:()=>true}),{name:'UnpreparableInputError'});assert.equal(store.recordedSelection(),previous);assert.equal(store.value(entry),raw);assert.ok(a.appRenderer.value);store.releaseTransient(entry,raw);store.releaseRecordedSelection(previous);
 }finally{first?.cancel();second?.cancel();a?.panelRenderer.release();a?.appRenderer.release();a?.sceneRenderer.release();publisher?.release();display?.release();f.close();}
});

test('SESSION read-index wrapper never reacquires App geometry and preserves exact prior App',async()=>{
 const f=await fixture();let publisher,display,a,b;let calls=0,fail=false;try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'research',readDisplay:async options=>{calls++;if(fail)throw Error('App geometry must not be requested');display=await prepareOwnedCanonicalRecordedDisplayState(f.work,options);return display.value;}});const owner=Object.freeze({}),options={owner,isCurrent:()=>true},entry=store.acquire('A','research','recordInspection',null,{persist:false}),first=await publisher.prepareSaved(f.work.state.researchRuns[0],f.work,options);a=first.commit(entry,store.receipt(entry));const selected=store.recordedSelection(),original=store.value(entry);fail=true;const next=await publisher.prepareReadIndex(original,0,options);b=next.commit(entry,store.receipt(entry));assert.ok(b);assert.equal(b.appChanged,false);assert.equal(calls,1);assert.equal(store.recordedSelection(),selected);assert.equal(store.value(entry).result,original.result);store.releaseTransient(entry,store.value(entry));store.releaseRecordedSelection(selected);
 }finally{for(const value of [a,b]){value?.panelRenderer.release();value?.appRenderer?.release();value?.sceneRenderer?.release();}publisher?.release();display?.release();f.close();}
});
for(const variant of ['null','foreign'])test('actual '+variant+' manifest App NOOP does not require display admission',async()=>{
 const f=await fixture();let publisher,committed;let calls=0;try{const events=f.raw.events.map(event=>event.type==='analysis'?{...event,payload:{...event.payload,manifest:variant==='null'?null:{...event.payload.manifest,workspaceId:'foreign'}}}:event),next={...f.raw,revision:3,events:[...events,{id:'view-next',revision:3,type:'view',payload:{center:777}}]};next.state=next.events.reduce(applyAction,next.initial);globalThis.fetch=async()=>response(next);const work=await f.publication.read('/workspaces/A',{isCurrent:()=>true}),accept=f.publication.prepareAccept(work);f.workRef.current=work;assert.equal(accept.commit(),true);publisher=await prepareOwnedRecordedInspectionPublisher({workspace:work,publicationOwner:f.publication,panel:'optimization',readDisplay:async()=>{calls++;throw Error('NOOP must not acquire App geometry');}});const entry=store.acquire('A','optimization','recordInspection',null,{persist:false}),prepared=await publisher.prepareSaved(work.state.analyses[0],work,{owner:Object.freeze({}),isCurrent:()=>true});committed=prepared.commit(entry,store.receipt(entry));assert.ok(committed);assert.equal(committed.appChanged,false);assert.equal(calls,0);assert.equal(store.recordedSelection(),null);assert.equal(store.value(entry).manifest?.workspaceId??null,variant==='null'?null:'foreign');store.releaseTransient(entry,store.value(entry));
 }finally{committed?.panelRenderer.release();publisher?.release();f.close();}
});

test('canceling one display waiter leaves the independent pose cache funded/current for its successor',async()=>{
 const f=await fixture();let publisher,display,committed,pending;let resolve,called=false;const gate=new Promise(done=>{resolve=done;});try{const scope=f.publication.readRunInspectionSupport(f.work).scope;display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope,isCurrent:()=>true});publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization',readDisplay:()=>{called=true;return gate;}});const before={...f.governor.diagnostics().used},row=f.work.state.analyses[0],owner=Object.freeze({}),controller=new AbortController();pending=publisher.prepareSaved(row,f.work,{owner,isCurrent:()=>true,signal:controller.signal});pending.catch(()=>{});await new Promise(setImmediate);assert.equal(called,true);controller.abort();await assert.rejects(pending,{name:'AbortError'});pending=null;assert.equal(display.isCurrent(),true);assert.deepEqual(f.governor.diagnostics().used,before,'only the canceled candidate is refunded');resolve(display.value);const next=await publisher.prepareSaved(row,f.work,{owner,isCurrent:()=>true}),entry=store.acquire('A','optimization','recordInspection',null,{persist:false});committed=next.commit(entry,store.receipt(entry));assert.ok(committed);assert.ok(readOwnedRecordedInspectionDerivative(store.recordedSelection().value).isCurrent());store.releaseTransient(entry,store.value(entry));store.releaseRecordedSelection(store.recordedSelection());
 }finally{resolve(display?.value);if(pending)await pending.catch(()=>{});committed?.panelRenderer.release();committed?.appRenderer.release();committed?.sceneRenderer.release();publisher?.release();display?.release();f.close();}
});

import {createOwnedPrivateAppInspection} from '../src/create-owned-private-app-inspection.js';
for(const geometrySlots of [false,true])test('latest genuine private completion rebases geometry after its own native head ACK without replacing draft or resubmitting science (slots '+geometrySlots+')',async()=>{
 const f=await fixture();let publisher,a;const roots=[];let advance=false,reads=0;
 try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization',geometrySlots,readDisplay:async options=>{reads++;const root=await prepareOwnedCanonicalRecordedDisplayState(f.work,options);roots.push(root);if(advance){advance=false;const event={id:'own-run-ack',revision:3,type:'analysis',userId:'u',payload:{kind:'motif',input,result,manifest}},next={...f.raw,revision:3,events:[...f.raw.events,event]};next.state=next.events.reduce(applyAction,next.initial);globalThis.fetch=async()=>response(next);const work=await f.publication.read('/workspaces/A',{isCurrent:()=>true}),accept=f.publication.prepareAccept(work);f.workRef.current=work;assert.equal(accept.commit(),true);}return root.value;}});
 const row=f.work.state.analyses[0],entry=store.acquire('A','optimization','recordInspection',null,{persist:false}),old=await publisher.prepareSaved(row,f.work,{owner:Object.freeze({}),isCurrent:()=>true});a=old.commit(entry,store.receipt(entry));const oldPanel=store.value(entry);f.seedPrivate();const result={pattern:'GG',hits:[{start:4,end:6,strand:'+',sequence:'GG'}]},input={sequence:f.work.state.sequence,pattern:'GG'},manifest=finishAnalysisRun(await createAnalysisRun({module:'motif',input,state:f.work.state,workspaceId:'A'}),'completed',{output:result});
 for(const [field,value] of [['runManifest',manifest],['result',result],['resultInput',input]])store.set(store.acquire('A','optimization:tool:motif',field,value),value);const rawEntry=store.acquire('A','optimization:tool:motif','input',''),raw=store.value(rawEntry),errors=[],inspect=createOwnedPrivateAppInspection({publisher,owner:Object.freeze({}),readIntent:()=>intent,isCurrent:()=>true,onError:error=>errors.push(error)}),intent=Symbol('current completed run');advance=true;
 assert.equal(await inspect(manifest,result),true,'same latest intent must survive its own unrelated native head advance');assert.deepEqual(store.recordedSelection().value.manifest,manifest);assert.deepEqual(store.recordedSelection().value.result,result);assert.equal(store.value(entry),oldPanel);assert.equal(store.value(rawEntry),raw);assert.equal(errors.length,0);assert.ok(reads>=3,'retired display is replaced only by a fresh authentic current display');
 const completed=readOwnedRecordedInspectionRenderers(store.recordedSelection().value);if(geometrySlots){assert.ok(readOwnedRecordedInspectionGeometry(store.recordedSelection().value)?.snapshot());assert.equal(completed.appRenderer.geometry.layers,completed.sceneRenderer.geometry.layers);assert.equal(completed.sceneRenderer.geometry.layers[0].features[0].start,manifest.source.start0+4);}store.releaseTransient(entry,oldPanel);store.releaseRecordedSelection(store.recordedSelection());completed?.appRenderer.release();completed?.sceneRenderer.release();
 }finally{const latest=readOwnedRecordedInspectionRenderers(store.recordedSelection()?.value);store.releaseRecordedSelection(store.recordedSelection());latest?.appRenderer?.release();latest?.sceneRenderer?.release();for(const value of [a]){value?.panelRenderer.release();value?.appRenderer.release();value?.sceneRenderer.release();}publisher?.release();for(const root of roots)root.release();f.close();}
});

test('retired display provenance recognizes only exact constructor identity and never renews a body reader',async()=>{
 const f=await fixture();let display;
 try{
  const {hasOwnedRecordedDisplayOrigin,readOwnedRecordedDisplayState}=await import('../src/owned-recorded-display-state.js'),scope=f.publication.readRunInspectionSupport(f.work).scope;
  display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope,isCurrent:()=>true});const token=display.value;assert.equal(hasOwnedRecordedDisplayOrigin(token,scope),true);display.release();display=null;assert.equal(hasOwnedRecordedDisplayOrigin(token,scope),true);assert.equal(readOwnedRecordedDisplayState(token,scope),null);assert.equal(hasOwnedRecordedDisplayOrigin({...token},scope),false);assert.equal(hasOwnedRecordedDisplayOrigin(token,{...scope}),false);
  let traps=0;const unknown=new Proxy({},{get(){traps++;throw Error('unknown body');},getOwnPropertyDescriptor(){traps++;throw Error('unknown metadata');}});assert.equal(hasOwnedRecordedDisplayOrigin(unknown,scope),false);assert.equal(traps,0);
 }finally{display?.release();f.close();}
});

test('repeating an authentic retired display refuses rather than looping or falling back',async()=>{
 const f=await fixture();let display,publisher;let reads=0;
 try{
  const scope=f.publication.readRunInspectionSupport(f.work).scope;display=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope,isCurrent:()=>true});const token=display.value;display.release();display=null;
  publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization',readDisplay:()=>{reads++;return token;}});const before={...f.governor.diagnostics().used},selection=store.recordedSelection();
  await assert.rejects(publisher.prepareSaved(f.work.state.analyses[0],f.work,{owner:Object.freeze({}),isCurrent:()=>true}),{name:'UnpreparableInputError'});assert.equal(reads,2);assert.equal(store.recordedSelection(),selection);assert.deepEqual(f.governor.diagnostics().used,before);
 }finally{publisher?.release();display?.release();f.close();}
});

test('latest private completion survives a genuine Main cache read retired before it can return a display token',async()=>{
 const {prepareOwnedRecordedDisplayCache,isOwnedRecordedDisplayReadRetirement}=await import('../src/owned-recorded-display-cache.js');const f=await fixture();let publisher,cache,old,completed,staged,accept,advance=false,reads=0,retirements=0;const actor=new AbortController();let frame={key:Symbol('original'),workspace:f.work,historyIndex:null};
 try{
  publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization',readDisplay:options=>{
   reads++;const reading=cache.read(options).catch(error=>{if(isOwnedRecordedDisplayReadRetirement(error,publisher.scope))retirements++;throw error;});
   if(advance){advance=false;f.workRef.current=staged;assert.equal(accept.commit(),true);frame={key:Symbol('own native ACK'),workspace:f.work,historyIndex:null};}return reading;
  }});
  cache=await prepareOwnedRecordedDisplayCache({publisher,readFrame:()=>frame,signal:actor.signal});const row=f.work.state.analyses[0],entry=store.acquire('A','optimization','recordInspection',null,{persist:false}),pending=await publisher.prepareSaved(row,f.work,{owner:Object.freeze({}),isCurrent:()=>true});old=pending.commit(entry,store.receipt(entry));const panel=store.value(entry);cache.acknowledge(frame.key);f.seedPrivate();
  const input={sequence:f.work.state.sequence,pattern:'GG'},result={pattern:'GG',hits:[{start:4,end:6,strand:'+',sequence:'GG'}]},manifest=finishAnalysisRun(await createAnalysisRun({module:'motif',input,state:f.work.state,workspaceId:'A'}),'completed',{output:result});for(const [field,value]of [['runManifest',manifest],['result',result],['resultInput',input]])store.set(store.acquire('A','optimization:tool:motif',field,value),value);
  const event={id:'staged-own-ack',revision:3,type:'analysis',userId:'u',payload:{kind:'motif',input,result,manifest}},next={...f.raw,revision:3,events:[...f.raw.events,event]};next.state=next.events.reduce(applyAction,next.initial);globalThis.fetch=async()=>response(next);staged=await f.publication.read('/workspaces/A',{isCurrent:()=>true});accept=f.publication.prepareAccept(staged);
  frame={key:Symbol('before own ACK'),workspace:f.work,historyIndex:null};const raw=store.inspectDeclaredField('A','optimization:tool:motif','input').value,errors=[],intent=Symbol('same completed input'),inspect=createOwnedPrivateAppInspection({publisher,owner:Object.freeze({}),readIntent:()=>intent,isCurrent:()=>true,onError:error=>errors.push(error)});advance=true;
  assert.equal(await inspect(manifest,result),true);assert.equal(retirements,1,'the real cache rejected before exposing a stale token');assert.equal(reads,3);assert.deepEqual(store.recordedSelection().value.result,result);assert.equal(store.value(entry),panel);assert.equal(store.inspectDeclaredField('A','optimization:tool:motif','input').value,raw);assert.deepEqual(errors,[]);
  completed=readOwnedRecordedInspectionRenderers(store.recordedSelection().value);store.releaseTransient(entry,panel);store.releaseRecordedSelection(store.recordedSelection());
 }finally{const latest=readOwnedRecordedInspectionRenderers(store.recordedSelection()?.value);store.releaseRecordedSelection(store.recordedSelection());for(const value of [old,completed,latest]){value?.panelRenderer?.release();value?.appRenderer?.release();value?.sceneRenderer?.release();}cache?.release();actor.abort();publisher?.release();f.close();}
});
