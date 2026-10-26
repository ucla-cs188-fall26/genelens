import test from 'node:test';
import assert from 'node:assert/strict';
import {acquireEvidenceConstructionSupport,retainEvidenceConstructionBounds,readEvidenceProgress,parseBoundedFiniteJSON} from '../shared/evidence-progress-wire.js';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {evidenceWireResponse} from './helpers/evidence-wire-response.js';
import {createEvidenceBudgetedReader} from '../src/evidence-budgeted-reader.js';
import {fetchEvidenceProgress} from '../src/evidence-progress-client.js';
import {readEvidenceOwnershipConstructionBounds} from '../src/evidence-payload-ownership.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const capacity={readers:1,transientBytes:50000,retainedBytes:50000,rowSlots:1000,keySlots:1000};
const expected={source:{assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'a',sourceTrack:'a',sample:null,snapshotId:null},chrom:'chr1',start:0,end:16,requestedSourceVersion:null};
const url='http://fixture/evidence?id=a&genome=hg38&chrom=chr1&start=0&end=16';
const response=()=>evidenceWireResponse(url,{features:[{id:'a',start:1,end:10,details:{exonStarts:'1',exonEnds:'10',array:Array.from({length:128},(_,index)=>index)}}],sourceVersion:'v1'});
test('legacy finite JSON helper ignores extra arguments and cannot expose private counter collection',()=>{
 let probes=0;const extra=new Proxy({},{get(){probes++;throw Error('unexpected extra argument inspection');}});
 assert.deepEqual(parseBoundedFiniteJSON('{"a":1}',extra),{a:1});assert.equal(probes,0);
});
test('actual source wire rejects numeric and empty feature ids before any owned projection',async()=>{
 for(const id of [17,''])await assert.rejects(readEvidenceProgress(evidenceWireResponse(url,{features:[{id,start:1,end:10,details:{}}],sourceVersion:'v1'}),{expected}),/Invalid source feature/);
});
function resource(extra={}){const sessionToken={},ledger=createEvidenceResourceLedger({actorId:'actor',sessionToken,isCurrent:()=>true,capacity,foregroundReserve:zero});return {ledger,actorId:'actor',sessionToken,isCurrent:()=>true,priority:'evidence',...extra};}

test('paid decoder certifies exact original JSON arrays and releases after last retained metadata owner',async()=>{
 const scope=resource(),context=await acquireEvidenceConstructionSupport(scope);assert.ok(context);
 assert.deepEqual(scope.ledger.diagnostics().used,{...zero,retainedBytes:11264,rowSlots:176});
 let page,held;
 const result=await readEvidenceProgress(response(),{expected,constructionSupport:context,onPage(value){page=value;held=retainEvidenceConstructionBounds(value,scope);}});
 assert.equal(result.status,'complete');assert.ok(held);
 assert.ok(held.bounds.maxOwnStringKeys>=129);assert.ok(held.bounds.maxOwnKeyUnits>=280,'all 128 numeric index names plus length are covered');
 assert.equal(held.bounds.maxOwnSymbols,0);
 for(let index=0;index<100;index++)assert.equal(retainEvidenceConstructionBounds(page,scope),null,'one metadata transfer per exact payload; family aliases reuse its owner');
 assert.equal(retainEvidenceConstructionBounds(Object.freeze({...page}),scope),null);
 context.release();assert.equal(held.isCurrent(),true);
 held.release();assert.equal(held.isCurrent(),false);assert.equal(retainEvidenceConstructionBounds(page,scope),null);
 assert.deepEqual(scope.ledger.diagnostics().used,zero);
});

test('decoder default and forged contexts leave science unchanged without metadata ownership',async()=>{
 const scope=resource();
 for(const context of [undefined,Object.freeze({})]){
  const result=await readEvidenceProgress(response(),{expected,constructionSupport:context,onPage(value,allocation){assert.equal(retainEvidenceConstructionBounds(value,scope),null);assert.deepEqual(Object.keys(allocation),['frameBytes','rows']);}});
  assert.equal(result.status,'complete');assert.equal(result.snapshot.features.length,1);
 }
});

