import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {initialState,applyAction} from '../shared/model.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationOwner,workspacePublicationScope} from '../src/owned-workspace-publication.js';
import {prepareOwnedSavedRunSession} from '../src/owned-recorded-run-session.js';
import {prepareOwnedRecordedInspectionCandidate} from '../src/owned-recorded-inspection-candidate.js';
import {workspaceFieldStore as store} from '../src/workspace-field-owner.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
async function fixture(){
 store.activateActor(null);store.activateActor('u');const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),workRef={current:{id:'A'}},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef:{current:{phase:'verified',userId:'u'}},statusRef:{current:{userId:'u'}},workRef,loadRef:{current:0},governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),previous=globalThis.fetch;
 const initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'fixture',start:100,sequence:'AACCGGTT',tracks:[]}}),result={pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'}]},manifest=finishAnalysisRun(await createAnalysisRun({module:'motif',input:{sequence:initial.sequence,pattern:'CC'},state:initial,workspaceId:'A'}),'completed',{output:result}),event={id:'record',type:'analysis',revision:1,userId:'u',payload:{kind:'motif',input:manifest.inputs,manifest,result}},research={id:'research',type:'research',revision:2,userId:'u',payload:{kind:'metabolic',input:{original:true},manifest:{id:'scenario',workspaceId:'A',scope:'scenario',module:'metabolic',source:null,status:'completed',inputs:{original:true}},result:{all:['original',null]}}},legacy={type:'analysis',revision:3,userId:'u',payload:{kind:'motif',input:{legacy:'exact original'},result:null}},foreign={id:'foreign-row',type:'analysis',revision:4,userId:'u',payload:{kind:'motif',input:{foreign:'exact original'},manifest:{...manifest,id:'foreign-run',workspaceId:'B'},result}},events=[event,research,legacy,foreign],raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:4,initial,state:events.reduce(applyAction,initial),events};let cap;
 const sessions=[],candidates=[],stages=[],entries=[];
 try{const text=JSON.stringify(raw);globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const work=await api('/workspaces/A',undefined,{workspacePublication:cap}),adopt=owner.prepareAccept(work);workRef.current=work;assert.equal(adopt.commit(),true);owner.finishRead(cap);cap=null;
 const entry=store.acquire('A','optimization','recordInspection',null);entries.push(entry);
 const f={entry,store,scope,governor,work,owner,async candidate(id,options={}){const session=await prepareOwnedSavedRunSession(options.research?work.state.researchRuns[0]:work.state.analyses[options.legacy?1:options.foreign?2:0],work,{scope,owner:Object.freeze({id}),isCurrent:()=>true});sessions.push(session);const candidate=await prepareOwnedRecordedInspectionCandidate(session.value,{scope,isCurrent:()=>true,...options});candidates.push(candidate);return {candidate,value:session.value,session};},stage(candidate,target=entry){if(!entries.includes(target))entries.push(target);const stage=store.prepareRecordedInspection(target,candidate.token,store.receipt(target));if(stage)stages.push(stage);return stage;},close(){const selection=store.recordedSelection();if(selection)store.releaseRecordedSelection(selection);for(const stage of stages)stage.cancel();for(const entry of entries)store.releaseTransient(entry,store.value(entry));for(const candidate of candidates)candidate.release();for(const session of sessions)session.release();store.activateActor(null);owner.retire();governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}};return f;
 }catch(error){if(cap)owner.finishRead(cap);owner.retire();governor.dispose();globalThis.fetch=previous;throw error;}
}

test('typed staged publication exposes one panel/App value before observers and retains App selection after Return',async()=>{
 const f=await fixture(),observed=[];let off,offApp;try{const {candidate,value}=await f.candidate('A');off=store.subscribe(f.entry,()=>observed.push([store.value(f.entry),store.recordedSelection()?.value]));offApp=store.subscribeRecordedSelection(()=>observed.push([store.value(f.entry),store.recordedSelection()?.value]));const stage=f.stage(candidate);assert.equal(store.value(f.entry),null);assert.equal(store.recordedSelection(),null);const committed=stage.commit();assert.equal(committed.notificationError,null);assert.deepEqual(observed,[[value,value],[value,value]]);assert.equal(stage.commit(),null);store.set(f.entry,null);assert.equal(store.recordedSelection(),committed.selection);assert.equal(store.releaseRecordedSelection({}),false);assert.equal(store.releaseRecordedSelection(committed.selection),true);assert.equal(store.releaseRecordedSelection(committed.selection),false);}finally{off?.();offApp?.();f.close();}
});

