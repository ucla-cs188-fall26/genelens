import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationOwner,preservesOwnedAuthContinuity,workspacePublicationScope,readOwnedWorkspacePublication,readOwnedWorkspaceTrack,workspaceSourceReservation,isWorkspacePublicationCandidate} from '../src/owned-workspace-publication.js';
import {createSavedWorkspaceReader} from '../src/use-workspace-saved-read.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';

const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const tick=async()=>{for(let n=0;n<40;n++)await Promise.resolve();};
const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return {promise,resolve};};
const makeWorkspace=(id='A',revision=2)=>({id,revision,members:[{id:'u'}],state:{sequence:'ACGT',tracks:[{id:'genes',features:[{id:'one',start:2,end:3,metadata:{retained:['all','values']}}]}]},events:[]});
function response(value,options={}){const text=JSON.stringify(value),shape=workspaceJSONShape(text);return new Response(options.body??text,{status:options.status??200,headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(options.shape??shape)}});}
function fixture(options={}){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),workRef={current:makeWorkspace('A',1)},loadRef={current:1},authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},sessionToken={};
 const owner=createWorkspacePublicationOwner({actorId:'u',sessionToken,authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',retainTransportBytes:options.retainTransportBytes===true,schedule:options.schedule??(()=>Promise.resolve()),workQuantum:options.workQuantum??2048}),scope=workspacePublicationScope(owner);
 const begin=(workspaceId='A',isCurrent=()=>true)=>owner.beginRead({workspaceId,isCurrent});
 const accept=value=>{const token=owner.prepareAccept(value);if(workRef.current.id!==value.id)loadRef.current++;workRef.current=value;assert.ok(token);assert.equal(token.commit(),true);};
 return {owner,scope,governor,workRef,loadRef,authRef,statusRef,begin,accept,cleanup(){owner.retire();governor.dispose();}};
}

test('native API workspace response is funded before fetch, retained only after exact accept, and fully preserved',async()=>{
 const f=fixture(),original=globalThis.fetch,raw=makeWorkspace();let cap,lease;
 try{
  cap=await f.begin();assert.equal(f.governor.diagnostics().used.readers,1);
  globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/workspaces/A');assert.ok(options.signal instanceof AbortSignal);assert.equal(f.governor.diagnostics().used.readers,1);return response(raw);};
  const value=await api('/workspaces/A',undefined,{workspacePublication:cap});assert.deepEqual(value,raw);assert.equal(Object.isFrozen(value.state.tracks[0].features[0].metadata.retained),true);
  assert.equal(f.governor.diagnostics().used.readers,0);assert.equal(readOwnedWorkspacePublication(value,f.scope),null);
  f.accept(value);const descriptor=readOwnedWorkspacePublication(value,f.scope);assert.ok(descriptor);lease=await descriptor.acquire();assert.equal(lease.workspace,value);assert.equal(lease.isCurrent(),true);
  f.owner.finishRead(cap);cap=null;assert.ok(f.governor.diagnostics().used.retainedBytes>0);
  f.owner.forgetCurrent();assert.equal(lease.isCurrent(),false);assert.ok(f.governor.diagnostics().used.retainedBytes>0,'captured lease retains original physical source');
  lease.release();lease=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{if(cap)f.owner.finishRead(cap);lease?.release();f.cleanup();globalThis.fetch=original;}
});

test('auth continuity metadata is prepaid and the sole held membership expires before final physical refund',async()=>{
 const f=fixture(),original=globalThis.fetch,raw=makeWorkspace(),auth=f.authRef.current,shape=workspaceJSONShape(JSON.stringify(raw)),price=estimateEvidenceEnvelope({intentUnits:0,aliasCount:16});let cap,lease;
 try{
  const cost=workspaceSourceReservation(shape),containers=shape.objects+shape.arrays;
  const originalBytes=2*shape.bytes+2*shape.stringUnits+64*shape.totalOwnKeys+320*containers+32*shape.scalars+2048,originalRows=16*containers+2*shape.totalOwnKeys+shape.scalars+32;
  assert.equal(cost.retained.retainedBytes-originalBytes,price.retainedCost.retainedBytes);assert.equal(cost.retained.rowSlots-originalRows,price.retainedCost.rowSlots);
  cap=await f.begin();globalThis.fetch=async()=>response(raw);let value=await api('/workspaces/A',undefined,{workspacePublication:cap});f.accept(value);f.owner.finishRead(cap);cap=null;
  const before={...f.governor.diagnostics().used};lease=f.owner.captureAuthContinuity(value);assert.ok(lease);assert.equal(f.owner.captureAuthContinuity(value),null,'only one continuity slot may be active');assert.deepEqual(f.governor.diagnostics().used,before,'capture consumes the already paid slot, not an unfunded new body');
  assert.equal(preservesOwnedAuthContinuity(lease,value,auth,'u','A'),true);assert.equal(preservesOwnedAuthContinuity({...lease},value,auth,'u','A'),false);
  f.owner.retire();f.governor.dispose();assert.deepEqual(f.governor.diagnostics().used,before,'old physically held backing and metadata survive owner/parent disposal');assert.equal(readOwnedWorkspacePublication(value,f.scope),null);assert.equal(preservesOwnedAuthContinuity(lease,value,auth,'u','A'),true,'held private continuity is distinct from revoked source permission');
  value=null;f.workRef.current=null;lease.release();assert.equal(preservesOwnedAuthContinuity(lease,null,auth,'u','A'),false);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{if(cap)f.owner.finishRead(cap);lease?.release();f.cleanup();globalThis.fetch=original;}
});

test('native source retirement aborts a queued alias while captured physical source remains funded',async()=>{
 const f=fixture(),original=globalThis.fetch;let cap,held,blocker,pending,settled=false;
 try{cap=await f.begin();globalThis.fetch=async()=>response(makeWorkspace());const value=await api('/workspaces/A',undefined,{workspacePublication:cap});f.accept(value);f.owner.finishRead(cap);cap=null;const descriptor=readOwnedWorkspacePublication(value,f.scope);held=await descriptor.acquire();const status=f.scope.ledger.diagnostics(),reserve=evidenceRuntimePolicy('desktop-wire-logical-v2-selected').evidence.structureReserve;
  blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,retainedBytes:status.capacity.retainedBytes-reserve.retainedBytes-status.used.retainedBytes}});await blocker.ready;
  const caller=new AbortController();pending=descriptor.acquire({signal:caller.signal});const rejected=assert.rejects(pending,{name:'AbortError'}).then(()=>{settled=true;});await tick();assert.equal(f.scope.ledger.diagnostics().waiting,1);f.owner.forgetCurrent();await tick();assert.equal(caller.signal.aborted,false);assert.equal(held.retirementSignal.aborted,true);assert.equal(settled,true,'queued aliases must observe original source retirement before unrelated capacity is released');await rejected;assert.equal(f.scope.ledger.diagnostics().waiting,0);
 }finally{if(cap)f.owner.finishRead(cap);blocker?.release();blocker?.finish();await pending?.catch(()=>{});held?.release();f.cleanup();globalThis.fetch=original;}
});

