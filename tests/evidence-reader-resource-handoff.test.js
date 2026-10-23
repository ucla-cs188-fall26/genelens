import test from 'node:test';
import assert from 'node:assert/strict';
import {readEvidenceProgress} from '../shared/evidence-progress-wire.js';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
const vector=(readers=0,transientBytes=0,retainedBytes=0,rowSlots=0,keySlots=0)=>({readers,transientBytes,retainedBytes,rowSlots,keySlots});
const source={assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'catalog',sourceTrack:'provider',sample:null,snapshotId:null};
const expected={source,chrom:'chr1',start:0,end:16,requestedSourceVersion:null};
const common={schema:'biolens-evidence-progress/1',streamId:'handoff',...expected};
const page={...common,seq:0,type:'page',page:{start:0,end:16,depth:0,features:[],returnedRows:0,truncated:false,sourceVersion:'v1',fetchedAt:'observed',rowProvenance:[]}};
const terminal={...common,seq:1,type:'complete',snapshot:{id:'catalog',features:[],status:'empty',truncated:false,sourceVersion:'v1',sourceVersions:['v1'],versionStatus:'consistent',retrievals:[{start:0,end:16,sourceVersion:'v1',fetchedAt:'observed'}],completeness:{complete:true,returned:0}}};
const bytes=value=>new TextEncoder().encode(JSON.stringify(value)+'\n');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
function fixture({held=false,cancel=()=>Promise.resolve(),releaseError=false}={}){
 const pending=deferred(),observed={cancels:0,locks:0,reads:0},chunks=held?[]:[bytes(page),bytes(terminal)];
 const reader={read(){observed.reads++;return held?pending.promise:Promise.resolve(chunks.length?{done:false,value:chunks.shift()}:{done:true});},cancel(){observed.cancels++;return cancel();},releaseLock(){observed.locks++;if(releaseError)throw Error('controlled lock refusal');}};
 return {response:{ok:true,headers:new Headers({'content-type':'application/x-ndjson','x-biolens-evidence-stream':'handoff'}),body:{getReader:()=>reader}},observed,pending};
}
async function ownership(){
 const capacity=vector(1,8192,16384,64,128),ledger=createEvidenceResourceLedger({actorId:'actor',sessionToken:{},isCurrent:()=>true,capacity,foregroundReserve:vector()}),ticket=ledger.request({key:'canonical-source',subscriber:{},priority:'evidence',reservation:capacity});await ticket.ready;
 return {ledger,ticket,capacity};
}

