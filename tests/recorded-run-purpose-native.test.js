import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {initialState,applyAction} from '../shared/model.js';
import {createAnalysisRun,finishAnalysisRun,genomicRunTarget} from '../shared/analysis-run.js';
import {createRecordedRunPurpose} from '../shared/recorded-run-purpose.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER,COMPUTATION_RUN_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspacePublication} from '../src/owned-workspace-publication.js';
import {prepareOwnedSavedRunSession,prepareOwnedHistoricalRunSession,prepareOwnedRecoveredRunSession,prepareOwnedPrivateRunSession,prepareOwnedPrivateWorkingRunSession} from '../src/owned-recorded-run-session.js';
import {prepareOwnedHistoricalWorkspace} from '../src/owned-historical-workspace.js';
import {readNativeComputationRun} from '../src/owned-computation-run-source.js';
import {prepareOwnedRecoveredRunManifest} from '../src/owned-recovered-run-manifest.js';
import {prepareOwnedPrivateRunSource} from '../src/owned-private-run-source.js';
import {prepareOwnedPrivateWorkingRun} from '../src/owned-private-working-run.js';
import {prepareOwnedSessionRunSnapshotInspection} from '../src/owned-run-snapshot-inspection.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';

const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},schedule=()=>Promise.resolve();
async function nativeFixture(){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A'}},loadRef={current:0},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule}),scope=workspacePublicationScope(owner),previous=globalThis.fetch;
 const initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'fixture',start:100,sequence:'AACCGGTT',tracks:[]}}),result={pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'}]},manifest=finishAnalysisRun(await createAnalysisRun({module:'motif',input:{sequence:initial.sequence,pattern:'CC'},state:initial,workspaceId:'A'}),'completed',{output:result}),event={id:'record',type:'analysis',revision:1,userId:'u',payload:{kind:'motif',input:manifest.inputs,manifest,result}},raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:1,initial,state:applyAction(initial,event),events:[event]};
 const response=(value,header=WORKSPACE_SHAPE_HEADER)=>{const text=JSON.stringify(value);return new Response(text,{headers:{[header]:JSON.stringify(workspaceJSONShape(text))}});};let cap;
 try{globalThis.fetch=async()=>response(raw);cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const work=await api('/workspaces/A',undefined,{workspacePublication:cap}),adopt=owner.prepareAccept(work);workRef.current=work;assert.equal(adopt.commit(),true);owner.finishRead(cap);cap=null;return {owner,scope,work,workRef,authRef,governor,raw,response,close(){workspaceFieldStore.activateActor(null);owner.retire();governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}};}catch(error){if(cap)owner.finishRead(cap);owner.retire();governor.dispose();globalThis.fetch=previous;throw error;}
}

