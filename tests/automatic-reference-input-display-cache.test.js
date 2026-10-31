import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {prepareOwnedRecordedInspectionPublisher} from '../src/owned-recorded-inspection-publisher.js';
import {prepareOwnedRecordedDisplayCache} from '../src/owned-recorded-display-cache.js';
import {createRecordedDisplayFrameReader} from '../src/recorded-display-frame-reader.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {prepareOwnedOriginalAutomaticFamily} from '../src/owned-original-automatic-family.js';
import {prepareOwnedAutomaticReferenceInput} from '../src/owned-automatic-reference-input.js';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
import {prepareReferenceStreamPresentation} from '../shared/reference-stream-presentation.js';
import {fetchReferenceRegion} from '../src/reference-region-client.js';

const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
test('actual controller/publisher/cache async read and completed P root hand off authentic reference input',async()=>{
 workspaceFieldStore.activateActor(null);workspaceFieldStore.activateActor('u');
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:null},loadRef={current:0},controller=new AbortController(),publication=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()}),previous=globalThis.fetch;
 let family,publisher,cache,ledger,store,consumer,root,pApp,pScene,input,app,worker;
 const initial={...initialState(),genome:'custom',chrom:'construct',start:100,end:116,sequence:'ACGTACGTACGTACGT',reference:'ACGTACGTACGTACGT',browseLocation:{genome:'hg38',chrom:'chr1',start:0,end:16}},raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:0,initial,state:initial,events:[]};
 globalThis.fetch=async url=>{const q=new URL(url,'http://fixture');if(q.pathname==='/api/region'){const start=Number(q.searchParams.get('start')),end=Number(q.searchParams.get('end'));return new Response(JSON.stringify({genome:'hg38',chrom:'chr1',start,end,sequence:'ACGT'.repeat(Math.ceil((end-start)/4)).slice(0,end-start),source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-30T00:00:00Z'}),{headers:{'content-type':'application/json'}});}const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};
 try{
  publication.bindGovernor(governor);const workspace=await publication.read('/workspaces/A',{isCurrent:()=>true}),accept=publication.prepareAccept(workspace);loadRef.current++;workRef.current=workspace;assert.equal(accept.commit(),true);
  const scope=publication.readRunInspectionSupport(workspace).scope;
  family=await prepareOwnedOriginalAutomaticFamily({scope,workspaceId:'A'});publisher=await prepareOwnedRecordedInspectionPublisher({workspace,publicationOwner:publication,panel:'optimization'});
  const readFrame=createRecordedDisplayFrameReader({publisher,readWorkspace:()=>workRef.current,readHistory:()=>null,readPreview:()=>null,readLocalBrowse:()=>null,readGeneration:()=>loadRef.current});
  cache=await prepareOwnedRecordedDisplayCache({publisher,readFrame,signal:controller.signal});
  ledger=createGovernedEvidenceResourceLedger({governor,actorId:'u',sessionToken:scope.sessionToken,isCurrent:()=>scope.ledger.owns(scope),...policy.reference});
  store=createReferenceSequenceStore({actorId:'u',sessionToken:scope.sessionToken,isCurrent:()=>scope.ledger.owns(scope),resources:{ledger,...policy.reference},request:fetchReferenceRegion});
  consumer=store.acquire({source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:16,consumerId:'actual-viewport',generation:{},purpose:'visible-sequence'});await consumer.ready;
  root=await prepareReferenceStreamPresentation(consumer.coverage());pApp=root.capture('app',Symbol('Main'));pScene=root.capture('scene',Symbol('Canvas'));root.completePublication();assert.equal(root.value,null,'actual receiver-completed source has no public root body getter');
  let reads=0;const readDisplay=options=>{reads++;const pending=cache.read(options);assert.ok(pending instanceof Promise);return pending;};
  input=await prepareOwnedAutomaticReferenceInput({family,scope,workspaceId:'A',root,readWorkspace:()=>workRef.current,readDisplay});app=input.claim('app');worker=input.claim('worker');input.completePublication();
  assert.equal(reads,1);assert.ok(input.isCurrent());const projected=input.project({state:workspace.state,referenceLocation:workspace.state.browseLocation,owner:'A',actorId:'u'});assert.equal(projected.state.sequence,'ACGTACGTACGTACGT');assert.equal(cache.acknowledge(readFrame().key),true);
  const event={id:'view-1',revision:1,userId:'u',type:'view',payload:{center:7,span:12}};raw.state=applyAction(raw.state,event);raw.events.push(event);raw.revision++;
  const next=await publication.read('/workspaces/A',{isCurrent:()=>true}),accepted=publication.prepareAccept(next);workRef.current=next;assert.equal(accepted.commit(),true);
  await cache.read();assert.equal(cache.acknowledge(readFrame().key),true);assert.equal(input.isCurrent(),true,'actual new cache pose does not revoke a completed reference-only input');
 }finally{
  input?.abandon();app?.release();worker?.release();pApp?.release();pScene?.release();root?.abandon();consumer?.release();store?.dispose();ledger?.dispose();cache?.release();controller.abort();publisher?.release();family?.release();publication.retire();workspaceFieldStore.activateActor(null);governor.dispose();globalThis.fetch=previous;await new Promise(setImmediate);assert.deepEqual(governor.diagnostics().used,zero);
 }
});