test('capacity-queued optional metadata releases immediately while original wire science succeeds',async()=>{
 const scope=resource(),block=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:capacity});await block.ready;
 const before=scope.ledger.diagnostics().used;assert.equal(await acquireEvidenceConstructionSupport(scope),null);
 assert.deepEqual(scope.ledger.diagnostics().used,before);assert.equal(scope.ledger.diagnostics().waiting,0);
 const result=await readEvidenceProgress(response(),{expected});assert.equal(result.status,'complete');
 block.release();block.finish();assert.deepEqual(scope.ledger.diagnostics().used,zero);
});

test('changed JSON parser receives no construction certificate while legacy decoding remains intact',async()=>{
 const scope=resource(),context=await acquireEvidenceConstructionSupport(scope),original=JSON.parse;let calls=0;
 try{
  JSON.parse=function(...args){calls++;return Reflect.apply(original,this,args);};
  const result=await readEvidenceProgress(response(),{expected,constructionSupport:context,onPage(value){assert.equal(retainEvidenceConstructionBounds(value,scope),null);}});
  assert.equal(result.status,'complete');assert.ok(calls>0);
 }finally{JSON.parse=original;context.release();}
 assert.deepEqual(scope.ledger.diagnostics().used,zero);
});

test('optional metadata allocation refusal and reentrant actor disposal remain unavailable',async()=>{
 const unsupported=resource({priority:'structure'});
 assert.equal(await acquireEvidenceConstructionSupport(unsupported),null);
 assert.deepEqual(unsupported.ledger.diagnostics().used,zero);
 const retired=resource();retired.isCurrent=()=>{retired.ledger.dispose();return true;};
 assert.equal(await acquireEvidenceConstructionSupport(retired),null);
 assert.deepEqual(retired.ledger.diagnostics().used,zero);
});

test('changed Math bound operation is not probed and cannot mint understated certificates',async()=>{
 const scope=resource(),context=await acquireEvidenceConstructionSupport(scope),original=Math.max;let probes=0;
 try{
  Math.max=()=>{probes++;return 0;};
  const result=await readEvidenceProgress(response(),{expected,constructionSupport:context,onPage(value){assert.equal(retainEvidenceConstructionBounds(value,scope),null);}});
  assert.equal(result.status,'complete');assert.equal(probes,0);
 }finally{Math.max=original;context.release();}
 assert.deepEqual(scope.ledger.diagnostics().used,zero);
});

test('changed constructor descriptor attributes cannot mint a trusted certificate',async()=>{
 const scope=resource(),context=await acquireEvidenceConstructionSupport(scope),descriptor=Object.getOwnPropertyDescriptor(Math,'max');
 try{
  Object.defineProperty(Math,'max',{...descriptor,writable:!descriptor.writable});
  const result=await readEvidenceProgress(response(),{expected,constructionSupport:context,onPage(value){assert.equal(retainEvidenceConstructionBounds(value,scope),null);}});
  assert.equal(result.status,'complete');
 }finally{Object.defineProperty(Math,'max',descriptor);context.release();}
 assert.deepEqual(scope.ledger.diagnostics().used,zero);
});

test('constructor qualification adds no JSON accessor probes to unchanged legacy decoding',async()=>{
 const scope=resource(),context=await acquireEvidenceConstructionSupport(scope),descriptor=Object.getOwnPropertyDescriptor(JSON,'parse');let probes=0;
 Object.defineProperty(JSON,'parse',{configurable:descriptor.configurable,enumerable:descriptor.enumerable,get(){probes++;return descriptor.value;}});
 try{
  await readEvidenceProgress(response(),{expected});const legacyProbes=probes;probes=0;
  const result=await readEvidenceProgress(response(),{expected,constructionSupport:context,onPage(value){assert.equal(retainEvidenceConstructionBounds(value,scope),null);}});
  assert.equal(result.status,'complete');assert.ok(legacyProbes>0);assert.equal(probes,legacyProbes);
 }finally{Object.defineProperty(JSON,'parse',descriptor);context.release();}
 assert.deepEqual(scope.ledger.diagnostics().used,zero);
});