test('typed staged candidate refuses receipt change, cancellation, cross-panel replacement and actor ABA',async()=>{
 const f=await fixture();try{const a=await f.candidate('A'),b=await f.candidate('B');const cancelled=f.stage(a.candidate);cancelled.cancel();assert.equal(cancelled.commit(),null);const stale=f.stage(b.candidate);store.set(f.entry,null);assert.equal(stale.commit(),null);const c=await f.candidate('C'),d=await f.candidate('D',{research:true}),old=f.stage(c.candidate),other=store.acquire('A','research','recordInspection',null),current=f.stage(d.candidate,other).commit();assert.equal(old.commit(),null);assert.equal(store.recordedSelection(),current.selection);const e=await f.candidate('E'),retired=f.stage(e.candidate);store.activateActor('v');store.activateActor('u');assert.equal(retired.commit(),null);assert.equal(store.recordedSelection(),null);}finally{f.close();}
});

test('typed reentrant successor remains canonical and a throwing observer does not skip App observers',async()=>{
 const f=await fixture(),failure=Error('observer failure');let first=true,successor,appCalls=0,off,offApp;try{const a=await f.candidate('A'),b=await f.candidate('B');off=store.subscribe(f.entry,()=>{if(first){first=false;successor=f.stage(b.candidate).commit();throw failure;}});offApp=store.subscribeRecordedSelection(()=>{appCalls++;assert.equal(store.value(f.entry),store.recordedSelection().value);});const original=f.stage(a.candidate).commit();assert.equal(original.notificationError,failure);assert.equal(store.receiptCurrent(original.receipt),false);assert.equal(store.recordedSelection(),successor.selection);assert.equal(store.value(f.entry).owner.id,'B');assert.equal(appCalls,2);assert.equal(store.releaseRecordedSelection(original.selection),false);}finally{off?.();offApp?.();f.close();}
});

test('actual store refuses mutable DTOs, cloned tokens, reused captures and non-inspection fields',async()=>{
 const f=await fixture();try{assert.equal(store.prepareRecordedInspection(f.entry,{toJSON(){throw Error('DTO must not be weighed');}},store.receipt(f.entry)),null);const a=await f.candidate('A');assert.equal(store.prepareRecordedInspection(f.entry,{...a.candidate.token},store.receipt(f.entry)),null);const input=store.acquire('A','optimization','input','private');assert.equal(store.prepareRecordedInspection(input,a.candidate.token,store.receipt(input)),null);assert.equal(store.value(input),'private');assert.equal(f.stage(a.candidate),null);assert.equal(store.recordedSelection(),null);}finally{f.close();}
});

test('typed candidate requires exact scope and immutable owner metadata without registering copies',async()=>{
 const f=await fixture();let mutableOwnerSession;try{const a=await f.candidate('A'),before={...f.governor.diagnostics().used};
  await assert.rejects(prepareOwnedRecordedInspectionCandidate({...a.value},{scope:f.scope,isCurrent:()=>true}),TypeError);
  await assert.rejects(prepareOwnedRecordedInspectionCandidate(a.value,{scope:{...f.scope},isCurrent:()=>true}),TypeError);
  assert.deepEqual(f.governor.diagnostics().used,before);
  mutableOwnerSession=await prepareOwnedSavedRunSession(f.work.state.analyses[0],f.work,{scope:f.scope,owner:{},isCurrent:()=>true});
  await assert.rejects(prepareOwnedRecordedInspectionCandidate(mutableOwnerSession.value,{scope:f.scope,isCurrent:()=>true}),TypeError);
  assert.equal(store.recordedSelection(),null);
 }finally{mutableOwnerSession?.release();f.close();}
});

