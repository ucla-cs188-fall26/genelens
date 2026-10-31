import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {loadOwnedChromosomeOverview} from '../src/owned-chromosome-overview.js';
import {workspaceJSONShape,OVERVIEW_SHAPE_HEADER} from '../server/workspace-json-publication.js';
const v=(readers=0,transientBytes=0,retainedBytes=0,rowSlots=0,keySlots=0)=>({readers,transientBytes,retainedBytes,rowSlots,keySlots});
const tick=()=>new Promise(setImmediate);
const claim=(ledger,key,cost)=>ledger.request({key,subscriber:{},priority:'evidence',reservation:cost});
const finish=t=>{if(!t)return;const status=t.snapshot().status;t.release();if(['admitted','retiring','finished'].includes(status))t.finish();};

test('actual overview header admission can finish while an earlier third reader waits behind two held readers',async()=>{
 const capacity=v(2,100000000,100000000,1000000,1000000),governor=createEvidenceResourceGovernor({capacity,foregroundReserve:v()}),sessionToken={},ledger=createGovernedEvidenceResourceLedger({governor,actorId:'u',sessionToken,isCurrent:()=>true,capacity,foregroundReserve:v()}),scope={ledger,actorId:'u',sessionToken},previous=globalThis.fetch,controller=new AbortController();let third,source,settled=false,pending;
 const held=claim(ledger,'original-stream',v(1,100,100,10,10));await held.ready;
 const overview={genome:'hg38',chrom:'chr11',size:135086622,genes:Array.from({length:1802},(_,i)=>({id:'gene'+i,start:i*100,end:i*100+50})),track:{source:'SIMULATED deterministic admission fixture'}},body=JSON.stringify(overview);
 globalThis.fetch=async()=>{assert.equal(governor.diagnostics().used.readers,2);third=claim(ledger,'queued-third-reader',v(1,100,100,10,10));assert.equal(third.snapshot().status,'waiting');return new Response(body,{headers:{[OVERVIEW_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(body))}});};
 try{
  pending=loadOwnedChromosomeOverview({scope,genome:'hg38',chrom:'chr11',size:overview.size,isCurrent:()=>true,signal:controller.signal,schedule:()=>Promise.resolve()}).then(value=>{source=value;settled=true;return value;});pending.catch(()=>{});
  for(let i=0;i<12;i++)await tick();assert.equal(settled,true,'fitting zero-reader source constructor must not deadlock behind a reader waiting for its held transport');assert.equal(source.overview.genes.length,1802);assert.equal(third.snapshot().status,'admitted');assert.equal(governor.diagnostics().used.readers,2,'original stream and third reader remain charged until actual finish');
 }finally{controller.abort();await pending?.catch(()=>{});source?.retire();finish(held);finish(third);globalThis.fetch=previous;ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,v());}
});

for(const dimension of ['transientBytes','retainedBytes','rowSlots','keySlots'])test(`zero-reader backfill preserves head ${dimension} quota and both reader/body FIFO`,async()=>{
 const ledger=createEvidenceResourceLedger({actorId:'u',sessionToken:{},isCurrent:()=>true,capacity:v(2,100,100,100,100),foregroundReserve:v()}),a=claim(ledger,'A',v(1,10,10,10,10)),b=claim(ledger,'B',v(1,10,10,10,10));await Promise.all([a.ready,b.ready]);
 const head=claim(ledger,'head',v(1,30,30,30,30)),reader=claim(ledger,'smaller-reader',v(1)),competing=claim(ledger,'competing-zero',{...v(),[dimension]:51}),follower=claim(ledger,'smaller-zero',{...v(),[dimension]:50});
 try{assert.equal(head.snapshot().status,'waiting');assert.equal(reader.snapshot().status,'waiting');assert.equal(competing.snapshot().status,'waiting','cannot spend any head protected free quota');assert.equal(follower.snapshot().status,'waiting','must not overtake first blocked zero-reader body');assert.deepEqual(ledger.diagnostics().used,v(2,20,20,20,20));finish(a);await head.ready;assert.equal(reader.snapshot().status,'waiting');}
 finally{for(const t of [a,b,head,reader,competing,follower])finish(t);ledger.dispose();assert.deepEqual(ledger.diagnostics().used,v());}
});
