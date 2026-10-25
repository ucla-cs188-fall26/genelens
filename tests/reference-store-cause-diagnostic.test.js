import test from 'node:test';
import assert from 'node:assert/strict';
import {createReferenceSequenceStore,readReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {fetchReferenceRegion} from '../src/reference-region-client.js';
import {recordReferenceStoreCause,referenceStoreDiagnosticEnabled} from '../shared/reference-store-cause-diagnostic.js';
const flush=async()=>{for(let index=0;index<200;index++)await Promise.resolve();};
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};

test('actual original decoder/store links a validated winner and retired sibling to the same admitted task and ready ordinary consumer',async()=>{
 const previous=globalThis.fetch,previousWindow=globalThis.window,host={__BIOLENS_REFERENCE_STORE_DIAGNOSTIC__:true},policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),scope={actorId:'actor',sessionToken:{},isCurrent:()=>true};
 globalThis.window=host;
 const governor=createEvidenceResourceGovernor(policy.aggregate),ledger=createGovernedEvidenceResourceLedger({...scope,...policy.reference,governor}),records=[];
 const source={provider:'UCSC',assembly:'hg38',hubUrl:null,version:null};let store,foreground,ordinary;
 globalThis.fetch=async(raw,{signal})=>{
  const url=new URL(raw,'http://fixture'),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end')),record={url,signal,cancelled:false};records.push(record);
  return new Response(new ReadableStream({start(controller){record.close=()=>controller.close();controller.enqueue(new TextEncoder().encode(JSON.stringify({genome:'hg38',chrom:'chr1',start,end,sequence:'N'.repeat(end-start),source:'UCSC',sourceVersion:'v1',tracks:[]})));},cancel(){record.cancelled=true;}}),{headers:{'content-type':'application/json'}});
 };
 try{
  store=createReferenceSequenceStore({...scope,resources:{...policy.reference,ledger},dependencyScope:{workspaceId:'workspace',isCurrent:()=>true},request:fetchReferenceRegion});
  foreground=store.acquire({source,chrom:'chr1',start:0,end:542,purpose:'visible-sequence',consumerId:'visible',generation:{}});await flush();
  ordinary=store.acquire({source,chrom:'chr1',start:0,end:20,purpose:'transcript-flank',consumerId:'automatic-transcript-flank',generation:{}});await flush();
  assert.equal(records.length,2);
  const visible=records.find(record=>record.url.searchParams.get('purpose')==='visible-sequence'),background=records.find(record=>record.url.searchParams.get('purpose')==='transcript-flank');
  assert.equal(background.url.searchParams.get('start'),'0');assert.equal(background.url.searchParams.get('end'),'542','ordinary physical delivery shares the pending broad canonical task, not its narrow consumer coordinates');
  assert.equal(background.signal.aborted,false);assert.equal(background.cancelled,false);
  visible.close();await flush();
  const [shown,flank]=await Promise.all([foreground.ready,ordinary.ready]);
  assert.equal(shown.status,'ready');assert.equal(flank.status,'ready');assert.equal(flank.sequence,'N'.repeat(20));
  assert.equal(background.signal.aborted,true);assert.equal(background.cancelled,true,'the original decoder acknowledges cancellation of the losing physical delivery');
  const authority=readReferenceSequenceCoverage(ordinary.coverage(),{actorId:'actor',genome:'hg38',chrom:'chr1'});assert.ok(authority);assert.equal(authority.isCurrent(),true);
  assert.equal(records.length,2,'the ordinary consumer does not reacquire its already satisfied interval');
  const diagnostic=host.__BIOLENS_REFERENCE_STORE_CAUSES__.snapshot();assert.equal(diagnostic.overflow,false);
  const winner=diagnostic.rows.find(row=>row.event==='delivery-chosen'&&row.kind==='foreground');assert.ok(winner);
  const binding=host.__BIOLENS_REFERENCE_DELIVERY_BINDINGS__.forSignal(background.signal);
  assert.equal(binding.task,winner.task);assert.equal(binding.kind,'background');assert.equal(binding.start,0);assert.equal(binding.end,542);
  assert.ok(diagnostic.rows.some(row=>row.event==='delivery-retired'&&row.delivery===binding.delivery&&row.cause==='winner-selection'));
  assert.equal(host.__BIOLENS_REFERENCE_DELIVERY_BINDINGS__.forSignal(new AbortController().signal),null);
  let probes=0;const unknown=new Proxy({}, {get(){probes++;throw Error('probe');},getPrototypeOf(){probes++;throw Error('probe');}});
  assert.equal(host.__BIOLENS_REFERENCE_DELIVERY_BINDINGS__.forSignal(unknown),null);assert.equal(probes,0);
  const fakeSignal=new AbortController().signal;recordReferenceStoreCause(host,{event:'delivery-queued',signal:fakeSignal,task:{},delivery:{}});
  assert.equal(host.__BIOLENS_REFERENCE_DELIVERY_BINDINGS__.forSignal(fakeSignal),null,'public recorder cannot register a native signal');
  assert.ok(diagnostic.rows.some(row=>row.event==='delivery-validated'&&row.delivery===winner.delivery));
  assert.ok(diagnostic.rows.some(row=>row.event==='delivery-retired'&&row.kind==='background'&&!row.winner&&row.cause==='winner-selection'&&row.task===winner.task));
  assert.ok(diagnostic.rows.some(row=>row.event==='task-admitted'&&row.task===winner.task));
  const join=diagnostic.rows.find(row=>row.event==='consumer-joined'&&row.ordinary&&row.task===winner.task);assert.ok(join);
  assert.ok(diagnostic.rows.some(row=>row.event==='consumer-settled'&&row.consumer===join.consumer&&row.status==='ready'&&row.start===0&&row.end===20));
  assert.doesNotMatch(JSON.stringify(diagnostic),/hg38|chr1|UCSC|v1|N{10}/);
 }finally{foreground?.release();ordinary?.release();store?.dispose();await flush();ledger.dispose();governor.dispose();globalThis.fetch=previous;if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;assert.deepEqual(governor.diagnostics().used,zero);}
});

