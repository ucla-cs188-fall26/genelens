import {referenceViewportRegion} from '../shared/reference-viewport-region.js';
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
async function fixture(run){const previous=globalThis.fetch,token={},governor=createEvidenceResourceGovernor({capacity,foregroundReserve});let current=true,store,source;const ledger=createGovernedEvidenceResourceLedger({governor,actorId:'actor',sessionToken:token,isCurrent:()=>current,capacity,foregroundReserve});
 try{globalThis.fetch=async url=>{const q=new URL(url,'http://fixture');return new Response(JSON.stringify({genome:'hg38',chrom:q.searchParams.get('chrom'),start:Number(q.searchParams.get('start')),end:Number(q.searchParams.get('end')),sequence:'ACGT'.repeat(4),source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-30T00:00:00Z'}),{headers:{'content-type':'application/json'}});};
 store=createReferenceSequenceStore({actorId:'actor',sessionToken:token,isCurrent:()=>current,resources:{ledger,...resources},request:fetchReferenceRegion});const query={source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:16,consumerId:'viewport',generation:{},purpose:'visible-sequence'};source=store.acquire(query);await source.ready;await run({store,source,query,governor,ledger,retire(){current=false;store.dispose();ledger.dispose();governor.dispose();}});
 }finally{source?.release();store?.dispose();ledger.dispose();governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}}

test('original source-intent wrapper holds independent App and Canvas aliases through source retirement',()=>fixture(async f=>{
 let root,app,scene;const group=new Group();try{
  const coverage=f.source.coverage();await assert.rejects(prepareReferenceStreamPresentation({...coverage}),/Original/);root=await prepareReferenceStreamPresentation(coverage);const value=root.value;
  assert.equal(value.referenceCoverage,coverage);assert.equal(value.sequence,coverage.sequence);assert.equal(value.genome,coverage.source.assembly);assert.deepEqual(value.tracks,[]);assert.deepEqual(value.warnings,[]);
  assert.equal(readReferenceStreamPresentation({...value}),null);
  app=root.capture('app',Symbol('app'));scene=root.capture('scene',Symbol('canvas'));assert.equal(root.capture('scene',Symbol('other root')),null);
  let appRaw=app.value;group.userData.region=scene.value;assert.equal(root.completePublication(),true);
  f.source.release();f.retire();assert.equal(app.value,null);assert.equal(scene.value,null);assert.equal(group.userData.region.sequence,'ACGT'.repeat(4));
  appRaw=null;app.release();app=null;assert.ok(f.governor.diagnostics().used.retainedBytes>=resources.storeReservation.retainedBytes);
  group.userData.region=null;scene.release();scene=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{group.userData.region=null;app?.release();scene?.release();root?.abandon();}
}));
test('unmounted wrapper abandonment clears both prepaid slots and future cleanup cannot release another wrapper',()=>fixture(async f=>{
 const a=await prepareReferenceStreamPresentation(f.source.coverage()),b=await prepareReferenceStreamPresentation(f.source.coverage());let app,scene;
 try{a.abandon();a.abandon();assert.equal(a.value,null);assert.ok(b.value);app=b.capture('app',Symbol('Bapp'));scene=b.capture('scene',Symbol('Bscene'));assert.ok(app.value);a.acknowledgeUnused('scene');assert.ok(scene.value);b.completePublication();f.source.release();f.retire();app.release();app=null;assert.ok(f.governor.diagnostics().used.retainedBytes);scene.release();scene=null;assert.deepEqual(f.governor.diagnostics().used,zero);}finally{a.abandon();b.abandon();app?.release();scene?.release();}
}));
test('new Canvas incarnation independently admits exact original region while old Canvas remains physically held',()=>fixture(async f=>{
 let root,app,old,next;const a=new Group(),b=new Group();
 try{
  root=await prepareReferenceStreamPresentation(f.source.coverage());const value=root.value,descriptor=readReferenceStreamPresentation(value);
  app=root.capture('app',Symbol('app'));old=root.capture('scene',Symbol('old Canvas'));a.userData.region=old.value;
  const owner=Symbol('new Canvas');next=await descriptor.prepareCapture('scene',owner);
  assert.notEqual(next,old);assert.equal(next.value,value);b.userData.region=next.value;root.completePublication();
  f.source.release();f.retire();app.release();app=null;
  a.userData.region=null;old.release();old=null;
  assert.equal(b.userData.region.sequence,'ACGT'.repeat(4));assert.ok(f.governor.diagnostics().used.retainedBytes>0);
  b.userData.region=null;next.release();next=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{a.userData.region=null;b.userData.region=null;app?.release();old?.release();next?.release();root?.abandon();}
}));

test('same Canvas owner deduplicates a queued source loan and cancellation keeps the old physical graph',()=>fixture(async f=>{
 let root,old,blocker;const controller=new AbortController();
 try{
  root=await prepareReferenceStreamPresentation(f.source.coverage());old=root.capture('scene',Symbol('old'));
  const descriptor=readReferenceStreamPresentation(root.value),before=f.store.stats().reservedSnapshotBytes;
  const {capacity,used}=f.ledger.diagnostics();blocker=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,transientBytes:capacity.transientBytes-used.transientBytes}});await blocker.ready;
  const owner=Symbol('queued replacement'),a=descriptor.prepareCapture('scene',owner,{signal:controller.signal}),b=descriptor.prepareCapture('scene',owner,{signal:controller.signal});
  const rejected=Promise.all([assert.rejects(a,{name:'AbortError'}),assert.rejects(b,{name:'AbortError'})]);
  await new Promise(setImmediate);assert.equal(f.store.stats().reservedSnapshotBytes,before+64,'one exact owner owns one pending snapshot');
  controller.abort();await rejected;assert.equal(f.store.stats().reservedSnapshotBytes,before);assert.ok(old.value);
  blocker.release();blocker.finish();blocker=null;
  const next=await descriptor.prepareCapture('scene',owner);assert.ok(next.value);next.release();next.release();assert.ok(old.value);
  root.abandon();old.release();old=null;f.source.release();f.retire();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{controller.abort();blocker?.release();blocker?.finish();old?.release();root?.abandon();}
}));

test('typed P constructor exposes immutable owned header and arrays while preserving exact borrowed coverage',()=>fixture(async f=>{
 let root;
 try{
  const coverage=f.source.coverage(),originalSequence=coverage.sequence;
  root=await prepareReferenceStreamPresentation(coverage);const value=root.value;
  assert.equal(value.referenceCoverage,coverage);
  assert.throws(()=>{value.sequence='caller replacement';},TypeError,'caller fields cannot replace authentic constructor payload');
  assert.throws(()=>{value.genome='caller assembly';},TypeError);
  assert.throws(()=>{value.referenceCoverage={sequence:'caller DTO'};},TypeError);
  assert.throws(()=>value.tracks.push({source:'caller track'}),TypeError);
  assert.throws(()=>value.warnings.push('caller warning'),TypeError);
  assert.equal(value.sequence,originalSequence);assert.equal(value.genome,coverage.source.assembly);
  assert.equal(value.referenceCoverage,coverage);assert.ok(Object.isFrozen(value));assert.ok(Object.isFrozen(value.tracks));assert.ok(Object.isFrozen(value.warnings));
  const legacy=referenceViewportRegion(coverage,{genome:coverage.source.assembly,chrom:coverage.chrom,governed:true});
  legacy.sequence='legacy value';legacy.tracks.push({name:'legacy track'});legacy.warnings.push('legacy warning');
  assert.equal(Object.isFrozen(legacy),false);assert.equal(value.sequence,originalSequence);assert.deepEqual(value.tracks,[]);assert.deepEqual(value.warnings,[]);
 }finally{root?.abandon();}
}));
