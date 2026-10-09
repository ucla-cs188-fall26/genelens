import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createEditorDraftHashService,editorDraftHash} from '../shared/editor-draft-hash.js';
import {encodeEditorDraft,encodeEditorDraftSync,decodeEditorDraftSync} from '../shared/editor-draft-codec.js';
import {createEditorDraftStorage} from '../shared/editor-draft-storage.js';
import {reverseComplement} from '../shared/model.js';
const oracle=bytes=>createHash('sha256').update(bytes).digest('hex');
const bytes=new TextEncoder().encode('exact bytes 🧬');
function fake(){let input;return {init(){input=null;return this;},update(value){input=value;return this;},digest(){return oracle(input);}};}
const fixture=()=>({sequence:'TAAA',parentSequence:'AAAA',journal:{baseSequence:'AAAA',baseRevision:0,source:{genome:'custom',chrom:'x',start:0},operations:[{id:'op',payload:{start:0,end:1,sequence:'T'},expectedSequence:'AAAA',nextSequence:'TAAA'}]}});

test('startup is optional, pending edits synchronous, start idempotent and rejection permanent',async()=>{
 let resolve,calls=0;const service=createEditorDraftHashService(()=>{calls++;return new Promise(r=>resolve=r);});
 assert.equal(service.status(),'idle');assert.equal(service.hash(bytes),oracle(bytes));
 const pending=service.start();assert.equal(service.start(),pending);assert.equal(service.status(),'pending');assert.equal(service.hash(bytes),oracle(bytes));
 await Promise.resolve();resolve(fake());assert.equal(await pending,true);assert.equal(calls,1);assert.equal(service.status(),'ready');assert.equal(service.hash(bytes),oracle(bytes));
 for(const load of [()=>{throw Error('sync');},()=>Promise.reject(Error('async')),()=>({init(){throw Error('bad API');}}),()=>({init(){return this;},update(){return this;},digest(){return '0'.repeat(64);}})]){
  const failed=createEditorDraftHashService(load);const first=failed.start();assert.equal(await first,false);assert.equal(failed.status(),'failed');assert.equal(failed.start(),first);assert.equal(failed.hash(bytes),oracle(bytes));
 }
});

test('runtime fault and malformed output permanently fall back; reentrant hashing never resets the outer hasher',async()=>{
 for(const fault of ['throw','shape']){
  const hasher=fake(),service=createEditorDraftHashService(()=>hasher);await service.start();
  hasher.digest=()=>{if(fault==='throw')throw Error('runtime failure');return 'BAD';};
  assert.equal(service.hash(bytes),oracle(bytes));assert.equal(service.status(),'failed');assert.equal(service.hash(bytes),oracle(bytes));assert.equal(await service.start(),true);assert.equal(service.status(),'failed');
 }
 const hasher=fake(),service=createEditorDraftHashService(()=>hasher);await service.start();
 const update=hasher.update;let nested;
 hasher.update=function(value){nested=service.hash(new Uint8Array([99]));return update.call(this,value);};
 assert.equal(service.hash(bytes),oracle(bytes));assert.equal(nested,oracle(new Uint8Array([99])));assert.equal(service.status(),'ready');
});

test('real installed WASM matches crypto, whole codec oracle and synchronous durable recovery',async()=>{
 const draft=fixture(),unchanged=structuredClone(draft),before=encodeEditorDraftSync(draft);
 const base='ACGT'.repeat(25000),operations=[];let sequence=base;
 for(let i=0;i<8;i++){const nextSequence=sequence.slice(0,i)+'N'+sequence.slice(i+1);operations.push({id:`queued-${i}`,payload:{start:i,end:i+1,sequence:'N'},expectedSequence:sequence,nextSequence});sequence=nextSequence;}
 const queued={sequence,parentSequence:base,journal:{...draft.journal,baseSequence:base,operations}};
 const samples=[{value:queued,strand:'+'},{value:{...queued,sequence:reverseComplement(sequence),parentSequence:reverseComplement(base)},strand:'-'}];
 const originalBytes=samples.map(({value,strand})=>encodeEditorDraftSync(value,{strand}));
 const startup=editorDraftHash.start();assert.equal(editorDraftHash.status(),'pending');
 assert.equal(encodeEditorDraftSync(draft),before);
 const pendingData=new Map(),pendingStorage={getItem:key=>pendingData.get(key)??null,setItem:(key,value)=>pendingData.set(key,value),removeItem:key=>pendingData.delete(key)};
 createEditorDraftStorage({storage:pendingStorage,key:'pending-owner',source:draft.journal.source}).retain(draft);
 assert.equal(pendingData.get('pending-owner'),before,'pending initialization cannot delay durable retention');
 assert.equal(editorDraftHash.status(),'pending');
 assert.equal(await startup,true);assert.equal(editorDraftHash.status(),'ready');
 for(const value of [new Uint8Array(),bytes,Uint8Array.from({length:100000},(_,i)=>i%251)])assert.equal(editorDraftHash.hash(value),oracle(value));
 for(const strand of ['+','-']){
  const oriented=strand==='-'?{...draft,sequence:'TTTA',parentSequence:'TTTT'}:draft;
  const raw=encodeEditorDraftSync(oriented,{strand});assert.deepEqual(JSON.parse(raw),JSON.parse(await encodeEditorDraft(oriented,{strand})));
  assert.equal(decodeEditorDraftSync(raw,{strand}).draft.sequence,oriented.sequence);
  const corrupt=JSON.parse(raw);corrupt.integrity.digest='0'.repeat(64);
  assert.equal(decodeEditorDraftSync(JSON.stringify(corrupt),{strand}).status,'invalid');
 }
 assert.equal(encodeEditorDraftSync(draft),before);assert.deepEqual(draft,unchanged);
 for(const [index,{value,strand}] of samples.entries()){
  const raw=encodeEditorDraftSync(value,{strand});assert.equal(raw,originalBytes[index]);assert.deepEqual(JSON.parse(raw),JSON.parse(await encodeEditorDraft(value,{strand})));
  assert.deepEqual(decodeEditorDraftSync(raw,{strand}).draft.journal.operations,value.journal.operations);
 }
 assert.equal(decodeEditorDraftSync(JSON.stringify(draft)).draft.sequence,draft.sequence);
 const data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
 const controller=createEditorDraftStorage({storage,key:'owner',source:draft.journal.source});controller.retain(draft);
 assert.equal(data.get('owner'),before);assert.equal(decodeEditorDraftSync(data.get('owner')).draft.journal.operations[0].id,'op');
 const bad={...draft,sequence:'!'};let syncError;
 try{encodeEditorDraftSync(bad);}catch(error){syncError=error;}
 assert.ok(syncError);await assert.rejects(()=>encodeEditorDraft(bad),error=>error.constructor===syncError.constructor&&error.message===syncError.message);
});