test('a byte-identical admitted native notification GET preserves the original owned source, never an arbitrary clone',async()=>{
 const f=fixture({retainTransportBytes:true}),original=globalThis.fetch,raw=makeWorkspace();let cap,held;
 try{globalThis.fetch=async()=>response(raw);cap=await f.begin();const first=await api('/workspaces/A',undefined,{workspacePublication:cap});f.accept(first);f.owner.finishRead(cap);cap=null;held=await readOwnedWorkspacePublication(first,f.scope).acquire();const before=f.governor.diagnostics().used;
  cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true,retainIdenticalCurrent:true});const duplicate=await api('/workspaces/A',undefined,{workspacePublication:cap});assert.equal(duplicate,first);assert.equal(isWorkspacePublicationCandidate(duplicate,cap),true);assert.equal(isWorkspacePublicationCandidate({...first},cap),false);assert.equal(f.owner.prepareAccept({...first}),null);assert.equal(f.owner.prepareAccept(duplicate),null,'a reused committed source does not mint a second acceptance token');f.owner.forgetCurrent(duplicate);assert.equal(held.isCurrent(),true);f.owner.finishRead(cap);assert.equal(isWorkspacePublicationCandidate(duplicate,cap),false);cap=null;assert.deepEqual(f.governor.diagnostics().used,before);
  cap=await f.owner.beginRead({workspaceId:'B',isCurrent:()=>true,retainIdenticalCurrent:true});await assert.rejects(api('/workspaces/B',undefined,{workspacePublication:cap}),{name:'UnpreparableInputError'});f.owner.finishRead(cap);cap=null;assert.equal(held.isCurrent(),true);assert.deepEqual(f.governor.diagnostics().used,before);
  raw.state.name='same revision, actually changed metadata';cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true,retainIdenticalCurrent:true});const changed=await api('/workspaces/A',undefined,{workspacePublication:cap});assert.notEqual(changed,first);assert.equal(changed.revision,first.revision);f.accept(changed);f.owner.finishRead(cap);cap=null;assert.equal(held.isCurrent(),false);assert.equal(changed.state.name,raw.state.name);assert.ok(readOwnedWorkspacePublication(changed,f.scope));held.release();held=null;f.owner.forgetCurrent();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{if(cap)f.owner.finishRead(cap);held?.release();f.cleanup();globalThis.fetch=original;}
});

