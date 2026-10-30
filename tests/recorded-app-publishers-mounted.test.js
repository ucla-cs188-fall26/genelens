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
 try{const work=await publication.read('/workspaces/A',{isCurrent:()=>true}),accept=publication.prepareAccept(work);loadRef.current++;workRef.current=work;assert.equal(accept.commit(),true);return {publication,governor,workRef,authRef,raw,calls,fetch,get work(){return workRef.current;},seedPrivate(){store.set(store.acquire('A','optimization','kind','motif'),'motif');for(const [field,value]of [['runManifest',work.state.analyses[0].manifest],['result',work.state.analyses[0].result],['resultInput',work.state.analyses[0].input],['input','{"large":9007199254740993,"same":1,"same":2']])store.set(store.acquire('A','optimization:tool:motif',field,value),value);},async privateWorking(){const request={revision:2,format:'bed',text:'fixture\t1\t2'},next={...raw,revision:3,events:[...raw.events,{id:'import',revision:3,type:'batch',userId:'u',payload:{actions:[]}}]};globalThis.fetch=async()=>{workRef.current={...work};return response({workspace:next});};const ack=await publication.readDocumentTrackImport(work,request,{isCurrent:()=>true}),token=publication.prepareCanonicalAccept(ack.workspace);workRef.current=ack.workspace;assert.equal(token.commit(),true);globalThis.fetch=fetch;},close(){publication.retire();store.activateActor(null);governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}};}catch(error){publication.retire();governor.dispose();globalThis.fetch=previous;throw error;}
}

import {useRecordedInspectionPublishers} from '../src/use-recorded-inspection-publishers.js';
import {isOwnedRecordedInspectionPublisher} from '../src/owned-recorded-inspection-publisher.js';
import {prepareOwnedCanonicalRecordedDisplayState} from '../src/owned-recorded-display-state.js';

