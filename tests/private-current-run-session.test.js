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

import {createWorkspaceNavigation} from '../src/workspace-navigation.js';
import {prepareOwnedPrivateCurrentRunSession,prepareOwnedSavedRunSession} from '../src/owned-recorded-run-session.js';
async function retireNativeGeneration(f){const navigation=createWorkspaceNavigation({work:f.work,user:{id:'u'},state:f.work.state,historyIndex:null,workRef:f.workRef,statusIdentity:f.statusRef,loadGeneration:f.loadRef,navigationPreviewRef:{current:null},publicationOwner:f.publication,documentOpenRead:{current:null},readCommittedDraftAcceptance:()=>({historyIndex:null})}),root=await navigation.prepareRecordedBrowseIntent({genome:'hg38',chrom:'chr2',start:10,end:20});f.loadRef.current++;assert.equal(root.activate(f.loadRef.current),true);return root;}
test('actual Saved row remains inspectable through dedicated PRIVATE current-body session after native generation retirement',async()=>{
 const f=await fixture();let publisher,root,committed;try{f.seedPrivate();publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});root=await retireNativeGeneration(f);const row=f.work.state.analyses[0],scope=publisher.scope;assert.equal(f.publication.readSupport(f.work),null);assert.equal(publisher.ownsWorkspaceSource(f.work),true);await assert.rejects(prepareOwnedSavedRunSession(row,f.work,{scope,owner:Object.freeze({}),isCurrent:()=>true}),{name:'UnpreparableInputError'});const pending=await publisher.prepareSaved(row,f.work,{owner:Object.freeze({}),isCurrent:()=>true}),entry=store.acquire('A','optimization','recordInspection',null,{persist:false});committed=pending.commit(entry,store.receipt(entry));assert.ok(committed);assert.equal(store.value(entry).result,row.result);assert.equal(store.value(store.acquire('A','optimization:tool:motif','input','')),'{"large":9007199254740993,"same":1,"same":2');assert.equal(f.publication.readSupport(f.work),null,'private artifact cannot renew native generation proof');store.releaseTransient(entry,store.value(entry));store.releaseRecordedSelection(store.recordedSelection());
 }finally{committed?.panelRenderer.release();committed?.appRenderer.release();committed?.sceneRenderer.release();publisher?.release();root?.release();f.close();}
});
test('PRIVATE current-session wrapper refuses unknown Proxy body before metadata and cloned row before JSON',async()=>{
 const f=await fixture();let publisher,root;try{publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});root=await retireNativeGeneration(f);const row=f.work.state.analyses[0],scope=publisher.scope;let traps=0;const fake=new Proxy({},{getOwnPropertyDescriptor(){traps++;throw Error('unowned metadata');},get(){traps++;throw Error('unowned field');}});assert.equal(publisher.ownsWorkspaceSource(fake),false);await assert.rejects(prepareOwnedPrivateCurrentRunSession(row,fake,{scope,owner:Object.freeze({}),isCurrent:()=>true}),{name:'UnpreparableInputError'});assert.equal(traps,0);await assert.rejects(publisher.prepareSaved({...row},f.work,{owner:Object.freeze({}),isCurrent:()=>true}),{name:'UnpreparableInputError'});assert.equal(f.publication.readSupport(f.work),null);
 }finally{publisher?.release();root?.release();f.close();}
});

test('inspection publishers can initialize after navigation generation retirement and prepare the actual private result',async()=>{
 const f=await fixture();let publisher,root,pending;
 try{
  f.seedPrivate();root=await retireNativeGeneration(f);assert.equal(f.publication.readSupport(f.work),null);
  publisher=await prepareOwnedRecordedInspectionPublisher({workspace:f.work,publicationOwner:f.publication,panel:'optimization'});
  assert.equal(publisher.isCurrent(),true);pending=await publisher.preparePrivate('motif',{owner:Object.freeze({}),isCurrent:()=>true});
  assert.deepEqual(pending.value.manifest,f.work.state.analyses[0].manifest);assert.deepEqual(pending.value.result,f.work.state.analyses[0].result);
  assert.equal(f.publication.readSupport(f.work),null,'private initialization cannot renew native source qualification');
 }finally{pending?.cancel();publisher?.release();root?.release();f.close();}
});
