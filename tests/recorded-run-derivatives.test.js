import test from 'node:test';
import assert from 'node:assert/strict';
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
async function fixture(run,{research=false}={}){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A'}},loadRef={current:0},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),previous=globalThis.fetch;let cap,session;
 try{
  const initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'fixture',start:100,sequence:'AACCGGTT',tracks:[]}}),result=research?{fluxes:{R:-2},unknown:{full:['a','b']}}:{pattern:'CC',hits:Array.from({length:25},()=>({start:2,end:4,strand:'+',sequence:'CC',unknown:{preserved:true}})),unknown:{full:['a','b']}},manifest=finishAnalysisRun(await createAnalysisRun({module:research?'metabolic':'motif',scope:research?'scenario':undefined,input:{sequence:initial.sequence,pattern:'CC',extra:'\u0001\ud83d\ude00'},state:initial,workspaceId:'A'}),'completed',{output:result}),event={id:'record',type:research?'research':'analysis',revision:1,userId:'u',payload:{kind:research?'metabolic':'motif',input:manifest.inputs,manifest,result}},raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:1,initial,state:applyAction(initial,event),events:[event]};
  globalThis.fetch=async(...args)=>{if(String(args[0]).startsWith('blob:'))return previous(...args);const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const work=await api('/workspaces/A',undefined,{workspacePublication:cap}),adopt=owner.prepareAccept(work);workRef.current=work;assert.equal(adopt.commit(),true);owner.finishRead(cap);cap=null;
  session=await prepareOwnedSavedRunSession(work.state[research?'researchRuns':'analyses'][0],work,{scope,owner:{},isCurrent:()=>true});session.completePublication();await run({scope,owner,governor,authRef,session,value:session.value});
 }finally{if(cap)owner.finishRead(cap);session?.release();owner.retire();governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}
}
test('typed recorded derivatives preserve every original motif target and duplicate occurrence',()=>fixture(async f=>{
 let handle;try{handle=await prepareOwnedRecordedRunDerivatives(f.value,{scope:f.scope,isCurrent:()=>true});assert.deepEqual(handle.targets,motifNavigationTargets(f.value.manifest,f.value.result));assert.equal(handle.targets.length,25);assert.equal(Object.isFrozen(handle.targets),true);assert.equal(handle.isCurrent(),true);}finally{handle?.release();}
}));
for(const artifact of ['solution','research','input'])test('typed recorded '+artifact+' export preserves exact original packet and Blob bytes',()=>fixture(async f=>{
 let handle;try{handle=await prepareOwnedRecordedRunExport(f.value,{scope:f.scope,isCurrent:()=>true,artifact});const expected=artifact==='input'?f.value.input:JSON.stringify(artifact==='solution'?{kind:f.value.manifest?.module||f.value.kind,input:f.value.resultInput,result:f.value.result,manifest:f.value.manifest}:{manifest:f.value.manifest,input:f.value.resultInput,result:f.value.result},null,2);assert.equal(handle.text,expected);assert.equal(await handle.blob.text(),expected);assert.match(handle.url,/^blob:/);const response=await fetch(handle.url);assert.equal(await response.text(),expected);}finally{handle?.release();handle?.release();}
}));
test('copied caller session DTO cannot mint recorded derivatives or exports',()=>fixture(async f=>{
 const before={...f.governor.diagnostics().used};await assert.rejects(prepareOwnedRecordedRunDerivatives({...f.value},{scope:f.scope,isCurrent:()=>true}),{name:'UnpreparableInputError'});await assert.rejects(prepareOwnedRecordedRunExport({...f.value},{scope:f.scope,isCurrent:()=>true,artifact:'solution'}),{name:'UnpreparableInputError'});assert.deepEqual(f.governor.diagnostics().used,before);
}));