test('pending candidate cancellation preserves prior committed output and keeps capture funded until its exact cleanup',async()=>{
 const f=await fixture();try{const a=await f.candidate('A'),current=f.stage(a.candidate).commit(),b=await f.candidate('B'),pending=f.stage(b.candidate);b.candidate.release();
  const held=f.governor.diagnostics().used.retainedBytes;assert.equal(pending.commit(),null);assert.ok(f.governor.diagnostics().used.retainedBytes<held);assert.equal(store.recordedSelection(),current.selection);assert.equal(store.value(f.entry),a.value);
 }finally{f.close();}
});

test('App selection cleanup cannot refund a still-canonical independent panel consumer',async()=>{
 const f=await fixture();try{const a=await f.candidate('A'),committed=f.stage(a.candidate).commit();a.session.completePublication();a.candidate.release();a.session.release();
  assert.equal(store.releaseRecordedSelection(committed.selection),true);assert.equal(store.value(f.entry),a.value);
  f.owner.retire();f.governor.dispose();assert.ok(f.governor.diagnostics().used.retainedBytes>0,'panel alias retains its independent original backing after App cleanup and parent disposal');
  store.releaseTransient(f.entry,a.value);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{f.close();}
});

test('cross-panel App replacement retains both exact panel backings until their separate cleanup ACKs',async()=>{
 const f=await fixture();try{const a=await f.candidate('A');f.stage(a.candidate).commit();const b=await f.candidate('B',{research:true}),other=store.acquire('A','research','recordInspection',null),current=f.stage(b.candidate,other).commit();
  for(const item of [a,b]){item.session.completePublication();item.candidate.release();item.session.release();}
  store.releaseRecordedSelection(current.selection);f.owner.retire();f.governor.dispose();const both=f.governor.diagnostics().used.retainedBytes;assert.ok(both>0);assert.equal(store.value(f.entry),a.value);assert.equal(store.value(other),b.value);
  store.releaseTransient(f.entry,a.value);assert.ok(f.governor.diagnostics().used.retainedBytes>0);assert.ok(f.governor.diagnostics().used.retainedBytes<both);store.releaseTransient(other,b.value);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{f.close();}
});

for(const origin of ['legacy','foreign'])test('actual '+origin+' saved member commits exact panel output while preserving original App no-op semantics',async()=>{
 const f=await fixture();try{const a=await f.candidate('A'),first=f.stage(a.candidate).commit(),selected=store.recordedSelection();
  const b=await f.candidate('B',{[origin]:true}),stage=f.stage(b.candidate);assert.ok(stage,'actual source workspace binds valid original member even without matching manifest');
  const committed=stage.commit();assert.ok(committed);assert.equal(store.value(f.entry),b.value);assert.equal(b.value.input,JSON.stringify(f.work.state.analyses[origin==='legacy'?1:2].input,null,2));assert.equal(store.recordedSelection(),selected);assert.equal(committed.appChanged,false);assert.equal(committed.selection,null);assert.equal(store.recordedSelection(),first.selection);
  if(origin==='legacy'){assert.equal(b.value.manifest,null);assert.equal(b.value.result,null);}else assert.equal(b.value.manifest.workspaceId,'B');
 }finally{f.close();}
});

test('failed typed candidate construction refunds only its own source/control holds and retains prior exact selection',async()=>{
 const f=await fixture();let rejected;try{const a=await f.candidate('A'),current=f.stage(a.candidate).commit(),before={...f.governor.diagnostics().used};
  rejected=await prepareOwnedSavedRunSession(f.work.state.analyses[0],f.work,{scope:f.scope,owner:Object.freeze({id:'rejected'}),isCurrent:()=>true});
  await assert.rejects(prepareOwnedRecordedInspectionCandidate(rejected.value,{scope:f.scope,isCurrent:()=>false}),{name:'AbortError'});rejected.release();rejected=null;
  assert.deepEqual(f.governor.diagnostics().used,before);assert.equal(store.recordedSelection(),current.selection);assert.equal(store.value(f.entry),a.value);
 }finally{rejected?.release();f.close();}
});
