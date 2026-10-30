import test from 'node:test';
import React,{act,useLayoutEffect} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {Group} from 'three';
extend({Group});
import {useOwnedRecordedPanelRenderer} from '../src/use-owned-recorded-panel-renderer.js';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER,COMPUTATION_RUN_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {prepareOwnedRecordedInspectionPublisher} from '../src/owned-recorded-inspection-publisher.js';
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
const owner=Object.freeze({}),options={owner,isCurrent:()=>true};

for(const origin of ['native','history','recovered','private-entry','private-working'])test('admitted publisher prewarm prepares actual '+origin+' full session without publishing partial UI or compute',async()=>{
 const f=await fixture();let publisher,prepared;try{if(origin==='private-working')await f.privateWorking();publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});assert.equal(store.recordedSelection(),null);const raw=store.acquire('A','optimization:tool:motif','input','private unchanged'),before=store.value(raw);
  prepared=origin==='history'?await publisher.prepareHistory(f.work,1,0,options):origin==='recovered'?await publisher.prepareRecovered('recovered',options):origin==='private-entry'?(f.seedPrivate(),await publisher.preparePrivate('motif',options)):await publisher.prepareSaved(f.work.state.analyses[0],f.work,options);
  assert.equal(prepared.isCurrent(),true);assert.equal(prepared.value.kind,'motif');assert.deepEqual(prepared.value.result,{pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'}]});assert.equal(prepared.value.manifest.workspaceId,'A');assert.equal(store.recordedSelection(),null);assert.equal(store.value(raw),origin==='private-entry'?'{"large":9007199254740993,"same":1,"same":2':before);assert.equal(f.calls.some(([,method])=>method!=='GET'),false);
  prepared.cancel();assert.equal(prepared.value,null);assert.equal(prepared.isCurrent(),false);
 }finally{prepared?.cancel();publisher?.release();f.close();}
});

test('publisher accepts original sourceNull research timeline and rejects native row and prefix clones',async()=>{
 const f=await fixture();let publisher,prepared;try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'research'});prepared=await publisher.prepareSaved(f.work.state.researchRuns[0],f.work,options);assert.equal(prepared.value.readIndex,0);assert.equal(prepared.value.manifest.source,null);assert.equal(Object.hasOwn(prepared.value,'source'),false);assert.deepEqual(prepared.value.result,{all:['original',null]});prepared.cancel();await assert.rejects(publisher.prepareSaved(structuredClone(f.work.state.researchRuns[0]),f.work,options),{name:'UnpreparableInputError'});await assert.rejects(publisher.prepareHistory(structuredClone(f.work),2,0,options),{name:'UnpreparableInputError'});}finally{prepared?.cancel();publisher?.release();f.close();}
});

test('publisher release cancels exact prepared and pending sources while actor ABA never revives a control slot',async()=>{
 const f=await fixture();let publisher,prepared;try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});prepared=await publisher.prepareSaved(f.work.state.analyses[0],f.work,options);store.activateActor('v');store.activateActor('u');assert.equal(publisher.isCurrent(),false);assert.equal(prepared.isCurrent(),false);assert.equal(prepared.value,null);publisher.release();assert.equal(store.recordedSelection(),null);}finally{prepared?.cancel();publisher?.release();f.close();}
});