for(const origin of ['native','history','recovered','private-entry','private-working'])test('actual '+origin+' constructor keeps committed same-kind panel/App/SESSION snapshot consumers after transient request retirement',async()=>{
 const f=await nativeFixture(),ownerAbort=new AbortController();let candidate=true,session,panel,app,modal,snapshot,rootCleanup=0;const upstream=[];
 const purpose=createRecordedRunPurpose({ownerSignal:ownerAbort.signal,isOwnerCurrent:()=>f.scope.ledger.owns(f.scope)&&f.workRef.current?.id==='A',isCandidateCurrent:()=>candidate}),options={scope:f.scope,owner:{},isCurrent:purpose.isCurrent,signal:purpose.signal,schedule};
 try{
  if(origin==='native')session=await prepareOwnedSavedRunSession(f.work.state.analyses[0],f.work,options);
  if(origin==='history'){const history=await prepareOwnedHistoricalWorkspace(f.work,1,options);upstream.push(history);session=await prepareOwnedHistoricalRunSession(history.state.analyses[0],history.state,f.work,1,options);}
  if(origin==='recovered'){
   const record={id:'original-run',workspaceId:'A',userId:'u',action:'optimization',provider:'local-optimizer',input:{kind:'motif',input:{sequence:'AACCGGTT',pattern:'CC'}},context:f.raw.initial,status:'completed',output:{pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'}]}};globalThis.fetch=async()=>f.response(record,COMPUTATION_RUN_SHAPE_HEADER);const native=await readNativeComputationRun({workspaceId:'A',runId:record.id,...options});upstream.push(native);const restored=await prepareOwnedRecoveredRunManifest(native.snapshot,options);upstream.push(restored);session=await prepareOwnedRecoveredRunSession(restored.manifest,restored.result,options);
  }
  if(origin==='private-entry'){
   workspaceFieldStore.activateActor('u');workspaceFieldStore.set(workspaceFieldStore.acquire('A','optimization','kind','motif'),'motif');const row=f.work.state.analyses[0];for(const [field,value]of [['runManifest',row.manifest],['result',row.result],['resultInput',row.input],['input','{"uncommitted":9007199254740993,"same":1,"same":2']])workspaceFieldStore.set(workspaceFieldStore.acquire('A','optimization:tool:motif',field,value),value);const original=await prepareOwnedPrivateRunSource({workspaceId:'A',panel:'optimization',kind:'motif',...options});upstream.push(original);session=await prepareOwnedPrivateRunSession(original.manifest,original.result,options);
  }
  if(origin==='private-working'){
   const request={revision:1,format:'bed',text:'fixture\t1\t2'},next={...f.raw,revision:2,events:[...f.raw.events,{id:'import',revision:2,userId:'u',type:'batch',payload:{actions:[]}}]},cap=await f.owner.beginDocumentTrackImport({sourceId:'A',revision:1,source:f.work,request,isCurrent:()=>true,canPublish:()=>false});try{globalThis.fetch=async()=>f.response({workspace:next});const ack=await api('/workspaces/A/import-tracks',request,{workspacePublication:cap}),adopt=f.owner.prepareCanonicalAccept(ack.workspace);f.workRef.current=ack.workspace;assert.equal(adopt.commit(),true);assert.equal(readOwnedWorkspacePublication(ack.workspace,f.scope),null);const original=await prepareOwnedPrivateWorkingRun(ack.workspace.state.analyses[0],ack.workspace,options);upstream.push(original);session=await prepareOwnedPrivateWorkingRunSession(original.row,options);}finally{f.owner.finishRead(cap);}
  }
  const value=session.value,artifact=JSON.stringify({kind:value.kind,input:value.resultInput,result:value.result,manifest:value.manifest});session.completePublication();panel=purpose.commit(()=>{rootCleanup++;session.release();for(const handle of upstream.toReversed())handle.release();});assert.ok(panel);app=purpose.retain();candidate=false;assert.equal(purpose.isCurrent(),true,'own successful display input/kind change is transient request retirement only');assert.equal(session.isCurrent(),true);panel.release();panel=null;assert.equal(rootCleanup,0);assert.equal(app.isCurrent(),true);
  // The sixth SESSION origin is captured after panel Return. Its genuine value
  // stays registered because the independent App consumer still owns it.
  snapshot=await prepareOwnedSessionRunSnapshotInspection(value,'A',{scope:f.scope,target:genomicRunTarget(value.manifest,102,104),isCurrent:purpose.isCurrent,signal:purpose.signal,schedule});modal=purpose.retain();assert.ok(modal);assert.equal(snapshot.inspection.data.tracks[0].features[0].start,102);assert.equal(JSON.stringify({kind:value.kind,input:value.resultInput,result:value.result,manifest:value.manifest}),artifact);if(origin==='private-entry')assert.equal(workspaceFieldStore.value(workspaceFieldStore.acquire('A','optimization:tool:motif','input','')),'{"uncommitted":9007199254740993,"same":1,"same":2');
  const held={...f.governor.diagnostics().used};ownerAbort.abort();assert.equal(purpose.isCurrent(),false);assert.equal(session.isCurrent(),false);assert.deepEqual(f.governor.diagnostics().used,held,'permission revocation is not physical consumer cleanup');app.release();app=null;assert.equal(rootCleanup,0);snapshot.release();snapshot=null;modal.release();modal=null;assert.equal(rootCleanup,1);assert.equal(purpose.phase,'released');
 }finally{ownerAbort.abort();panel?.release();app?.release();snapshot?.release();modal?.release();if(rootCleanup===0){session?.release();for(const handle of upstream.toReversed())handle.release();}f.close();}
});

test('pending purpose is lifecycle only and cannot promote a cloned native DTO or publish partial constructor failure',async()=>{
 const f=await nativeFixture(),owner=new AbortController(),purpose=createRecordedRunPurpose({ownerSignal:owner.signal,isOwnerCurrent:()=>true,isCandidateCurrent:()=>true});
 try{const before={...f.governor.diagnostics().used};await assert.rejects(prepareOwnedSavedRunSession(structuredClone(f.work.state.analyses[0]),f.work,{scope:f.scope,owner:{},isCurrent:purpose.isCurrent,signal:purpose.signal}),{name:'UnpreparableInputError'});assert.deepEqual(f.governor.diagnostics().used,before);assert.equal(purpose.phase,'pending');purpose.cancelPending();assert.equal(purpose.commit(()=>assert.fail('failed constructor never transferred ownership')),null);}finally{owner.abort();f.close();}
});

test('actual same-policy queued B constructor cancellation leaves committed A artifacts and independent consumers charged',async()=>{
 const f=await nativeFixture(),owner=new AbortController(),a=createRecordedRunPurpose({ownerSignal:owner.signal,isOwnerCurrent:()=>true,isCandidateCurrent:()=>true}),b=createRecordedRunPurpose({ownerSignal:owner.signal,isOwnerCurrent:()=>true,isCandidateCurrent:()=>true});let session,panel,app,exportA,blocker,pending;
 try{session=await prepareOwnedSavedRunSession(f.work.state.analyses[0],f.work,{scope:f.scope,owner:{},isCurrent:a.isCurrent,signal:a.signal});session.completePublication();panel=a.commit(()=>session.release());app=a.retain();const value=session.value,artifact=JSON.stringify({kind:value.kind,input:value.resultInput,result:value.result,manifest:value.manifest}),before={...f.governor.diagnostics().used},capacity=f.scope.ledger.diagnostics().capacity,used=f.scope.ledger.diagnostics().used;
  blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:capacity.transientBytes-used.transientBytes,retainedBytes:0,rowSlots:0,keySlots:0}});await blocker.ready;pending=prepareOwnedSavedRunSession(f.work.state.analyses[0],f.work,{scope:f.scope,owner:{},isCurrent:b.isCurrent,signal:b.signal});pending.catch(()=>{});for(let turn=0;turn<16&&!f.scope.ledger.diagnostics().waiting;turn++)await Promise.resolve();assert.ok(f.scope.ledger.diagnostics().waiting>0);assert.equal(a.isCurrent(),true);exportA=a.retain();assert.equal(exportA.isCurrent(),true);assert.equal(JSON.stringify({kind:value.kind,input:value.resultInput,result:value.result,manifest:value.manifest}),artifact);
  b.cancelPending();await assert.rejects(pending,{name:'AbortError'});pending=null;blocker.release();blocker.finish();blocker=null;assert.deepEqual(f.governor.diagnostics().used,before);panel.release();panel=null;assert.equal(app.isCurrent(),true);exportA.release();exportA=null;app.release();app=null;assert.equal(a.phase,'released');
 }finally{b.cancelPending();if(pending)try{await pending;}catch{}blocker?.release();blocker?.finish();panel?.release();app?.release();exportA?.release();session?.release();owner.abort();f.close();}
});