test('actual strict reader confirms clean EOF plus released lock before captured ledger finish refunds decoder',async()=>{
 const f=fixture(),o=await ownership(),events=[];
 try{const result=await readEvidenceProgress(f.response,{expected,onReaderCleanup:event=>{events.push(event);if(event.status==='confirmed')o.ticket.finish();}});assert.equal(result.status,'complete');assert.deepEqual(result.snapshot,terminal.snapshot);assert.equal(f.observed.cancels,0);assert.equal(f.observed.locks,1);assert.deepEqual(events,[{status:'confirmed',reason:'clean-eof'}]);assert.deepEqual(o.ledger.diagnostics().used,vector());}
 finally{o.ticket.release();o.ledger.dispose();o.ticket.finish();}
});
test('actual abort returns promptly but pending native cancel keeps retiring quota until cancellation resolves AND lock released',async()=>{
 const cancelled=deferred(),f=fixture({held:true,cancel:()=>cancelled.promise}),o=await ownership(),controller=new AbortController(),events=[];
 const run=readEvidenceProgress(f.response,{expected,signal:controller.signal,onReaderCleanup:event=>{events.push(event);if(event.status==='confirmed')o.ticket.finish();}});const rejection=assert.rejects(run,{name:'AbortError'});
 try{controller.abort();o.ticket.release();await rejection;assert.equal(f.observed.cancels,1);assert.equal(f.observed.locks,1);assert.deepEqual(events,[]);assert.deepEqual(o.ledger.diagnostics().used,o.capacity);cancelled.resolve();await flush();assert.deepEqual(events,[{status:'confirmed',reason:'cancelled'}]);assert.deepEqual(o.ledger.diagnostics().used,vector());}
 finally{cancelled.resolve();f.pending.resolve({done:true});await flush();o.ledger.dispose();o.ticket.finish();}
});
test('rejected cancellation never becomes cleanup ACK or retries science; explicit unconfirmed receipt keeps debit',async()=>{
 const cancelled=deferred(),f=fixture({held:true,cancel:()=>cancelled.promise}),o=await ownership(),controller=new AbortController(),events=[];
 const run=readEvidenceProgress(f.response,{expected,signal:controller.signal,onReaderCleanup:event=>{events.push(event);if(event.status==='confirmed')o.ticket.finish();}});const rejection=assert.rejects(run,{name:'AbortError'});
 try{controller.abort();o.ticket.release();await rejection;cancelled.reject(Error('private transport diagnostic must not escape into metadata'));await flush();assert.deepEqual(events,[{status:'unconfirmed',reason:'cancel-rejected'}]);assert.deepEqual(o.ledger.diagnostics().used,o.capacity);assert.equal(f.observed.reads,1);}
 finally{f.pending.resolve({done:true});await flush();o.ledger.dispose();o.ticket.finish();/* controlled transport teardown, not a production ACK */}
});
test('failed releaseLock preserves ordinary rejection and cannot produce confirmed cleanup credit',async()=>{
 const f=fixture({releaseError:true}),o=await ownership(),events=[];
 try{await assert.rejects(readEvidenceProgress(f.response,{expected,onReaderCleanup:event=>{events.push(event);if(event.status==='confirmed')o.ticket.finish();}}),/controlled lock refusal/);assert.deepEqual(events,[{status:'unconfirmed',reason:'release-lock-failed'}]);assert.deepEqual(o.ledger.diagnostics().used,o.capacity);}
 finally{o.ticket.release();o.ledger.dispose();o.ticket.finish();/* fixture-owned forced teardown */}
});
test('actual page/validated-terminal payload transfers precede publication and clean EOF handoff, retained data survives decoder finish without reserving a second whole reader',async()=>{
 const f=fixture(),o=await ownership(),order=[],holds=[];let root,latest;
 try{
  const result=await readEvidenceProgress(f.response,{expected,onPage:(value,allocation)=>{
   assert.equal(Object.isFrozen(value),true);assert.deepEqual(allocation,{frameBytes:bytes(page).byteLength,rows:0});root=value;holds.push(o.ticket.retain({token:value,cost:vector(0,0,2*allocation.frameBytes,allocation.rows,0)}));order.push('root-retained-before-publication');
  },onValidatedTerminal:(value,allocation)=>{
   assert.equal(Object.isFrozen(value),true);assert.deepEqual(allocation,{frameBytes:bytes(terminal).byteLength,rows:0});latest=value;holds.push(o.ticket.retain({token:value,cost:vector(0,0,2*allocation.frameBytes,allocation.rows,0)}));order.push('terminal-retained-not-published');
  },onReaderCleanup:event=>{assert.equal(event.status,'confirmed');o.ticket.finish();order.push('decoder-finished');}});
  assert.equal(result.status,'complete');assert.equal(result.snapshot,latest);assert.deepEqual(root,page.page);assert.deepEqual(order,['root-retained-before-publication','terminal-retained-not-published','decoder-finished']);const retained=2*(bytes(page).byteLength+bytes(terminal).byteLength);assert.deepEqual(o.ledger.diagnostics().used,vector(0,0,retained,0,0));
  const next=o.ledger.request({key:'next-source',subscriber:{},priority:'evidence',reservation:vector(1,8192,16384-retained,64,128)});await next.ready;assert.equal(next.snapshot().status,'admitted','finished reader scratch cannot block compatible replacement while exact published payload remains accounted');next.finish();next.release();
 }finally{for(const hold of holds)hold.release();o.ticket.release();o.ledger.dispose();o.ticket.finish();assert.deepEqual(o.ledger.diagnostics().used,vector());}
});
test('cleanup observer synchronous throws and late rejections cannot prevent native cleanup, replace science or leak private diagnostics',async()=>{
 for(const mode of ['throw','late-reject']){
  const f=fixture(),diagnostics=[],late=deferred();let callbacks=0;
  const result=await readEvidenceProgress(f.response,{expected,onReaderCleanup(){callbacks++;if(mode==='throw')throw Error('private-key-and-DNA-must-not-be-reported');return late.promise;},onCleanupObserverFailure:event=>diagnostics.push(event)});
  assert.equal(result.status,'complete');assert.deepEqual(result.snapshot,terminal.snapshot);assert.equal(f.observed.locks,1);assert.equal(f.observed.cancels,0);assert.equal(callbacks,1);
  if(mode==='late-reject')late.reject(Error('private-key-and-DNA-must-not-be-reported'));await flush();assert.deepEqual(diagnostics,[{code:'CLEANUP_OBSERVER_FAILED'}]);
 }
 const f=fixture();const result=await readEvidenceProgress(f.response,{expected,onReaderCleanup(){throw Error('first observer');},onCleanupObserverFailure(){return Promise.reject(Error('diagnostic observer'));}});await flush();assert.equal(result.status,'complete');assert.equal(f.observed.locks,1);
});
test('synchronous native cancellation throw still attempts releaseLock and reports finite unconfirmed outcome without delaying abort',async()=>{
 const f=fixture({held:true,cancel(){throw Error('private transport error');}}),controller=new AbortController(),events=[];
 const run=readEvidenceProgress(f.response,{expected,signal:controller.signal,onReaderCleanup:event=>events.push(event)});const rejection=assert.rejects(run,{name:'AbortError'});
 controller.abort();try{await rejection;assert.equal(f.observed.cancels,1);assert.equal(f.observed.locks,1);assert.deepEqual(events,[{status:'unconfirmed',reason:'cancel-threw'}]);}finally{f.pending.resolve({done:true});}
});
test('validated terminal retention is not ready publication: extra frame or rejecting retention still yields only qualified original partial',async()=>{
 for(const rejectRetention of [false,true]){
  const events=[],chunks=[bytes(page),bytes(terminal),bytes(terminal)],reader={read:async()=>chunks.length?{done:false,value:chunks.shift()}:{done:true},cancel:async()=>{},releaseLock(){events.push('lock');}},response={ok:true,headers:new Headers({'content-type':'application/x-ndjson','x-biolens-evidence-stream':'handoff'}),body:{getReader:()=>reader}};
  let retained=0;const result=await readEvidenceProgress(response,{expected,onValidatedTerminal(value,allocation){retained++;assert.equal(value.completeness.complete,true);assert.equal(allocation.rows,0);if(rejectRetention)throw Error('bounded handoff refused');},onReaderCleanup:event=>events.push(event)});await flush();
  assert.equal(retained,1);assert.equal(result.status,'incomplete');assert.equal(result.snapshot.completeness.complete,false);assert.deepEqual(result.snapshot.features,page.page.features);assert.deepEqual(events,['lock',{status:'confirmed',reason:'cancelled'}]);
 }
});