test('cold App publisher hook accepts an absent owner without reading workspace or exposing a cohort',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root;const observations=[];
 function Host({owner}){const value=useRecordedInspectionPublishers({owner,readWorkspace:()=>{throw Error('An absent owner cannot read workspace payload.');},publicationOwner:null});useLayoutEffect(()=>{observations.push(value);},[value]);return React.createElement('group');}
 try{const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Host,{})));assert.deepEqual(observations,[null]);await act(async()=>root.render(React.createElement(Host,{owner:null})));assert.deepEqual(observations,[null]);}
 finally{if(root)await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('actual publisher hook replaces an unchanged owner cohort when geometry admission policy changes',async()=>{
 const f=await fixture(),previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let root,committed;const observations=[],errors=[],displays=[],owner=Object.freeze({});
 function Host({geometrySlots}){
  const value=useRecordedInspectionPublishers({owner,geometrySlots,readWorkspace:()=>f.work,publicationOwner:f.publication,onError:error=>errors.push(error),readDisplay:async options=>{const display=await prepareOwnedCanonicalRecordedDisplayState(f.work,options);displays.push(display);return display.value;}});
  useLayoutEffect(()=>{observations.push({geometrySlots,value});},[geometrySlots,value]);return React.createElement('group');
 }
 try{
  const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Host,{geometrySlots:false})));const first=observations.at(-1).value;assert.ok(first);
  await act(async()=>root.render(React.createElement(Host,{geometrySlots:true})));const second=observations.at(-1).value;assert.ok(second);assert.notEqual(first,second);
  assert.equal(first.optimization.isCurrent(),false);assert.equal(first.research.isCurrent(),false);
  assert.ok(observations.some(item=>item.geometrySlots&&item.value===null),'old policy cannot flash as the new admitted cohort');
  const entry=store.acquire('A','optimization','recordInspection',null,{persist:false}),pending=await second.optimization.prepareSaved(f.work.state.analyses[0],f.work,{owner:Object.freeze({}),isCurrent:()=>true});
  committed=pending.commit(entry,store.receipt(entry));assert.ok(committed.appRenderer.geometry?.isCurrent());assert.equal(committed.appRenderer.geometry.layers,committed.sceneRenderer.geometry.layers);
  store.releaseTransient(entry,committed.panelRenderer.value);store.releaseRecordedSelection(store.recordedSelection());
  committed.panelRenderer.release();committed.appRenderer.release();committed.sceneRenderer.release();
  await act(async()=>root.unmount());root=null;assert.equal(second.optimization.isCurrent(),false);assert.deepEqual(errors,[]);
 }finally{if(root)await act(async()=>root.unmount());committed?.panelRenderer.release();committed?.appRenderer.release();committed?.sceneRenderer.release();for(const display of displays)display.release();f.close();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('actual App publisher hook prewarms both authentic original panels and retires the old owner cohort',async()=>{
 const f=await fixture(),previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root;const observations=[],errors=[],a=Object.freeze({}),b=Object.freeze({});
 function Host({owner}){const value=useRecordedInspectionPublishers({owner,readWorkspace:()=>f.work,publicationOwner:f.publication,onError:error=>errors.push(error)});useLayoutEffect(()=>{observations.push({owner,value});},[owner,value]);return React.createElement('group');}
 try{const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
 await act(async()=>root.render(React.createElement(Host,{owner:a})));const first=observations.at(-1).value;assert.ok(first);assert.equal(isOwnedRecordedInspectionPublisher(first.optimization),true);assert.equal(isOwnedRecordedInspectionPublisher(first.research),true);
 await act(async()=>root.render(React.createElement(Host,{owner:b})));const second=observations.at(-1).value;assert.ok(second);assert.notEqual(second,first);assert.equal(first.optimization.isCurrent(),false);assert.equal(first.research.isCurrent(),false);assert.equal(second.optimization.isCurrent(),true);assert.deepEqual(errors,[]);
 await act(async()=>root.unmount());root=null;assert.equal(second.optimization.isCurrent(),false);assert.equal(second.research.isCurrent(),false);
 }finally{if(root)await act(async()=>root.unmount());f.close();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

import {useOwnedRecordedAppSelection} from '../src/use-owned-recorded-app-renderer.js';
test('actual App and scene commits acknowledge skipped selections without releasing the still-presented result early',async()=>{
 const f=await fixture(),previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root,publisher;const completed=[],observed=[];
 function Host({publishers}){const app=useOwnedRecordedAppSelection(publishers,'app'),scene=useOwnedRecordedAppSelection(publishers,'scene');useLayoutEffect(()=>{observed.push([app,scene]);},[app,scene]);return React.createElement('group');}
 try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});const publishers=Object.freeze({optimization:publisher,research:null}),entry=store.acquire('A','optimization','recordInspection',null,{persist:false}),options={owner:Object.freeze({}),isCurrent:()=>true};
 const prepare=async()=>{const pending=await publisher.prepareSaved(f.work.state.analyses[0],f.work,options);const result=pending.commit(entry,store.receipt(entry));completed.push(result);return result;};
 const a=await prepare(),original=a.appRenderer.value,canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Host,{publishers})));assert.deepEqual(observed.at(-1),[original,original]);
 const pendingB=await publisher.prepareSaved(f.work.state.analyses[0],f.work,options);let skipped;await act(async()=>{const b=pendingB.commit(entry,store.receipt(entry));completed.push(b);skipped=b.appRenderer.value;assert.equal(a.appRenderer.value,original);assert.equal(a.sceneRenderer.value,original);store.releaseRecordedSelection(store.recordedSelection());store.releaseTransient(entry,b.panelRenderer.value);});assert.equal(observed.some(([value])=>value===skipped),false,'B never reached an actual App layout commit');
 assert.deepEqual(observed.at(-1),[null,null]);for(const result of completed){assert.equal(result.appRenderer.value,null);assert.equal(result.sceneRenderer.value,null);result.panelRenderer.release();}
 await act(async()=>root.unmount());root=null;
 }finally{if(root)await act(async()=>root.unmount());for(const result of completed){result.panelRenderer.release();result.appRenderer.release();result.sceneRenderer.release();}publisher?.release();f.close();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('typed private completion replaces App alone while preserving the independent recorded panel and exact editable draft',async()=>{
 const f=await fixture();let publisher,a,b;try{f.seedPrivate();publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});const owner=Object.freeze({}),options={owner,isCurrent:()=>true},entry=store.acquire('A','optimization','recordInspection',null,{persist:false}),rawEntry=store.acquire('A','optimization:tool:motif','input',''),raw=store.value(rawEntry);
 const first=await publisher.prepareSaved(f.work.state.analyses[0],f.work,options);a=first.commit(entry,store.receipt(entry));const recordedPanel=store.value(entry),oldSelection=store.recordedSelection();
 const completed=await publisher.preparePrivate('motif',options);b=completed.commitApp(oldSelection.receipt);assert.ok(b);assert.equal(b.panelRenderer,null);assert.equal(store.value(entry),recordedPanel,'completion does not replace the recorded panel');assert.equal(store.value(rawEntry),raw,'completion does not normalize or replace private text');assert.equal(store.recordedSelection().value,b.appRenderer.value);assert.notEqual(store.recordedSelection(),oldSelection);assert.equal(a.panelRenderer.value,recordedPanel);assert.equal(a.appRenderer.value,recordedPanel,'old actual App alias still awaits its own cleanup');
 store.releaseTransient(entry,recordedPanel);store.releaseRecordedSelection(store.recordedSelection());
 }finally{for(const value of [a,b]){value?.panelRenderer?.release();value?.appRenderer?.release();value?.sceneRenderer?.release();}publisher?.release();f.close();}
});