test('actual owned reader preserves complete scientific result when optional metadata cannot fit',async()=>{
 const actualCapacity={readers:1,transientBytes:8192,retainedBytes:32768,rowSlots:128,keySlots:256};
 const sessionToken={},ledger=createEvidenceResourceLedger({actorId:'actor',sessionToken,isCurrent:()=>true,capacity:actualCapacity,foregroundReserve:zero});
 const scope={ledger,actorId:'actor',sessionToken},factory=createEvidenceBudgetedReader({...scope,resourceLedger:ledger,isCurrent:()=>true,request:fetchEvidenceProgress,resourcePolicy:{priority:'evidence',reservation:actualCapacity,preparationSupport:true}});
 const originalFetch=globalThis.fetch;globalThis.fetch=async input=>evidenceWireResponse(input,{features:[{id:'a',start:1,end:10,details:{exonStarts:'1',exonEnds:'10'}}],sourceVersion:'v1'});
 let lease,ownership,probes=0;
 for(const key of ['constructionLookup','constructionSupport'])Object.defineProperty(Object.prototype,key,{configurable:true,get(){probes++;throw Error('inherited optional metadata flag probe');}});
 try{
  lease=factory.acquire({intent:{id:'a',source:'UCSC',sourceTrack:'a',assembly:'hg38',type:'genePred'},assembly:'hg38',chrom:'chr1',tile:{start:0,end:16}});
  const result=await lease.ready;assert.equal(result.status,'ready');assert.equal(result.features.length,1);
  ownership=lease.takeResultOwnership();assert.ok(ownership);
  Object.defineProperty(Object.prototype,'construction',{configurable:true,get(){probes++;throw Error('inherited private metadata probe');}});
  assert.equal(readEvidenceOwnershipConstructionBounds(ownership,scope),null);
  ownership.release();ownership=null;assert.equal(probes,0);
 }finally{delete Object.prototype.construction;delete Object.prototype.constructionLookup;delete Object.prototype.constructionSupport;ownership?.release();lease?.release();factory.dispose();globalThis.fetch=originalFetch;}
 assert.deepEqual(ledger.diagnostics().used,zero);assert.equal(ledger.diagnostics().waiting,0);
});

test('private construction transfer refuses another real ledger actor and session before claiming',async()=>{
 const scope=resource(),other=resource(),context=await acquireEvidenceConstructionSupport(scope);let held;
 try{
  await readEvidenceProgress(response(),{expected,constructionSupport:context,onPage(value){
   assert.equal(retainEvidenceConstructionBounds(value,other),null);
   assert.equal(retainEvidenceConstructionBounds(value,{...scope,actorId:'other'}),null);
   assert.equal(retainEvidenceConstructionBounds(value,{...scope,sessionToken:{}}),null);
   held=retainEvidenceConstructionBounds(value,scope);assert.ok(held);
  }});
 }finally{held?.release();context.release();}
 assert.deepEqual(scope.ledger.diagnostics().used,zero);assert.deepEqual(other.ledger.diagnostics().used,zero);
});

test('reentrant grant release refuses a metadata transfer after the ownership callback',async()=>{
 let predicate=()=>true;const sessionToken={},ledger=createEvidenceResourceLedger({actorId:'actor',sessionToken,isCurrent:()=>predicate(),capacity,foregroundReserve:zero});
 const scope={ledger,actorId:'actor',sessionToken,isCurrent:()=>true,priority:'evidence'},context=await acquireEvidenceConstructionSupport(scope);let payload;
 await readEvidenceProgress(response(),{expected,constructionSupport:context,onPage(value){payload=value;}});
 predicate=()=>{context.release();return true;};
 assert.equal(retainEvidenceConstructionBounds(payload,scope),null);
 assert.deepEqual(ledger.diagnostics().used,zero);
});

test('unconditional reentrant ownership callback terminates without creating two metadata holders',async()=>{
 let predicate=()=>true;const sessionToken={},ledger=createEvidenceResourceLedger({actorId:'actor',sessionToken,isCurrent:()=>predicate(),capacity,foregroundReserve:zero});
 const scope={ledger,actorId:'actor',sessionToken,isCurrent:()=>true,priority:'evidence'},context=await acquireEvidenceConstructionSupport(scope);let payload,nested,held,calls=0;
 await readEvidenceProgress(response(),{expected,constructionSupport:context,onPage(value){payload=value;}});
 predicate=()=>{calls++;nested=retainEvidenceConstructionBounds(payload,scope);return true;};
 held=retainEvidenceConstructionBounds(payload,scope);assert.ok(held);assert.equal(nested,null);
 assert.equal(calls,1,'claimed lookup refuses before a recursive ownership predicate');
 predicate=()=>{held.release();return true;};assert.equal(held.isCurrent(),false);
 predicate=()=>true;context.release();assert.deepEqual(ledger.diagnostics().used,zero);
});