test('native byte comparison stops on source retirement between bounded work slices and refunds all physical pins',async()=>{
 const pause=deferred();let block=false,entered=false;const f=fixture({retainTransportBytes:true,workQuantum:8,schedule:()=>{if(block){entered=true;return pause.promise;}return Promise.resolve();}}),original=globalThis.fetch;let cap,pending,held;
 try{globalThis.fetch=async()=>response(makeWorkspace());cap=await f.begin();const first=await api('/workspaces/A',undefined,{workspacePublication:cap});f.accept(first);f.owner.finishRead(cap);cap=null;held=await readOwnedWorkspacePublication(first,f.scope).acquire();block=true;
  cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true,retainIdenticalCurrent:true});pending=api('/workspaces/A',undefined,{workspacePublication:cap});const rejected=assert.rejects(pending,{name:'AbortError'});await tick();assert.equal(entered,true);f.owner.forgetCurrent();assert.equal(held.isCurrent(),false);assert.ok(f.governor.diagnostics().used.retainedBytes>0);pause.resolve();await rejected;f.owner.finishRead(cap);cap=null;held.release();held=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{pause.resolve();await pending?.catch(()=>{});if(cap)f.owner.finishRead(cap);held?.release();f.cleanup();globalThis.fetch=original;}
});

test('native source reuse is opt-in and requires the complete original serialized representation',async()=>{
 const f=fixture({retainTransportBytes:true}),original=globalThis.fetch,raw=makeWorkspace();let cap;
 try{globalThis.fetch=async()=>response(raw);cap=await f.begin();const first=await api('/workspaces/A',undefined,{workspacePublication:cap});f.accept(first);f.owner.finishRead(cap);cap=null;
  cap=await f.begin();const ordinary=await api('/workspaces/A',undefined,{workspacePublication:cap});assert.notEqual(ordinary,first);f.owner.finishRead(cap);cap=null;
  const pretty=JSON.stringify(raw,null,2);globalThis.fetch=async()=>response(raw,{body:pretty,shape:workspaceJSONShape(pretty)});cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true,retainIdenticalCurrent:true});const encodedDifferently=await api('/workspaces/A',undefined,{workspacePublication:cap});assert.deepEqual(encodedDifferently,first);assert.notEqual(encodedDifferently,first);assert.ok(f.owner.prepareAccept(encodedDifferently));
 }finally{if(cap)f.owner.finishRead(cap);f.cleanup();globalThis.fetch=original;}
});

test('transport-byte caching pays its own full debit and cannot block an otherwise fitting native source',async()=>{
 const raw=makeWorkspace(),shape=workspaceJSONShape(JSON.stringify(raw)),cost=workspaceSourceReservation(shape,{construction:'native-dfs'}),metadata=estimateEvidenceEnvelope({intentUnits:0,aliasCount:4}).retainedCost,original=globalThis.fetch;
 for(const blocked of [false,true]){const f=fixture({retainTransportBytes:true});let cap,blocker,pending,settled=false;
  try{globalThis.fetch=async()=>response(raw);cap=await f.begin();if(blocked){const status=f.scope.ledger.diagnostics(),reserve=evidenceRuntimePolicy('desktop-wire-logical-v2-selected').evidence.structureReserve;blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,retainedBytes:status.capacity.retainedBytes-reserve.retainedBytes-status.used.retainedBytes-cost.retained.retainedBytes}});await blocker.ready;}
   pending=api('/workspaces/A',undefined,{workspacePublication:cap});pending.then(()=>{settled=true;},()=>{settled=true;});await tick();assert.equal(settled,true,'optional caching must not await unrelated capacity');const value=await pending;f.accept(value);f.owner.finishRead(cap);cap=null;
   const actual=f.governor.diagnostics().used.retainedBytes,blockCost=blocker?f.scope.ledger.diagnostics().capacity.retainedBytes-evidenceRuntimePolicy('desktop-wire-logical-v2-selected').evidence.structureReserve.retainedBytes-metadata.retainedBytes-cost.retained.retainedBytes:0;assert.equal(actual-blockCost,cost.retained.retainedBytes+metadata.retainedBytes+(blocked?0:shape.bytes));
   blocker?.release();blocker?.finish();blocker=null;f.owner.forgetCurrent();assert.deepEqual(f.governor.diagnostics().used,zero);
  }finally{blocker?.release();blocker?.finish();if(cap)f.owner.finishRead(cap);await pending?.catch(()=>{});f.cleanup();globalThis.fetch=original;}
 }
});