test('queued recorded source captures physical backing before wrapper grant and refunds after cancellation',()=>fixture(async f=>{
 const capacity=f.scope.ledger.diagnostics().capacity,used=f.scope.ledger.diagnostics().used,blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:capacity.transientBytes-used.transientBytes,retainedBytes:0,rowSlots:0,keySlots:0}});await blocker.ready;const descriptor=readOwnedRecordedSessionRun(f.value,f.scope),pending=descriptor.acquire();pending.catch(()=>{});assert.ok(f.scope.ledger.diagnostics().waiting>0);f.session.release();f.owner.retire();f.governor.dispose();const heldBytes=f.governor.diagnostics().used.retainedBytes;await assert.rejects(pending,{name:'AbortError'});blocker.release();blocker.finish();assert.deepEqual(f.governor.diagnostics().used,zero);assert.ok(heldBytes>0,'captured queued consumer must keep original physical backing until its own rejection cleanup');
}));
test('recorded export revokes permission at logout but retains actual Blob and source until consumer release',()=>fixture(async f=>{
 let handle;try{handle=await prepareOwnedRecordedRunExport(f.value,{scope:f.scope,isCurrent:()=>true,artifact:'solution'});const url=handle.url,expected=handle.text;f.authRef.current={phase:'guest',userId:null};assert.equal(handle.isCurrent(),false);f.session.release();f.owner.retire();f.governor.dispose();assert.ok(f.governor.diagnostics().used.retainedBytes>0);assert.equal(await (await fetch(url)).text(),expected);handle.release();assert.deepEqual(f.governor.diagnostics().used,zero);await assert.rejects(fetch(url));}finally{handle?.release();}
}));
test('queued derivative cancellation produces no Blob URL and restores the exact original accounting',()=>fixture(async f=>{
 const before={...f.governor.diagnostics().used},capacity=f.scope.ledger.diagnostics().capacity,used=f.scope.ledger.diagnostics().used,blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:capacity.transientBytes-used.transientBytes-4096,retainedBytes:0,rowSlots:0,keySlots:0}});await blocker.ready;const controller=new AbortController(),original=URL.createObjectURL;let creates=0,pending;URL.createObjectURL=(...args)=>{creates++;return original(...args);};try{pending=prepareOwnedRecordedRunExport(f.value,{scope:f.scope,isCurrent:()=>true,signal:controller.signal,artifact:'solution'});pending.catch(()=>{});for(let turn=0;turn<32&&!f.scope.ledger.diagnostics().waiting;turn++)await Promise.resolve();assert.ok(f.scope.ledger.diagnostics().waiting>0);controller.abort();await assert.rejects(pending,{name:'AbortError'});assert.equal(creates,0);}finally{URL.createObjectURL=original;blocker.release();blocker.finish();}assert.deepEqual(f.governor.diagnostics().used,before);
}));

test('actual research session export preserves sourceNull and complete original result packet',()=>fixture(async f=>{
 let handle;try{assert.equal(f.value.manifest.source,null);handle=await prepareOwnedRecordedRunExport(f.value,{scope:f.scope,isCurrent:()=>true,artifact:'research'});assert.equal(handle.text,JSON.stringify({manifest:f.value.manifest,input:f.value.resultInput,result:f.value.result},null,2));assert.equal(JSON.parse(handle.text).manifest.source,null);assert.equal(JSON.parse(handle.text).result.fluxes.R,-2);}finally{handle?.release();}
 },{research:true}));
test('original URL producer failure refunds every derivative and captured source allocation',()=>fixture(async f=>{
 const before={...f.governor.diagnostics().used},original=URL.createObjectURL;URL.createObjectURL=()=>{throw Error('actual URL construction failure');};try{await assert.rejects(prepareOwnedRecordedRunExport(f.value,{scope:f.scope,isCurrent:()=>true,artifact:'solution'}),/actual URL construction failure/);}finally{URL.createObjectURL=original;}assert.deepEqual(f.governor.diagnostics().used,before);
}));

test('released recorded source reader clears every body alias before physical drop',()=>fixture(async f=>{
 const source=await readOwnedRecordedSessionRun(f.value,f.scope).acquire();assert.equal(source.manifest,f.value.manifest);source.release();for(const key of ['manifest','result','input','resultInput'])assert.equal(source[key],null,'released source retained '+key+' alias');
}));
test('URL revocation failure preserves physical funding and allows exact consumer cleanup retry',()=>fixture(async f=>{
 const before={...f.governor.diagnostics().used},handle=await prepareOwnedRecordedRunExport(f.value,{scope:f.scope,isCurrent:()=>true,artifact:'solution'}),held={...f.governor.diagnostics().used},original=URL.revokeObjectURL;let calls=0;URL.revokeObjectURL=()=>{calls++;throw Error('actual URL revocation failure');};try{assert.throws(()=>handle.release(),/actual URL revocation failure/);assert.deepEqual(f.governor.diagnostics().used,held);}finally{URL.revokeObjectURL=(...args)=>{calls++;return original(...args);};try{handle.release();assert.equal(calls,2,'cleanup must retry exact URL revocation instead of abandoning charged output');assert.deepEqual(f.governor.diagnostics().used,before);assert.equal(handle.text,null);assert.equal(handle.blob,null);assert.equal(handle.url,null);}finally{URL.revokeObjectURL=original;}}
}));
