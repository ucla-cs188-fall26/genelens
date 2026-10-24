import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceSharedReader} from '../src/evidence-shared-reader.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
import {fetchReferenceRegion} from '../src/reference-region-client.js';
import {evidenceWireResponse} from './helpers/evidence-wire-response.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected');
const intent=id=>({id:'alias-'+id,catalogId:'catalog-'+id,sourceTrack:'provider-'+id,assembly:'hg38',source:'UCSC',kind:'signal'});
const input=(id='A',patch={})=>({intent:intent(id),assembly:'hg38',chrom:'chr1',tile:{start:0,end:16},...patch});
async function fixture(run,options={}){
 const prior=globalThis.fetch,scope={actorId:'A',sessionToken:{}},governor=createEvidenceResourceGovernor(policy.aggregate),ledgers=[],factories=[],leases=[],pins=[],requests=[],stores=[];let current=true;
 const flush=async()=>{for(let i=0;i<120;i++)await Promise.resolve();};
 const ledger=(part=policy.evidence)=>{const value=createGovernedEvidenceResourceLedger({governor,...scope,isCurrent:()=>current,...part});ledgers.push(value);return value;},E=ledger();
 const make=(patch={})=>{const value=createEvidenceSharedReader({...scope,isCurrent:()=>current,resourceLedger:E,resourcePolicy:{...policy.evidence.readerPolicy,dependencyPriority:'structure'},dependencyScope:{workspaceId:'work',isCurrent:()=>current},...patch});factories.push(value);return value;};const factory=make();
 const acquire=(value,owner=factory)=>{const lease=owner.acquire(value);leases.push(lease);return lease;},selected=(id='A',patch={})=>acquire(input(id,{intent:{...intent(id),id:'selected-'+id},dependency:{context:'selected-evidence',token:{},isCurrent:()=>current},...patch}));
 try{
  globalThis.fetch=async(raw,fetchOptions={})=>{
   const url=new URL(raw,'http://fixture'),request={url,signal:fetchOptions.signal,cancels:0};requests.push(request);
   if(url.pathname==='/api/region'){const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));return new Response(JSON.stringify({genome:'hg38',chrom:'chr1',start,end,sequence:'N'.repeat(end-start),source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-23T00:00:00Z'}),{headers:{'content-type':'application/json'}});}
   assert.equal(url.pathname,'/api/track');const contextual=url.searchParams.get('context')==='selected-evidence',provider=url.searchParams.get('id').replace('catalog-','provider-'),data=options.data?.(request,requests.length)??{sourceVersion:'v1',fetchedAt:contextual?'2026-10-23T01:00:00Z':'2026-10-23T00:00:00Z',features:[{id:'row',start:1,end:4,value:options.conflict&&contextual?1:0}]};
   const wire=evidenceWireResponse(url,data,{sourceTrack:provider}),lines=(await wire.text()).trim().split('\n');request.frames=lines;
   const body=new ReadableStream({start(controller){request.controller=controller;},cancel(){request.cancelled=true;request.cancels++;return new Promise(resolve=>request.finishCancel=resolve);}});
   request.sendRoot=()=>{request.controller.enqueue(new TextEncoder().encode(lines[0]+'\n'));request.rootSent=true;};request.sendTerminal=()=>{if(!request.rootSent)request.sendRoot();request.controller.enqueue(new TextEncoder().encode(lines[1]+'\n'));request.controller.close();request.closed=true;};
   return new Response(body,{headers:wire.headers});
  };
  const trackCalls=()=>requests.filter(request=>request.url.pathname==='/api/track');
  await run({scope,E,governor,factory,make,acquire,selected,flush,requests:trackCalls,allRequests:requests,keep:owner=>{pins.push(owner);return owner;},retire:()=>{current=false;},reference:()=>{const P=ledger(policy.reference),store=createReferenceSequenceStore({...scope,isCurrent:()=>current,resources:{...policy.reference,ledger:P},request:fetchReferenceRegion});stores.push(store);const lease=store.acquire({source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:16,consumerId:'visible',generation:{},purpose:'visible-sequence'});leases.push(lease);return lease;}});
 }finally{
  try{for(const lease of leases)lease.release();for(const factory of factories)factory.dispose();for(const store of stores)store.dispose();await flush();for(const request of requests){request.finishCancel?.();if(request.controller&&!request.closed&&!request.cancelled){request.controller.close();request.closed=true;}}await flush();for(const owner of pins)owner?.release();for(const child of ledgers)child.dispose();governor.dispose();await flush();assert.deepEqual(governor.diagnostics().used,zero);}
  finally{globalThis.fetch=prior;}
 }
}
test('two held ordinary E streams plus selected contextual third body are separately admitted while actual P1 stays usable',()=>fixture(async f=>{
 const a=f.acquire(input('A')),b=f.acquire(input('B'));await f.flush();assert.equal(f.requests().length,2);assert.equal(f.governor.diagnostics().used.readers,2);const chosen=f.selected('A');await f.flush();assert.equal(chosen.shared,true);assert.equal(f.requests().length,3,'selected third body must actually attach P2 demand despite saturated ordinary E2');assert.equal(f.governor.diagnostics().used.readers,3);assert.equal(f.factory.diagnostics().resources,2,'context never becomes a new biological/cache key');const context=f.requests().find(request=>request.url.searchParams.has('context'));assert.equal(context.url.searchParams.get('context'),'selected-evidence');assert.equal(context.url.searchParams.get('workspaceId'),'work');assert.equal(context.url.searchParams.has('priority'),false);assert.equal(chosen.snapshot().priority,'structure');
 const visible=f.reference(),coverage=await visible.ready;assert.equal(coverage.status,'ready');assert.equal(coverage.sequence,'N'.repeat(16));assert.equal(f.allRequests.filter(request=>request.url.pathname==='/api/region').length,1);assert.equal(f.governor.diagnostics().used.readers,3);void a;void b;
}));
test('retiring contextual demand leaves ordinary body alive and charges the held decoder until actual cancel confirmation',()=>fixture(async f=>{
 const ordinary=f.acquire(input()),chosen=f.selected();await f.flush();assert.equal(f.requests().length,2);const contextual=f.requests().find(request=>request.url.searchParams.has('context')),base=f.requests().find(request=>!request.url.searchParams.has('context'));chosen.release();await assert.rejects(chosen.ready,{name:'AbortError'});await f.flush();assert.equal(contextual.signal.aborted,true);assert.equal(contextual.cancels,1);assert.equal(base.signal.aborted,false);assert.equal(f.governor.diagnostics().used.readers,2);contextual.finishCancel();await f.flush();assert.equal(f.governor.diagnostics().used.readers,1);base.sendTerminal();const result=await ordinary.ready,owner=f.keep(ordinary.takeResultOwnership());assert.ok(owner);assert.equal(result.features[0].value,0);
}));
test('late selected alias shares its class body and timestamp-only root observations yield one canonical adoption',()=>fixture(async f=>{
 const roots=[],ordinary=f.acquire(input('A',{onRoot:value=>roots.push(value.id)}));await f.flush();f.requests()[0].sendRoot();await f.flush();const chosen=f.selected('A',{onRoot:value=>roots.push(value.id)});await f.flush();assert.equal(f.requests().length,2);const late=f.selected('A',{intent:{...intent('A'),id:'late-selected-A'},onRoot:value=>roots.push(value.id)});await f.flush();assert.equal(f.requests().length,2,'same-class aliases share one context body');const context=f.requests().find(request=>request.url.searchParams.has('context'));context.sendRoot();await f.flush();context.sendTerminal();const values=await Promise.all([ordinary.ready,chosen.ready,late.ready]);assert.equal(values[0].features,values[1].features);assert.equal(values[1].features,values[2].features);assert.deepEqual(values.map(value=>value.id),['alias-A','selected-A','late-selected-A']);assert.equal(roots.filter(id=>id==='alias-A').length,1);assert.equal(roots.filter(id=>id==='selected-A').length,1);for(const lease of [ordinary,chosen,late])assert.ok(f.keep(lease.takeResultOwnership()));
}));
test('conflicting already observed contextual biological rows refuse coherent adoption instead of selecting a privileged newer result',()=>fixture(async f=>{
 const ordinary=f.acquire(input()),chosen=f.selected();await f.flush();assert.equal(f.requests().length,2);f.requests()[0].sendRoot();await f.flush();f.requests()[1].sendRoot();await f.flush();await assert.rejects(ordinary.ready,error=>error.name==='EvidenceObservationConflictError');await assert.rejects(chosen.ready,error=>error.name==='EvidenceObservationConflictError');assert.equal(ordinary.takeResultOwnership(),null);assert.equal(chosen.takeResultOwnership(),null);
},{conflict:true}));
test('reentrant selected admission observer release spends no native body and preserves original held streams',()=>fixture(async f=>{
 f.acquire(input('A'));f.acquire(input('B'));await f.flush();const chosen=f.selected('A');assert.equal(chosen.snapshot().priority,'structure');const off=chosen.subscribeResource(state=>{if(state.status==='admitted')chosen.release();});try{await assert.rejects(chosen.ready,{name:'AbortError'});await f.flush();assert.equal(f.requests().length,2,'no contextual native delegate after observer retires admitted ticket');assert.equal(f.governor.diagnostics().used.readers,2);}finally{off();}
}));
test('factory workspace scope and old selection token retirement cannot borrow current ordinary or replacement context authority',()=>fixture(async f=>{
 const ordinary=f.acquire(input());await f.flush();assert.throws(()=>f.make({dependencyScope:{workspaceId:'bad/work',isCurrent:()=>true}}),/workspace|context/i);let current=true;const old=f.selected('A',{dependency:{context:'selected-evidence',token:{},isCurrent:()=>current}});await f.flush();assert.equal(f.requests().length,2);current=false;old.release();const fresh=f.selected('A');await f.flush();assert.equal(f.requests().length,3);assert.equal(f.requests()[1].signal.aborted,true);assert.equal(f.requests()[2].signal.aborted,false);f.requests()[1].finishCancel?.();await f.flush();assert.equal(f.requests()[2].signal.aborted,false);assert.equal(f.requests()[0].signal.aborted,false);void ordinary;void fresh;
}));