test('prewarmed publisher captures exact saved source before waiting and preserves it through unrelated native head advance',async()=>{
 const f=await fixture();let publisher,prepared,blocker,pending;try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});const original=f.work,row=original.state.analyses[0],scope=publisher.scope,capacity=scope.ledger.diagnostics().capacity,used=scope.ledger.diagnostics().used;
  blocker=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:capacity.transientBytes-used.transientBytes-128000,retainedBytes:0,rowSlots:0,keySlots:0}});await blocker.ready;pending=publisher.prepareSaved(row,original,options);pending.catch(()=>{});for(let turn=0;turn<30&&!scope.ledger.diagnostics().waiting;turn++)await Promise.resolve();assert.ok(scope.ledger.diagnostics().waiting>0);
  const next={...f.raw,revision:3,state:{...f.raw.state,view:{...f.raw.state.view,center:777}},events:[...f.raw.events,{id:'later-view',revision:3,type:'view',userId:'u',payload:{center:777}}]};globalThis.fetch=async()=>response(next);const advanced=await f.publication.read('/workspaces/A',{isCurrent:()=>true}),accept=f.publication.prepareAccept(advanced);f.workRef.current=advanced;assert.equal(accept.commit(),true);assert.notEqual(advanced.state.analyses[0],row);
  blocker.release();blocker.finish();blocker=null;prepared=await pending;pending=null;assert.equal(prepared.isCurrent(),true);assert.equal(prepared.value.result,row.result);assert.equal(prepared.value.manifest,row.manifest);assert.equal(store.recordedSelection(),null);
 }finally{publisher?.cancelPending();if(pending)try{await pending;}catch{}blocker?.release();blocker?.finish();prepared?.cancel();publisher?.release();f.close();}
});

for(const origin of ['native','history','recovered','private-entry','private-working','private-history'])test('actual '+origin+' publication keeps independent panel App and scene aliases funded until cleanup ACK',async()=>{
 const f=await fixture();let publisher,prepared,committed;try{
  if(origin==='private-working'||origin==='private-history')await f.privateWorking();
  publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});
  if(origin==='private-entry')f.seedPrivate();
  prepared=origin==='history'||origin==='private-history'?await publisher.prepareHistory(f.work,1,0,options):origin==='recovered'?await publisher.prepareRecovered('recovered',options):origin==='private-entry'?await publisher.preparePrivate('motif',options):await publisher.prepareSaved(f.work.state.analyses[0],f.work,options);
  const value=prepared.value,entry=store.acquire('A','optimization','recordInspection',null,{persist:false}),observed=[];
  const unsubscribe=store.subscribe(entry,()=>observed.push([store.value(entry),store.recordedSelection()?.value]));
  committed=prepared.commit(entry,store.receipt(entry));unsubscribe();assert.ok(committed);assert.equal(committed.appChanged,true);assert.deepEqual(observed,[[value,value]],'subscriber sees one coherent panel/App pointer');
  assert.equal(committed.panelRenderer.value,value);assert.equal(committed.appRenderer.value,value);assert.equal(committed.sceneRenderer.value,value);
  assert.equal(store.releaseTransient(entry,value),true);assert.equal(store.recordedSelection().value,value,'Return retains App');
  committed.panelRenderer.release();assert.equal(committed.panelRenderer.value,null);assert.equal(committed.appRenderer.value,value);
  assert.equal(store.releaseRecordedSelection(store.recordedSelection()),true);publisher.release();
  assert.equal(committed.appRenderer.value,value,'canonical replacement and panel unmount do not refund an actual retained App alias');
  assert.ok(f.governor.diagnostics().used.retainedBytes>0);committed.appRenderer.release();assert.equal(committed.sceneRenderer.value,value,'separate scene cleanup is still owed');committed.sceneRenderer.release();assert.equal(prepared.value,null);
 }finally{committed?.panelRenderer.release();committed?.appRenderer?.release();committed?.sceneRenderer?.release();publisher?.release();f.close();}
});

test('retained committed renderer permissions revoke on actor ABA while physical backing waits exact cleanup ACK',async()=>{
 const f=await fixture();let publisher,prepared,committed;try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});prepared=await publisher.prepareSaved(f.work.state.analyses[0],f.work,options);const entry=store.acquire('A','optimization','recordInspection',null,{persist:false});committed=prepared.commit(entry,store.receipt(entry));assert.ok(committed);store.activateActor('v');store.activateActor('u');publisher.release();f.publication.retire();f.governor.dispose();assert.equal(committed.panelRenderer.value,null);assert.equal(committed.appRenderer.value,null);assert.equal(committed.sceneRenderer.value,null);assert.ok(f.governor.diagnostics().used.retainedBytes>0,'permission retirement is not physical cleanup');committed.panelRenderer.release();committed.appRenderer.release();assert.ok(f.governor.diagnostics().used.retainedBytes>0);committed.sceneRenderer.release();assert.deepEqual(f.governor.diagnostics().used,zero);}finally{committed?.panelRenderer.release();committed?.appRenderer?.release();committed?.sceneRenderer?.release();publisher?.release();f.close();}
});