test('an optional old byte cache cannot obstruct a subsequent original native source grant',async()=>{
 const f=fixture({retainTransportBytes:true}),original=globalThis.fetch,raw=makeWorkspace(),shape=workspaceJSONShape(JSON.stringify(raw)),cost=workspaceSourceReservation(shape,{construction:'native-dfs'});let cap,blocker,pending,settled=false;
 try{globalThis.fetch=async()=>response(raw);cap=await f.begin();const first=await api('/workspaces/A',undefined,{workspacePublication:cap});f.accept(first);f.owner.finishRead(cap);cap=null;
  cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true,retainIdenticalCurrent:true});const status=f.scope.ledger.diagnostics();blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,retainedBytes:status.capacity.retainedBytes-status.used.retainedBytes-cost.reservation.retainedBytes+Math.floor(shape.bytes/2)}});await blocker.ready;
  pending=api('/workspaces/A',undefined,{workspacePublication:cap});pending.then(()=>settled=true,()=>settled=true);await tick();assert.equal(settled,true,'the optional old cache must be evicted rather than blocking a fitting original source');const next=await pending;assert.notEqual(next,first,'eviction removes exact-byte reuse proof, never source ownership checks');assert.ok(f.owner.prepareAccept(next));f.accept(next);f.owner.finishRead(cap);cap=null;blocker.release();blocker.finish();blocker=null;f.owner.forgetCurrent();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{blocker?.release();blocker?.finish();await pending?.catch(()=>{});if(cap)f.owner.finishRead(cap);f.cleanup();globalThis.fetch=original;}
});

test('clones, arbitrary objects, another scope and uncommitted responses cannot mint source support',async()=>{
 const f=fixture(),other=fixture(),original=globalThis.fetch;let cap;
 try{
  cap=await f.begin();globalThis.fetch=async()=>response(makeWorkspace());const value=await api('/workspaces/A',undefined,{workspacePublication:cap});
  assert.equal(f.owner.prepareAccept(structuredClone(value)),null);assert.equal(f.owner.prepareAccept(makeWorkspace()),null);assert.equal(readOwnedWorkspacePublication(value,f.scope),null);
  f.accept(value);assert.equal(readOwnedWorkspacePublication(value,other.scope),null);assert.equal(readOwnedWorkspacePublication(value,{...f.scope,sessionToken:{}}),null);
  f.owner.finishRead(cap);cap=null;f.authRef.current={phase:'verified',userId:'u'};assert.equal(readOwnedWorkspacePublication(value,f.scope),null);
 }finally{if(cap)f.owner.finishRead(cap);f.cleanup();other.cleanup();globalThis.fetch=original;}
});