test('actual research private completion uses original manifest inputs without a synthetic resultInput field or read-index reset',async()=>{
 const f=await fixture();let publisher,committed;try{const row=f.work.state.researchRuns[0],scope='research:tool:metabolic';store.set(store.acquire('A','research','kind','metabolic'),'metabolic');for(const [field,value]of [['runManifest',row.manifest],['result',row.result],['input','{unfinished research draft'],['readIndex',7]])store.set(store.acquire('A',scope,field,value),value);
 publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'research'});const pending=await publisher.preparePrivate('metabolic',{owner:Object.freeze({}),isCurrent:()=>true});committed=pending.commitApp();assert.ok(committed);assert.equal(committed.appRenderer.value.manifest.source,null);assert.deepEqual(committed.appRenderer.value.resultInput,{original:true});assert.deepEqual(committed.appRenderer.value.result,{all:['original',null]});assert.equal(store.value(store.acquire('A',scope,'readIndex',0)),7);assert.equal(store.value(store.acquire('A',scope,'input','')),'{unfinished research draft');assert.equal(store.inspectDeclaredField('A',scope,'resultInput'),null);store.releaseRecordedSelection(store.recordedSelection());
 }finally{committed?.appRenderer.release();committed?.sceneRenderer.release();publisher?.release();f.close();}
});

test('retained canonical selection packet clears its own biological payload before the last funding refund',async()=>{
 const f=await fixture();let publisher,committed;try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});const entry=store.acquire('A','optimization','recordInspection',null,{persist:false}),pending=await publisher.prepareSaved(f.work.state.analyses[0],f.work,{owner:Object.freeze({}),isCurrent:()=>true});committed=pending.commit(entry,store.receipt(entry));const snapshot=store.recordedSelection();assert.ok(snapshot.value);store.releaseTransient(entry,snapshot.value);store.releaseRecordedSelection(snapshot);committed.panelRenderer.release();committed.appRenderer.release();committed.sceneRenderer.release();publisher.release();f.publication.retire();f.governor.dispose();assert.deepEqual(f.governor.diagnostics().used,zero);assert.equal(snapshot.value,null,'a released canonical API packet must not retain the original immutable session after refund');
 }finally{committed?.panelRenderer.release();committed?.appRenderer.release();committed?.sceneRenderer.release();publisher?.release();f.close();}
});

import RecordedSceneConsumer from '../src/RecordedSceneConsumer.js';
test('actual Canvas child holds its presented scene alias until its own root unmount',async()=>{
 const f=await fixture(),previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root,publisher,result;
 try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});const entry=store.acquire('A','optimization','recordInspection',null,{persist:false}),pending=await publisher.prepareSaved(f.work.state.analyses[0],f.work,{owner:Object.freeze({}),isCurrent:()=>true});result=pending.commit(entry,store.receipt(entry));const original=result.sceneRenderer.value,canvas={width:10,height:10};
 root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(RecordedSceneConsumer,{publishers:{optimization:publisher}})));
 await act(async()=>{store.releaseRecordedSelection(store.recordedSelection());store.releaseTransient(entry,result.panelRenderer.value);result.panelRenderer.release();result.appRenderer.release();assert.equal(result.sceneRenderer.value,original,'App and panel cleanup cannot acknowledge the actual scene root');root.unmount();});root=null;await Promise.resolve();assert.equal(result.sceneRenderer.value,null);
 }finally{if(root)await act(async()=>root.unmount());result?.panelRenderer.release();result?.appRenderer.release();result?.sceneRenderer.release();publisher?.release();f.close();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