test('failed exact receipt commit keeps previous complete selection and draft untouched',async()=>{
 const f=await fixture();let publisher,first,second,a,b;try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});const entry=store.acquire('A','optimization','recordInspection',null,{persist:false});first=await publisher.prepareSaved(f.work.state.analyses[0],f.work,options);a=first.commit(entry,store.receipt(entry));const original=store.recordedSelection(),receipt=store.receipt(entry);second=await publisher.prepareSaved(f.work.state.analyses[0],f.work,options);store.setWithReceipt(entry,store.value(entry));b=second.commit(entry,receipt);assert.equal(b,null);assert.equal(store.recordedSelection(),original);assert.equal(store.value(entry),original.value);assert.equal(a.appRenderer.value,original.value);second.cancel();store.releaseTransient(entry,original.value);store.releaseRecordedSelection(original);}finally{a?.panelRenderer.release();a?.appRenderer?.release();a?.sceneRenderer?.release();b?.panelRenderer.release();publisher?.release();f.close();}
});

test('actual mounted panel replacement and unmount ACK only its own preheld renderer while App and scene remain',async()=>{
 const f=await fixture(),prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let publisher,root,a,b,first,second;const committed=[];
 function Panel({lease}){const value=useOwnedRecordedPanelRenderer(lease);useLayoutEffect(()=>{committed.push(value);},[value]);return React.createElement('group',{userData:{recordId:value?.recordId}});}
 try{
  publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});const entry=store.acquire('A','optimization','recordInspection',null,{persist:false});
  first=await publisher.prepareSaved(f.work.state.analyses[0],f.work,options);a=first.commit(entry,store.receipt(entry));const firstValue=a.panelRenderer.value;
  const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Panel,{lease:a.panelRenderer})));assert.equal(committed.at(-1),firstValue);
  second=await publisher.prepareSaved(f.work.state.analyses[0],f.work,options);b=second.commit(entry,store.receipt(entry));const secondValue=b.panelRenderer.value;assert.notEqual(firstValue,secondValue);
  assert.equal(committed.at(-1),firstValue,'canonical B publication alone is not an ACK for mounted A');assert.equal(a.panelRenderer.value,firstValue);
  await act(async()=>root.render(React.createElement(Panel,{lease:b.panelRenderer})));assert.equal(committed.at(-1),secondValue);assert.equal(a.panelRenderer.value,null,'real committed replacement ran old passive cleanup');assert.equal(a.appRenderer.value,firstValue,'old App holder still needs separate cleanup');
  store.releaseTransient(entry,secondValue);assert.equal(b.panelRenderer.value,secondValue,'Return cannot refund still-mounted panel');
  await act(async()=>root.unmount());root=null;assert.equal(b.panelRenderer.value,null);assert.equal(b.appRenderer.value,secondValue);assert.equal(b.sceneRenderer.value,secondValue);
  store.releaseRecordedSelection(store.recordedSelection());
 }finally{if(root)await act(async()=>root.unmount());for(const value of [a,b]){value?.panelRenderer.release();value?.appRenderer?.release();value?.sceneRenderer?.release();}publisher?.release();f.close();if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});

