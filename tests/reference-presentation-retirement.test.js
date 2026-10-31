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


test('P-only explicit retirement cancels a real blocked resource wait without refunding raw App/Canvas aliases',()=>fixture(async f=>{
 let root,app,scene,blocker,ticket,appRaw;const group=new Group();let signal,stop,aborts=0;
 try{
  await new Promise(setImmediate);const before={...f.governor.diagnostics().used};
  root=await prepareReferenceStreamPresentation(f.source.coverage());const expected=estimateEvidenceEnvelope({intentUnits:0,aliasCount:140}).retainedCost;
  const rootUse={...f.governor.diagnostics().used};
  const descriptor=readReferenceStreamPresentation(root.value);app=root.capture('app',Symbol('app'));scene=root.capture('scene',Symbol('scene'));appRaw=app.value;group.userData.region=scene.value;root.completePublication();
  signal=root.retirementSignal;assert.equal(descriptor.retirementSignal,signal);assert.equal(app.retirementSignal,signal);assert.equal(scene.retirementSignal,signal);
  const {capacity,used}=f.ledger.diagnostics();blocker=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,transientBytes:capacity.transientBytes-used.transientBytes}});await blocker.ready;
  ticket=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,transientBytes:1}});const rejected=assert.rejects(ticket.ready,{name:'AbortError'});assert.equal(ticket.snapshot().status,'waiting');
  stop=()=>{aborts++;ticket.release();};signal?.addEventListener('abort',stop,{once:true});
  root.release();assert.equal(ticket.snapshot().status,'released','P release must notify the blocked subscriber synchronously');await rejected;
  for(const key of Object.keys(zero))assert.equal(rootUse[key]-before[key],expected[key]??0,'root prepayment includes exactly the named extra twelve aliases');
  assert.ok(signal instanceof AbortSignal);assert.equal(signal.aborted,true);root.release();root.abandon();assert.equal(aborts,1);
  assert.equal(app.value,null);assert.equal(scene.value,null);assert.equal(appRaw.sequence,'ACGT'.repeat(4));assert.equal(group.userData.region.sequence,'ACGT'.repeat(4));
  f.source.release();f.retire();blocker.release();blocker.finish();blocker=null;appRaw=null;app.release();app=null;assert.ok(f.governor.diagnostics().used.retainedBytes>0);
  group.userData.region=null;scene.release();scene=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{signal?.removeEventListener('abort',stop);ticket?.release();ticket?.finish();blocker?.release();blocker?.finish();appRaw=null;group.userData.region=null;app?.release();scene?.release();root?.abandon();}
}));

test('observed source-current false latches one retirement signal while data ACK remains independent',()=>fixture(async f=>{
 let root,app,scene,raw;let aborts=0;
 try{
  root=await prepareReferenceStreamPresentation(f.source.coverage());app=root.capture('app',Symbol('app'));scene=root.capture('scene',Symbol('scene'));raw=scene.value;root.completePublication();
  const signal=root.retirementSignal;signal?.addEventListener('abort',()=>{aborts++;},{once:true});f.source.release();assert.equal(root.isCurrent(),false);assert.equal(signal?.aborted,true);assert.equal(root.isCurrent(),false);assert.equal(aborts,1);
  root.release();root.abandon();assert.equal(aborts,1);f.retire();app.release();app=null;assert.equal(raw.sequence,'ACGT'.repeat(4));assert.ok(f.governor.diagnostics().used.retainedBytes>0);raw=null;scene.release();scene=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{raw=null;app?.release();scene?.release();root?.abandon();}
}));