test('working import construction support keeps exact native track fields and retires without dropping captured source pins',async()=>{
 const f=fixture(),original=globalThis.fetch,raw=makeWorkspace();raw.state.tracks[0].importDataset={id:'original',context:{assembly:'hg38',coordinatePolicy:'0-based-half-open'}};raw.state.tracks[0].overflow={records:[{source:'retained'}]};let cap,lease;
 try{
  cap=await f.begin();globalThis.fetch=async()=>response(raw);const value=await api('/workspaces/A',undefined,{workspacePublication:cap}),track=value.state.tracks[0];assert.equal(readOwnedWorkspaceTrack(track,value,f.scope),null);f.accept(value);
  assert.equal(readOwnedWorkspaceTrack({...track},value,f.scope),null);assert.equal(readOwnedWorkspaceTrack(structuredClone(track),value,f.scope),null);assert.equal(readOwnedWorkspaceTrack(track,{...value},f.scope),null);
  const input=readOwnedWorkspaceTrack(track,value,f.scope);assert.ok(input);lease=await input.acquire();assert.equal(lease.track,track);assert.equal(lease.features,track.features);assert.equal(lease.canonicalState,value.state);assert.equal(lease.ownsConstructionField('importDataset',track.importDataset),true);assert.equal(lease.ownsConstructionField('overflow',track.overflow),true);assert.equal(lease.ownsConstructionField('importDataset',{...track.importDataset}),false);assert.equal(lease.ownsConstructionField('unrelated',track.importDataset),false);assert.equal(lease.ownsConstructionField('vcfDataset',undefined),false);assert.deepEqual(track.importDataset,raw.state.tracks[0].importDataset);
  f.owner.finishRead(cap);cap=null;assert.equal(lease.retirementSignal.aborted,false);f.owner.forgetCurrent();assert.equal(lease.retirementSignal.aborted,true);assert.equal(lease.isCurrent(),false);assert.ok(f.governor.diagnostics().used.retainedBytes>0);lease.release();lease=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{if(cap)f.owner.finishRead(cap);lease?.release();f.cleanup();globalThis.fetch=original;}
});

test('native source and track proof never inherit an omitted workspace ID or feature array',async()=>{
 const original=globalThis.fetch;
 try{
  {
   const f=fixture(),raw=makeWorkspace();delete raw.id;Object.defineProperty(Object.prototype,'id',{value:'A',configurable:true});let cap;
   try{cap=await f.begin();globalThis.fetch=async()=>response(raw);await assert.rejects(api('/workspaces/A',undefined,{workspacePublication:cap}),{name:'UnpreparableInputError'});}
   finally{delete Object.prototype.id;if(cap)f.owner.finishRead(cap);f.cleanup();}
  }
  {
   const f=fixture(),raw=makeWorkspace();delete raw.state.tracks[0].features;Object.defineProperty(Object.prototype,'features',{value:[{id:'outside-native-source'}],configurable:true});let cap;
   try{cap=await f.begin();globalThis.fetch=async()=>response(raw);const value=await api('/workspaces/A',undefined,{workspacePublication:cap});f.accept(value);assert.equal(readOwnedWorkspaceTrack(value.state.tracks[0],value,f.scope),null);}
   finally{delete Object.prototype.features;if(cap)f.owner.finishRead(cap);f.cleanup();}
  }
 }finally{globalThis.fetch=original;}
});

test('a source cap cannot be used for POST, another workspace, a list or a query',async()=>{
 const f=fixture(),original=globalThis.fetch;let cap,fetches=0;
 try{
  cap=await f.begin();globalThis.fetch=async()=>{fetches++;return response(makeWorkspace());};
  for(const [url,body]of [['/workspaces/A',{}],['/workspaces/B',undefined],['/workspaces',undefined],['/workspaces/A?copy=1',undefined]])await assert.rejects(api(url,body,{workspacePublication:cap}),/exact original workspace GET/);
  assert.equal(fetches,0);f.owner.finishRead(cap);cap=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{if(cap)f.owner.finishRead(cap);f.cleanup();globalThis.fetch=original;}
});

test('reader grant is captured before headers and stays debited until aborted native fetch settles',async()=>{
 const f=fixture(),original=globalThis.fetch,gate=deferred();let cap,pending,signal;
 try{
  cap=await f.begin();globalThis.fetch=async(_url,options)=>{signal=options.signal;return gate.promise;};pending=api('/workspaces/A',undefined,{workspacePublication:cap});await tick();
  f.owner.finishRead(cap);cap=null;assert.equal(signal.aborted,true);assert.equal(f.governor.diagnostics().used.readers,1);
  gate.resolve(response(makeWorkspace()));await assert.rejects(pending,{name:'AbortError'});assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{if(cap)f.owner.finishRead(cap);gate.resolve(response(makeWorkspace()));await pending?.catch(()=>{});f.cleanup();globalThis.fetch=original;}
});

test('bad metadata, truncated bodies and wrong identity refuse publication and settle native cleanup',async()=>{
 const f=fixture(),original=globalThis.fetch;
 try{
  for(const result of [new Response('{}'),response(makeWorkspace(),{body:'{}'}),response(makeWorkspace('other')),response({...makeWorkspace(),members:[{id:'another'}]})]){
   const cap=await f.begin();globalThis.fetch=async()=>result;
   try{await assert.rejects(api('/workspaces/A',undefined,{workspacePublication:cap}));}finally{f.owner.finishRead(cap);}
   assert.deepEqual(f.governor.diagnostics().used,zero);assert.equal(f.owner.prepareAccept(makeWorkspace()),null);
  }
 }finally{f.cleanup();globalThis.fetch=original;}
});

test('original HTTP status, server message and retry hint survive funded non-workspace error JSON',async()=>{
 const f=fixture(),original=globalThis.fetch;let cap;
 try{
  cap=await f.begin();const text=JSON.stringify({error:'Saved workspace is not available yet. Retry reading the saved workspace.'});globalThis.fetch=async()=>new Response(text,{status:503,headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text)),'Retry-After':'1'}});
  await assert.rejects(api('/workspaces/A',undefined,{workspacePublication:cap}),error=>error.status===503&&error.message===JSON.parse(text).error&&error.retryAfterMs===1000);f.owner.finishRead(cap);cap=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{if(cap)f.owner.finishRead(cap);f.cleanup();globalThis.fetch=original;}
});

test('source enumeration yields within its original grant and source retirement during a slice publishes nothing',async()=>{
 const gate=deferred();let scheduled=0;const f=fixture({workQuantum:2,schedule:()=>{scheduled++;return gate.promise;}}),original=globalThis.fetch;let cap,pending;
 try{
  cap=await f.begin();globalThis.fetch=async()=>response(makeWorkspace());pending=api('/workspaces/A',undefined,{workspacePublication:cap});await tick();assert.equal(scheduled,1);assert.ok(f.governor.diagnostics().used.transientBytes>0);
  f.authRef.current={phase:'pending',userId:null};gate.resolve();await assert.rejects(pending,{name:'AbortError'});f.owner.finishRead(cap);cap=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{gate.resolve();if(cap)f.owner.finishRead(cap);await pending?.catch(()=>{});f.cleanup();globalThis.fetch=original;}
});

test('ordinary workspace metadata preserves depth beyond evidence wire64 and prices all keys',async()=>{
 const f=fixture(),original=globalThis.fetch,value=makeWorkspace();let nested={tail:'original'};for(let n=0;n<100;n++)nested={next:nested};value.state.tracks[0].features[0].metadata.deep=nested;let cap;
 try{cap=await f.begin();globalThis.fetch=async()=>response(value);const actual=await api('/workspaces/A',undefined,{workspacePublication:cap});assert.deepEqual(actual,value);f.accept(actual);const info=readOwnedWorkspacePublication(actual,f.scope);assert.ok(info.counts.maxDepth>64);const cost=workspaceSourceReservation(info.counts);assert.ok(cost.reservation.keySlots>=info.counts.totalOwnKeys);assert.ok(info.counts.totalOwnKeyUnits>info.counts.maxOwnKeyUnits);}
 finally{if(cap)f.owner.finishRead(cap);f.cleanup();globalThis.fetch=original;}
});

test('actual saved-reader optional producer accepts native response and retires obsolete original requests',async()=>{
 const f=fixture(),original=globalThis.fetch,statuses=[],owner={current:{alive:true}},readAccept=()=>f.accept;let responses=0;
 try{
  globalThis.fetch=async()=>{responses++;return response(makeWorkspace('B'));};
  const reader=createSavedWorkspaceReader({owner,workRef:f.workRef,statusIdentity:f.statusRef,authIdentity:f.authRef,loadGeneration:f.loadRef,readAccept,setStatus:value=>statuses.push(value),publicationOwner:f.owner});
  const result=await reader.readSavedWorkspace({workspaceId:'B',ownerWorkspaceId:'A',userId:'u',generation:1,reason:'workspace-choice',apply:f.accept});
  assert.equal(result.status,'available');assert.equal(responses,1);assert.equal(f.workRef.current.id,'B');assert.equal(f.loadRef.current,2);assert.ok(readOwnedWorkspacePublication(result.workspace,f.scope));assert.equal(f.governor.diagnostics().used.readers,0);assert.equal(statuses.at(-1),null);
 }finally{f.cleanup();globalThis.fetch=original;}
});

test('actual saved socket read retires quietly when a newer native head wins during identical-byte comparison',async()=>{
 const pause=deferred();let block=false,entered=false;
 const f=fixture({retainTransportBytes:true,workQuantum:8,schedule:()=>{if(block){entered=true;return pause.promise;}return Promise.resolve();}}),original=globalThis.fetch,statuses=[],accepted=[];
 const owner={current:{alive:true}},reader=createSavedWorkspaceReader({owner,workRef:f.workRef,statusIdentity:f.statusRef,authIdentity:f.authRef,loadGeneration:f.loadRef,readAccept:()=>value=>{accepted.push(value);f.accept(value);},setStatus:value=>statuses.push(value),publicationOwner:f.owner});
 let cap,pending;
 try{
  const raw=makeWorkspace();globalThis.fetch=async()=>response(raw);cap=await f.begin();const first=await api('/workspaces/A',undefined,{workspacePublication:cap});f.accept(first);f.owner.finishRead(cap);cap=null;
  block=true;pending=reader.readSavedWorkspace({workspaceId:'A',userId:'u',generation:1,reason:'socket-sync'});for(let n=0;n<200&&!entered;n++)await tick();assert.equal(entered,true,'actual original transport comparison yielded');
  block=false;const newer={...raw,revision:3,state:{...raw.state,name:'new native head'}};globalThis.fetch=async()=>response(newer);cap=await f.begin();const latest=await api('/workspaces/A',undefined,{workspacePublication:cap});f.accept(latest);f.owner.finishRead(cap);cap=null;
  assert.equal(f.loadRef.current,1,'same workspace and navigation owner remain current');pause.resolve();const outcome=await pending;pending=null;
  assert.equal(outcome.status,'obsolete');assert.equal(f.workRef.current,latest);assert.deepEqual(accepted,[]);assert.equal(owner.current.issue,null);assert.equal(owner.current.request,null);assert.equal(statuses.at(-1),null);assert.equal(statuses.some(status=>status?.status==='unavailable'),false);
  assert.equal((await reader.retrySavedWorkspace()).status,'obsolete');assert.equal(f.governor.diagnostics().used.readers,0);
 }finally{block=false;pause.resolve();await pending?.catch(()=>{});if(cap)f.owner.finishRead(cap);globalThis.fetch=original;f.cleanup();assert.deepEqual(f.governor.diagnostics().used,zero);}
});

test('actual publication retirement without head or session supersession remains a retryable saved-read failure',async()=>{
 const pause=deferred();let block=false,entered=false;
 const f=fixture({retainTransportBytes:true,workQuantum:8,schedule:()=>{if(block){entered=true;return pause.promise;}return Promise.resolve();}}),original=globalThis.fetch,statuses=[];
 const owner={current:{alive:true}},reader=createSavedWorkspaceReader({owner,workRef:f.workRef,statusIdentity:f.statusRef,authIdentity:f.authRef,loadGeneration:f.loadRef,readAccept:()=>f.accept,setStatus:value=>statuses.push(value),publicationOwner:f.owner});let cap,pending;
 try{
  const raw=makeWorkspace();globalThis.fetch=async()=>response(raw);cap=await f.begin();const first=await api('/workspaces/A',undefined,{workspacePublication:cap});f.accept(first);f.owner.finishRead(cap);cap=null;
  block=true;pending=reader.readSavedWorkspace({workspaceId:'A',userId:'u',generation:1,reason:'socket-sync'});for(let n=0;n<200&&!entered;n++)await tick();assert.equal(entered,true);
  f.owner.forgetCurrent();block=false;pause.resolve();const outcome=await pending;pending=null;assert.equal(outcome.status,'unavailable');assert.equal(outcome.error.name,'AbortError');assert.equal(f.workRef.current,first);assert.equal(statuses.at(-1).status,'unavailable');assert.ok(owner.current.issue);
  assert.equal((await reader.retrySavedWorkspace()).status,'available');assert.equal(statuses.at(-1),null);
 }finally{block=false;pause.resolve();await pending?.catch(()=>{});if(cap)f.owner.finishRead(cap);globalThis.fetch=original;f.cleanup();assert.deepEqual(f.governor.diagnostics().used,zero);}
});

test('a genuine B-read retirement after newer A head preserves explicit B destination and its exact retry',async()=>{
 const pause=deferred();let block=false,entered=false,activeOwner,replacement;
 const f=fixture({retainTransportBytes:true,workQuantum:8,schedule:()=>{if(block){entered=true;return pause.promise;}return Promise.resolve();}}),original=globalThis.fetch,statuses=[],reads=[];activeOwner=f.owner;
 const publicationOwner={beginRead:options=>activeOwner.beginRead(options),finishRead:cap=>activeOwner.finishRead(cap)},owner={current:{alive:true}};
 const adopt=value=>{const token=activeOwner.prepareAccept(value);assert.ok(token);if(f.workRef.current?.id!==value.id)f.loadRef.current++;f.workRef.current=value;assert.equal(token.commit(),true);};
 const reader=createSavedWorkspaceReader({owner,workRef:f.workRef,statusIdentity:f.statusRef,authIdentity:f.authRef,loadGeneration:f.loadRef,readAccept:()=>adopt,setStatus:value=>statuses.push(value),publicationOwner});let cap,pending;
 try{
  const raw=makeWorkspace();globalThis.fetch=async url=>{reads.push(String(url));return response(raw);};cap=await f.begin();const first=await api('/workspaces/A',undefined,{workspacePublication:cap});f.accept(first);f.owner.finishRead(cap);cap=null;
  block=true;globalThis.fetch=async url=>{reads.push(String(url));return response(makeWorkspace('B'));};pending=reader.readSavedWorkspace({workspaceId:'B',ownerWorkspaceId:'A',userId:'u',generation:1,reason:'workspace-choice',apply:adopt});for(let n=0;n<200&&!entered;n++)await tick();assert.equal(entered,true,'actual B native enumeration yielded');
  block=false;const newer=makeWorkspace('A',3);globalThis.fetch=async url=>{reads.push(String(url));return response(newer);};cap=await f.begin();const latest=await api('/workspaces/A',undefined,{workspacePublication:cap});f.accept(latest);f.owner.finishRead(cap);cap=null;f.owner.retire();pause.resolve();
  const outcome=await pending;pending=null;assert.equal(outcome.status,'unavailable');assert.equal(outcome.error?.name,'AbortError');assert.equal(f.workRef.current,latest);assert.equal(owner.current.issue.workspaceId,'B');assert.equal(statuses.at(-1).status,'unavailable');assert.equal(reads.filter(url=>url.endsWith('/B')).length,1,'no automatic retry');
  const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected');replacement=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef:f.authRef,statusRef:f.statusRef,workRef:f.workRef,loadRef:f.loadRef,governor:f.governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()});activeOwner=replacement;
  globalThis.fetch=async url=>{reads.push(String(url));return response(makeWorkspace('B',4));};assert.equal((await reader.retrySavedWorkspace()).status,'available');assert.equal(f.workRef.current.id,'B');assert.equal(reads.filter(url=>url.endsWith('/B')).length,2);assert.equal(statuses.at(-1),null);
 }finally{block=false;pause.resolve();await pending?.catch(()=>{});if(cap)f.owner.finishRead(cap);replacement?.retire();globalThis.fetch=original;f.cleanup();assert.deepEqual(f.governor.diagnostics().used,zero);}
});

test('a reviewed acceptance token cannot resurrect an unaccepted closed native response',async()=>{
 const f=fixture(),original=globalThis.fetch;let cap;
 try{
  cap=await f.begin();globalThis.fetch=async()=>response(makeWorkspace());const value=await api('/workspaces/A',undefined,{workspacePublication:cap}),token=f.owner.prepareAccept(value);assert.ok(token);
  f.owner.finishRead(cap);cap=null;f.workRef.current=value;assert.equal(token.commit(),false);assert.equal(token.commit(),false);assert.equal(readOwnedWorkspacePublication(value,f.scope),null);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{if(cap)f.owner.finishRead(cap);f.cleanup();globalThis.fetch=original;}
});

test('canceled body read retains native and source debits until captured stream cancellation confirms',async()=>{
 const gate=deferred(),f=fixture(),original=globalThis.fetch,raw=makeWorkspace(),shape=workspaceJSONShape(JSON.stringify(raw));let cap,pending,canceled=0;
 try{
  cap=await f.begin();const stream=new ReadableStream({cancel(){canceled++;return gate.promise;}});globalThis.fetch=async()=>new Response(stream,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(shape)}});
  pending=api('/workspaces/A',undefined,{workspacePublication:cap});const rejected=assert.rejects(pending,{name:'AbortError'});await tick();assert.equal(f.governor.diagnostics().used.readers,1);
  f.owner.finishRead(cap);cap=null;await tick();assert.equal(canceled,1);assert.equal(f.governor.diagnostics().used.readers,1);assert.ok(f.governor.diagnostics().used.transientBytes>0);
  gate.resolve();await rejected;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{gate.resolve();if(cap)f.owner.finishRead(cap);await pending?.catch(()=>{});f.cleanup();globalThis.fetch=original;}
});