for(const legacy of ['null','foreign'])test('actual '+legacy+' manifest publication changes panel only and preserves original App selection',async()=>{
 const f=await fixture();let publisher,first,second,a,b;try{
  publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});const entry=store.acquire('A','optimization','recordInspection',null,{persist:false});first=await publisher.prepareSaved(f.work.state.analyses[0],f.work,options);a=first.commit(entry,store.receipt(entry));const original=store.recordedSelection();
  const events=f.raw.events.map(event=>event.type==='analysis'?{...event,payload:{...event.payload,manifest:legacy==='null'?null:{...event.payload.manifest,workspaceId:'foreign'}}}:event);events.push({id:'view-after',revision:3,type:'view',userId:'u',payload:{center:777}});const changed={...f.raw,revision:3,events,state:events.reduce(applyAction,f.raw.initial)};globalThis.fetch=async()=>response(changed);const work=await f.publication.read('/workspaces/A',{isCurrent:()=>true}),accept=f.publication.prepareAccept(work);f.workRef.current=work;assert.equal(accept.commit(),true);
  second=await publisher.prepareSaved(work.state.analyses[0],work,options);const value=second.value;b=second.commit(entry,store.receipt(entry));assert.ok(b);assert.equal(b.appChanged,false);assert.equal(b.appRenderer,null);assert.equal(b.sceneRenderer,null);assert.equal(store.value(entry),value);assert.equal(store.recordedSelection(),original);assert.equal(a.appRenderer.value,original.value);assert.equal(value.manifest?.workspaceId??null,legacy==='null'?null:'foreign');store.releaseTransient(entry,value);store.releaseRecordedSelection(original);
 }finally{for(const value of [a,b]){value?.panelRenderer.release();value?.appRenderer?.release();value?.sceneRenderer?.release();}publisher?.release();f.close();}
});

test('actual committed PRIVATE App artifact survives Return kind/raw edits while pending old-kind minting is refused',async()=>{
 const f=await fixture();let publisher,prepared,a;try{f.seedPrivate();publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});prepared=await publisher.preparePrivate('motif',options);const entry=store.acquire('A','optimization','recordInspection',null,{persist:false}),value=prepared.value;a=prepared.commit(entry,store.receipt(entry));assert.ok(a);store.releaseTransient(entry,value);a.panelRenderer.release();
  store.set(store.acquire('A','optimization','kind','motif'),'primer');const raw='{"large":9007199254740993,"same":3,"same":4';store.set(store.acquire('A','optimization:tool:motif','input',''),raw);assert.equal(a.appRenderer.value,value);assert.equal(a.sceneRenderer.value,value);assert.equal(store.recordedSelection().value,value);await assert.rejects(publisher.preparePrivate('motif',options),{name:'UnpreparableInputError'});assert.equal(a.appRenderer.value,value);assert.equal(store.value(store.acquire('A','optimization:tool:motif','input','')),raw);store.releaseRecordedSelection(store.recordedSelection());
 }finally{a?.panelRenderer.release();a?.appRenderer?.release();a?.sceneRenderer?.release();publisher?.release();f.close();}
});

test('actual reentrant cross-panel publication preserves successor and every preheld renderer through subscriber failure',async()=>{
 const f=await fixture();let optimization,research,first,second,a,b,unsubscribe;try{
  optimization=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});research=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'research'});
  first=await optimization.prepareSaved(f.work.state.analyses[0],f.work,options);second=await research.prepareSaved(f.work.state.researchRuns[0],f.work,options);const firstValue=first.value,secondValue=second.value,optEntry=store.acquire('A','optimization','recordInspection',null,{persist:false}),researchEntry=store.acquire('A','research','recordInspection',null,{persist:false}),failure=Error('subscriber failed after successor');
  unsubscribe=store.subscribe(optEntry,()=>{assert.equal(store.recordedSelection().value,firstValue);b=second.commit(researchEntry,store.receipt(researchEntry));throw failure;});a=first.commit(optEntry,store.receipt(optEntry));unsubscribe();unsubscribe=null;
  assert.equal(a.notificationError,failure);assert.equal(store.value(optEntry),firstValue);assert.equal(store.value(researchEntry),secondValue);assert.equal(store.recordedSelection().value,secondValue,'outer A cannot overwrite committed reentrant B');assert.equal(a.appRenderer.value,firstValue);assert.equal(b.appRenderer.value,secondValue);assert.equal(b.appRenderer.value.manifest.source,null);
  store.releaseTransient(optEntry,firstValue);store.releaseTransient(researchEntry,secondValue);store.releaseRecordedSelection(store.recordedSelection());
 }finally{unsubscribe?.();for(const value of [a,b]){value?.panelRenderer.release();value?.appRenderer?.release();value?.sceneRenderer?.release();}optimization?.release();research?.release();f.close();}
});