test('cause diagnostic is absent without an own-data flag, never invokes getters or predicates, and bounds copied snapshots',()=>{
 const host={},input={get task(){throw Error('getter');}};
 recordReferenceStoreCause(host,input);assert.equal(Object.hasOwn(host,'__BIOLENS_REFERENCE_STORE_CAUSES__'),false);
 Object.defineProperty(host,'__BIOLENS_REFERENCE_STORE_DIAGNOSTIC__',{configurable:true,get(){throw Error('flag getter');}});
 assert.equal(referenceStoreDiagnosticEnabled(host),false);recordReferenceStoreCause(host,input);
 Object.defineProperty(host,'__BIOLENS_REFERENCE_STORE_DIAGNOSTIC__',{value:true});
 let calls=0;const object={sequence:'SECRET-SEQUENCE'},predicate=()=>{calls++;};
 recordReferenceStoreCause(host,{event:'delivery-start',task:object,delivery:predicate,source:object,status:'private-text',get consumer(){throw Error('getter');}});
 const first=host.__BIOLENS_REFERENCE_STORE_CAUSES__.snapshot();assert.equal(calls,0);assert.equal(first.rows[0].task,first.rows[0].source);assert.equal(first.rows[0].status,null);
 assert.doesNotMatch(JSON.stringify(first),/SECRET-SEQUENCE|private-text/);first.rows[0].task=999;first.rows.length=0;
 assert.equal(host.__BIOLENS_REFERENCE_STORE_CAUSES__.snapshot().rows.length,1);
 for(let index=0;index<200;index++)recordReferenceStoreCause(host,{event:'task-created',task:{}});
 const final=host.__BIOLENS_REFERENCE_STORE_CAUSES__.snapshot();assert.equal(final.rows.length,128);assert.equal(final.overflow,true);assert.equal(calls,0);
});

test('actual last-consumer retirement has a distinct cause and no fabricated ready consumer',async()=>{
 const previousWindow=globalThis.window,host={__BIOLENS_REFERENCE_STORE_DIAGNOSTIC__:true};globalThis.window=host;
 const store=createReferenceSequenceStore({actorId:'actor',sessionToken:{},request:({signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('retired','AbortError')),{once:true}))});
 try{
  const lease=store.acquire({source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:2000,end:2020,purpose:'transcript-flank',consumerId:'automatic-transcript-flank',generation:{}});await flush();lease.release();await flush();
  const rows=host.__BIOLENS_REFERENCE_STORE_CAUSES__.snapshot().rows;
  assert.ok(rows.some(row=>row.event==='task-cancelled'&&row.cause==='last-consumer'));
  assert.ok(rows.some(row=>row.event==='consumer-release'&&row.cause==='explicit-release'));
  assert.equal(rows.some(row=>row.event==='consumer-settled'&&row.status==='ready'),false);
 }finally{store.dispose();if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;}
});
