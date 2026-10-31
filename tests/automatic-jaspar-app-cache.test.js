import test from 'node:test';
import assert from 'node:assert/strict';
import {automaticPublicationFixture as fixture} from './helpers/owned-automatic-publication-source-fixture.js';
import {prepareOwnedOriginalAutomaticFamily} from '../src/owned-original-automatic-family.js';
import {prepareOwnedAutomaticJasparAppCache,prepareOwnedAutomaticJasparConsumer,readOwnedAutomaticJasparCatalog,hasOwnedAutomaticJasparWorkerBorrow} from '../src/owned-automatic-jaspar-catalog.js';
import {createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspacePublication,workspaceSourceReservation,readOwnedWorkspaceActorControlGovernor} from '../src/owned-workspace-publication.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {initialState,applyAction} from '../shared/model.js';
import {api} from '../src/api.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';

async function actor(governor,id,workspaceId){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),authRef={current:{phase:'verified',userId:id}},statusRef={current:{userId:id}},workRef={current:{id:workspaceId}},loadRef={current:0},owner=createWorkspacePublicationOwner({actorId:id,sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),previous=globalThis.fetch;
 let cap,family;const state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'new-actor',start:0,sequence:'TTAACCGG',tracks:[]}}),raw={id:workspaceId,owner:id,members:[id],revision:0,initial:state,state,events:[]},text=JSON.stringify(raw);
 try{globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});cap=await owner.beginRead({workspaceId,isCurrent:()=>true});const workspace=await api('/workspaces/'+workspaceId,undefined,{workspacePublication:cap}),accept=owner.prepareAccept(workspace);workRef.current=workspace;assert.equal(accept.commit(),true);owner.finishRead(cap);cap=null;family=await prepareOwnedOriginalAutomaticFamily({scope,workspaceId});return {owner,scope,family,workspaceId,close(){family.release();workRef.current=null;owner.retire();}};
 }catch(error){if(cap)owner.finishRead(cap);family?.release();workRef.current=null;owner.retire();throw error;}finally{globalThis.fetch=previous;}
}

test('one paid App cache detaches old Native scope and serves fresh cross-actor/workspace consumers only inside same budget',()=>fixture(async f=>{
 const family=await prepareOwnedOriginalAutomaticFamily({scope:f.scope,workspaceId:'A'}),Native=globalThis.DecompressionStream;let decodes=0;globalThis.DecompressionStream=class extends Native{constructor(format){decodes++;super(format);}};
 let cache,A,a,w,B,b,v,newActor,foreign,foreignGovernor,oldLibrary,newLibrary;
 try{
  cache=await prepareOwnedAutomaticJasparAppCache({family,scope:f.scope,workspaceId:'A'});assert.equal(decodes,1);assert.equal(Object.hasOwn(cache,'library'),false);assert.equal(cache.isCurrent(),true);
  A=await prepareOwnedAutomaticJasparConsumer(cache.value,{family,scope:f.scope,workspaceId:'A'});a=A.claim('app');w=A.claim('worker');A.completePublication();oldLibrary=A.library;
  const source=readOwnedWorkspacePublication(f.workspace,f.scope),nativeCost=workspaceSourceReservation(source.counts).retained.retainedBytes,before=f.governor.diagnostics().used.retainedBytes;
  f.workRef.current=null;f.owner.retire();assert.equal(A.isCurrent(),false);assert.equal(A.library,null);assert.equal(cache.isCurrent(),true,'public backing lifetime is distinct from expired actor permission');assert.ok(before-f.governor.diagnostics().used.retainedBytes>=nativeCost,'cache retains no old Native body physical reference');
  newActor=await actor(f.governor,'v','B');assert.equal(readOwnedWorkspaceActorControlGovernor(newActor.scope,'B'),f.governor);
  B=await prepareOwnedAutomaticJasparConsumer(cache.value,{family:newActor.family,scope:newActor.scope,workspaceId:'B'});b=B.claim('app');v=B.claim('worker');B.completePublication();newLibrary=B.library;
  assert.equal(decodes,1,'auth/workspace replacement never parses a second full catalog');assert.equal(newLibrary,oldLibrary,'only the actual immutable public source backing is shared');assert.equal(readOwnedAutomaticJasparCatalog(B.value,newActor.scope).library,newLibrary);assert.equal(readOwnedAutomaticJasparCatalog(A.value,newActor.scope),null);
  oldLibrary=null;a.release();w.release();A.abandon();assert.equal(B.isCurrent(),true,'old cleanup does not retire the new actor');
  foreignGovernor=createEvidenceResourceGovernor(evidenceRuntimePolicy('desktop-wire-logical-v2-selected').aggregate);foreign=await actor(foreignGovernor,'v','C');await assert.rejects(prepareOwnedAutomaticJasparConsumer(cache.value,{family:foreign.family,scope:foreign.scope,workspaceId:'C'}),{name:'AbortError'});
  cache.release();assert.equal(B.isCurrent(),false);assert.equal(newLibrary.motifs.length,1019);newLibrary=null;b.release();v.release();B.abandon();assert.equal(cache.isCurrent(),false);
 }finally{oldLibrary=null;newLibrary=null;A?.abandon();a?.release();w?.release();B?.abandon();b?.release();v?.release();cache?.abandon();foreign?.close();foreignGovernor?.dispose();newActor?.close();family.release();globalThis.DecompressionStream=Native;}
}));

