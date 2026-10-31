import {prepareReferenceStreamRootReceiver} from '../src/reference-stream-presentation-receiver.js';
import {prepareReferenceStreamOpenControl,retireReferenceStreamOpenControl} from '../src/reference-stream-open-control.js';
import {prepareReferenceStreamPresentation,readReferenceStreamPresentation} from '../shared/reference-stream-presentation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Group} from 'three';
import {createReferenceSequenceStore,retainReferenceCoverageBacking,readReferenceSequenceCoverage,scopeReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {fetchReferenceRegion} from '../src/reference-region-client.js';
const Mi=1024*1024,zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},capacity={readers:3,transientBytes:192*Mi,retainedBytes:128*Mi,rowSlots:65536,keySlots:16*Mi},foregroundReserve={readers:1,transientBytes:64*Mi,retainedBytes:36*Mi,rowSlots:16384,keySlots:4*Mi};
const resources={nativeReservation:{readers:1,transientBytes:64*Mi,retainedBytes:2*Mi,rowSlots:8192,keySlots:4*Mi},storeReservation:{...zero,retainedBytes:32*Mi,rowSlots:8192},priorityByPurpose:{'visible-sequence':'foreground','motif-halo':'evidence','transcript-flank':'evidence',prefetch:'evidence'},serverClassByPurpose:{'visible-sequence':'foreground','motif-halo':'background','transcript-flank':'background',prefetch:'prefetch'}};
async function fixture(run){const previous=globalThis.fetch,token={},governor=createEvidenceResourceGovernor({capacity,foregroundReserve});let current=true,store,source,fetches=0;const ledger=createGovernedEvidenceResourceLedger({governor,actorId:'actor',sessionToken:token,isCurrent:()=>current,capacity,foregroundReserve});
 try{globalThis.fetch=async url=>{fetches++;const q=new URL(url,'http://fixture');return new Response(JSON.stringify({genome:'hg38',chrom:q.searchParams.get('chrom'),start:Number(q.searchParams.get('start')),end:Number(q.searchParams.get('end')),sequence:'ACGT'.repeat(4),source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-30T00:00:00Z'}),{headers:{'content-type':'application/json'}});};
 store=createReferenceSequenceStore({actorId:'actor',sessionToken:token,isCurrent:()=>current,resources:{ledger,...resources},request:fetchReferenceRegion});const query={source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:16,consumerId:'viewport',generation:{},purpose:'visible-sequence'};source=store.acquire(query);await source.ready;await run({store,source,query,governor,ledger,fetches:()=>fetches,retire(){current=false;store.dispose();ledger.dispose();governor.dispose();}});
 }finally{source?.release();store?.dispose();ledger.dispose();governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}}


function fillOrdinary(f){const {capacity,used}=f.ledger.diagnostics();const count=capacity.rowSlots-foregroundReserve.rowSlots-used.rowSlots;assert.ok(count>0);return f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,rowSlots:count}});}
test('actual visible-source P root and receiver use reserved capacity while unrelated halo stays queued',()=>fixture(async f=>{
 let root,receiver,halo,blocker,pv,ph;const visibleAbort=new AbortController(),haloAbort=new AbortController();let ready=false;
 try{
  halo=f.store.acquire({...f.query,consumerId:'halo',generation:{},purpose:'motif-halo'});await halo.ready;assert.equal(f.fetches(),1,'independent consumers share actual verified bytes');
  blocker=fillOrdinary(f);await blocker.ready;
  pv=prepareReferenceStreamPresentation(f.source.coverage(),{signal:visibleAbort.signal}).then(value=>{root=value;ready=true;return value;});pv.catch(()=>{});
  ph=prepareReferenceStreamPresentation(halo.coverage(),{signal:haloAbort.signal,priority:'foreground',purpose:'visible-sequence'});const rejected=assert.rejects(ph,{name:'AbortError'});
  await new Promise(setImmediate);assert.equal(ready,true,'ready visible DNA metadata must use its existing foreground reserve');assert.ok(root.value);assert.equal(f.ledger.diagnostics().waiting>0,true,'unrelated halo remains ordinary, caller priority hint ignored');
  receiver=await prepareReferenceStreamRootReceiver(root);const cell=await receiver.prepareRoot(root);let body=receiver.readApp(cell);assert.equal(body.sequence,'ACGT'.repeat(4));body=null;
  haloAbort.abort();await rejected;assert.equal(f.fetches(),1);receiver.close();receiver.acknowledgeAppUnmount();receiver=null;
 }finally{visibleAbort.abort();haloAbort.abort();blocker?.release();blocker?.finish();await Promise.allSettled([pv,ph]);receiver?.close();receiver?.acknowledgeAppUnmount();root?.abandon();halo?.release();}
}));

test('proactive Note child does not borrow visible-DNA priority and cancellation preserves the visible parent',()=>fixture(async f=>{
 let root,receiver,blocker,pending,child;const controller=new AbortController();let settled=false;
 try{
  root=await prepareReferenceStreamPresentation(f.source.coverage());receiver=await prepareReferenceStreamRootReceiver(root);const cell=await receiver.prepareRoot(root),source={cell,receiver};
  blocker=fillOrdinary(f);await blocker.ready;
  pending=prepareReferenceStreamOpenControl(source,{signal:controller.signal,priority:'foreground'}).then(value=>{settled=true;child=value;return value;});const rejected=assert.rejects(pending,{name:'AbortError'});
  await new Promise(setImmediate);assert.equal(settled,false,'proactive child metadata leaves reserve for visible DNA');assert.equal(receiver.readApp(cell).sequence,'ACGT'.repeat(4));
  controller.abort();await rejected;assert.equal(receiver.readApp(cell).sequence,'ACGT'.repeat(4));assert.equal(f.fetches(),1);
 }finally{controller.abort();blocker?.release();blocker?.finish();await Promise.allSettled([pending]);retireReferenceStreamOpenControl(child);receiver?.close();receiver?.acknowledgeAppUnmount();root?.abandon();}
}));
