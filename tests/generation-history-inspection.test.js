import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectGenerationRun,readGenerationSubmissions,generationSubmissionRaw} from '../shared/generation-submission.js';
import {generationHistoryFixture} from './helpers/generation-history-fixture.js';
test('unarchived terminal inspection uses exact retained original preparation and GET-only acknowledgement',async()=>{
 const f=await generationHistoryFixture(),result=await inspectGenerationRun(f.snapshot,f.identity,{runId:f.snapshot.id,request:f.request,storage:f.storage});
 assert.equal(result.kind,'result');assert.equal(result.result.sequence,'TTAACC');assert.equal(result.result.manifest.id,f.record.manifest.id);assert.deepEqual(result.result.manifest.source,f.record.manifest.source);assert.deepEqual(result.result.manifest.inputs,f.input);assert.equal(result.record.status,'acknowledged');assert.equal(f.calls.length,1);assert.equal(readGenerationSubmissions(f.identity,f.storage)[0].status,'acknowledged');
});
test('missing or corrupt original preparation yields separate ledger-only data without fabricated source or local writes',async()=>{
 for(const raw of [null,'CORRUPT ORIGINAL']){
  const f=await generationHistoryFixture(),[key]=f.entries.keys();if(raw===null)f.entries.delete(key);else f.entries.set(key,raw);
  const result=await inspectGenerationRun(f.snapshot,f.identity,{runId:f.snapshot.id,request:f.request,storage:f.storage});assert.equal(result.kind,'ledger-only');assert.equal(result.clientSource,'unavailable');assert.equal(result.applicable,false);assert.deepEqual(result.snapshot,f.snapshot);assert.equal(Object.hasOwn(result,'result'),false);assert.equal(Object.hasOwn(result,'manifest'),false);assert.equal(generationSubmissionRaw(f.identity,f.storage),raw);assert.equal(f.calls.length,0);
 }
});
test('failed/cancelled original runs inspect their recorded terminal errors with retained source, not current DNA',async()=>{
 for(const status of ['failed','cancelled']){const f=await generationHistoryFixture(status),result=await inspectGenerationRun(f.snapshot,f.identity,{runId:f.snapshot.id,request:f.request,storage:f.storage});assert.equal(result.kind,'result');assert.equal(result.result.manifest.status,status);assert.equal(result.result.error,'Original '+status);assert.deepEqual(result.result.manifest.source,f.record.manifest.source);assert.equal(result.result.sequence,undefined);assert.equal(f.calls.length,1);}
});
test('foreign identities, altered input, nonterminal ledger and invalid attached archive reject instead of falling back',async()=>{
 const f=await generationHistoryFixture(),raw=generationSubmissionRaw(f.identity,f.storage);
 for(const patch of [{userId:'foreign'},{workspaceId:'foreign'},{id:'wrong-run'},{action:'training'},{provider:'other'},{status:'unknown'},{inputHash:'0'.repeat(64)},{recoveryArchive:null},{recoveryArchive:{preparation:{},receipt:{}}}]){
  await assert.rejects(inspectGenerationRun({...f.snapshot,...patch},f.identity,{runId:f.snapshot.id,request:f.request,storage:f.storage}));assert.equal(generationSubmissionRaw(f.identity,f.storage),raw);
 }
 assert.equal(f.calls.length,0);
});
test('late owner/replay retirement rejects before journal acknowledgement and never submits',async()=>{
 const f=await generationHistoryFixture(),raw=generationSubmissionRaw(f.identity,f.storage);let release,started,current=true;const reached=new Promise(resolve=>started=resolve);
 const pending=inspectGenerationRun(f.snapshot,f.identity,{runId:f.snapshot.id,storage:f.storage,isCurrent:()=>current,request:()=>new Promise(resolve=>{release=()=>resolve(f.snapshot);started();})});
 await reached;current=false;release();await assert.rejects(pending,/context changed/);assert.equal(generationSubmissionRaw(f.identity,f.storage),raw);
 await assert.rejects(inspectGenerationRun(f.snapshot,f.identity,{runId:f.snapshot.id,request:f.request,storage:f.storage,isCurrent:()=>false}),/context changed/);assert.equal(f.calls.length,0);
});