test('never-mounted cache/consumer abandon and late physical claims do not revive permission or leak quota',()=>fixture(async f=>{
 const family=await prepareOwnedOriginalAutomaticFamily({scope:f.scope,workspaceId:'A'});let cache,consumer,app,worker;const before={...f.governor.diagnostics().used};
 try{cache=await prepareOwnedAutomaticJasparAppCache({family,scope:f.scope,workspaceId:'A'});consumer=await prepareOwnedAutomaticJasparConsumer(cache.value,{family,scope:f.scope,workspaceId:'A'});cache.release();assert.equal(consumer.library,null);app=consumer.claim('app');worker=consumer.claim('worker');assert.ok(app&&worker,'preheld cleanup-only slots transfer after retirement');assert.equal(consumer.isCurrent(),false);consumer.completePublication();app.release();worker.release();consumer.abandon();assert.deepEqual(f.governor.diagnostics().used,before);}
 finally{consumer?.abandon();app?.release();worker?.release();cache?.abandon();family.release();}
}));

test('worker-borrow witness is private cleanup ownership and cannot revive permission or inspect unknown metadata',()=>fixture(async f=>{
 let reads=0;const proxy=new Proxy({},{get(){reads++;throw Error('foreign metadata');}});assert.equal(hasOwnedAutomaticJasparWorkerBorrow(proxy),false);assert.equal(hasOwnedAutomaticJasparWorkerBorrow({}),false);assert.equal(reads,0);
 const family=await prepareOwnedOriginalAutomaticFamily({scope:f.scope,workspaceId:'A'});let cache,root,app,worker;
 try{cache=await prepareOwnedAutomaticJasparAppCache({family,scope:f.scope,workspaceId:'A'});root=await prepareOwnedAutomaticJasparConsumer(cache.value,{family,scope:f.scope,workspaceId:'A'});assert.equal(hasOwnedAutomaticJasparWorkerBorrow(root.value),false);assert.equal(hasOwnedAutomaticJasparWorkerBorrow({...root.value}),false);app=root.claim('app');worker=root.claim('worker');root.completePublication();assert.equal(hasOwnedAutomaticJasparWorkerBorrow(root.value),true);cache.release();assert.equal(root.isCurrent(),false);assert.equal(readOwnedAutomaticJasparCatalog(root.value,f.scope),null);assert.equal(hasOwnedAutomaticJasparWorkerBorrow(root.value),true,'retired permission does not invent a physical ACK');root.abandon();app.release();assert.equal(hasOwnedAutomaticJasparWorkerBorrow(root.value),true);worker.release();assert.equal(hasOwnedAutomaticJasparWorkerBorrow(root.value),false);assert.equal(root.claim('worker'),null,'released claim-once role cannot be revived');}
 finally{root?.abandon();app?.release();worker?.release();cache?.release();family.release();}
}));