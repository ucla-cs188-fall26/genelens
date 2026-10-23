import test from 'node:test';
import assert from 'node:assert/strict';
import {readEvidenceProgress} from '../shared/evidence-progress-wire.js';
import {fetchEvidenceProgress} from '../src/evidence-progress-client.js';
const source={assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'catalog',sourceTrack:'provider',sample:null,snapshotId:null};
const common={schema:'biolens-evidence-progress/1',streamId:'incomplete-owned',source,chrom:'chr1',start:0,end:16,requestedSourceVersion:null};
const page={...common,seq:0,type:'page',page:{start:0,end:16,depth:0,features:[],returnedRows:0,truncated:false,sourceVersion:null,fetchedAt:'observed',rowProvenance:[]}};
const encode=value=>new TextEncoder().encode(JSON.stringify(value)+'\n');
const incomplete=message=>({...common,seq:1,type:'incomplete',lastPageSeq:0,error:{code:'COMPLETION_FAILED',message}});
const response=(frames,body)=>new Response(body??new ReadableStream({start(controller){for(const frame of frames)controller.enqueue(encode(frame));controller.close();}}),{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':common.streamId}});
const expected={source,chrom:'chr1',start:0,end:16,requestedSourceVersion:null};
const clientArgs={intent:{id:'visible',source:'UCSC',catalogId:'catalog',sourceTrack:'provider',assembly:'hg38'},assembly:'hg38',chrom:'chr1',tile:{start:0,end:16}};
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
test('actual decoder hands large validated incomplete metadata allocation off before confirmed cleanup',async()=>{
 const message='completion '+ '界'.repeat(65536),frame=incomplete(message),events=[];let captured;
 const result=await readEvidenceProgress(response([page,frame]),{expected,onValidatedIncomplete:(error,allocation)=>{events.push('metadata');captured={error,allocation};assert.ok(Object.isFrozen(error));assert.ok(Object.isFrozen(allocation));},onReaderCleanup:receipt=>events.push(receipt.status)});
 assert.deepEqual(events,['metadata','confirmed']);assert.equal(captured.error,result.error);assert.equal(captured.error.message,message);assert.equal(captured.allocation.frameBytes,encode(frame).byteLength);assert.equal(captured.allocation.rows,0);assert.equal(result.status,'incomplete');assert.equal(result.snapshot.completeness.complete,false);
});
test('held incomplete callback abort cancels native reader without waiting and never publishes a qualified result',async()=>{
 const original=globalThis.fetch,controller=new AbortController();let release,pending,metadataCalls=0,cancelled=0,qualified=0;
 const body=new ReadableStream({start(stream){stream.enqueue(encode(page));stream.enqueue(encode(incomplete('held')));},cancel(){cancelled++;}});
 try{
  globalThis.fetch=async()=>response([],body);
  pending=fetchEvidenceProgress({...clientArgs,signal:controller.signal,onValidatedIncomplete:()=>{metadataCalls++;return new Promise(resolve=>release=resolve);},onQualifiedResult:()=>qualified++});pending.catch(()=>{});
  await flush();assert.equal(metadataCalls,1);controller.abort();await assert.rejects(pending,{name:'AbortError'});assert.equal(cancelled,1);assert.equal(body.locked,false);assert.equal(qualified,0);release();await flush();assert.equal(qualified,0);
 }finally{controller.abort();release?.();await pending?.catch(()=>{});globalThis.fetch=original;}
});
test('actual client qualifies only matching validated incomplete origin, preserving exact root unknown-version metadata',async()=>{
 const original=globalThis.fetch,message='large '+ 'x'.repeat(65536);let captured,qualified;
 try{
  globalThis.fetch=async()=>response([page,incomplete(message)]);
  const result=await fetchEvidenceProgress({...clientArgs,onValidatedIncomplete:(error,allocation)=>captured={error,allocation},onQualifiedResult:(value,origin)=>qualified={value,origin}});
  assert.ok(captured);assert.equal(qualified.value,result);assert.equal(qualified.origin.kind,'validated-incomplete');assert.equal(qualified.origin.error,captured.error);assert.equal(result.completionError,message);assert.equal(result.versionStatus,'unverified');assert.deepEqual(result.sourceVersions,[]);assert.equal(result.completeness.complete,false);assert.deepEqual(result.features,[]);
 }finally{globalThis.fetch=original;}
});
test('extra framing after validated incomplete metadata cannot qualify a result even with an identical diagnostic message',async()=>{
 const original=globalThis.fetch;let metadata=0,qualified=0;
 try{
  globalThis.fetch=async()=>response([page,incomplete('Frame after evidence terminal.'),{...common,seq:2,type:'unexpected'}]);
  const result=await fetchEvidenceProgress({...clientArgs,onValidatedIncomplete:()=>metadata++,onQualifiedResult:()=>qualified++});
  assert.equal(metadata,1);assert.equal(qualified,0);assert.equal(result.status,'partial');assert.equal(result.completeness.complete,false);assert.deepEqual(result.features,[]);
 }finally{globalThis.fetch=original;}
});
