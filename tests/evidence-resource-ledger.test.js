import test from 'node:test';
import assert from 'node:assert/strict';
import {EVIDENCE_PROGRESS_LIMITS} from '../shared/evidence-progress-wire.js';
// New helper contract baseline, not an old-product correctness counterexample.
let api={};try{api=await import('../shared/evidence-resource-ledger.js');}catch(error){if(error.code!=='ERR_MODULE_NOT_FOUND'||!error.message.includes('evidence-resource-ledger.js'))throw error;}
const vector=(readers=0,transientBytes=0,retainedBytes=0,rowSlots=0,keySlots=0)=>({readers,transientBytes,retainedBytes,rowSlots,keySlots});
const setup=(options={})=>{assert.equal(typeof api.createEvidenceResourceLedger,'function');return api.createEvidenceResourceLedger({actorId:'verified-actor',sessionToken:{},isCurrent:()=>true,capacity:vector(3,30,30,30,30),foregroundReserve:vector(1,10,10,10,10),...options});};
const claim=(ledger,key,options={})=>ledger.request({key,subscriber:{},priority:'evidence',reservation:vector(1,10,10,10,10),...options});
const observe=promise=>promise.then(value=>({value}),error=>({error}));
test('explicit physical payload handle survives local disposal until exact consumer cleanup; logical default is unchanged',async()=>{
 const ledger=setup();let ticket,pin,logical;
 try{ticket=claim(ledger,'physical-payload');await ticket.ready;pin=ticket.retainPhysical({token:{},cost:vector(0,0,4,1,0)});logical=ticket.retain({token:{},cost:vector(0,0,3,1,0)});ticket.finish();assert.deepEqual(ledger.diagnostics().used,vector(0,0,7,2,0));ledger.dispose();assert.deepEqual(ledger.diagnostics().used,vector(0,0,4,1,0));logical.release();ticket.finish();assert.deepEqual(ledger.diagnostics().used,vector(0,0,4,1,0));pin.release();pin.release();pin=null;assert.deepEqual(ledger.diagnostics().used,vector());}
 finally{logical?.release();pin?.release();ticket?.release();ticket?.finish();ledger.dispose();}
});

test('reservation formula includes actual native frame/chunk, canonical fingerprint scratch and separate row/key slots without raising wire limits',()=>{
 assert.equal(typeof api.evidenceReservationFromLimits,'function');const limits=EVIDENCE_PROGRESS_LIMITS,original={...limits},actual=api.evidenceReservationFromLimits(limits);
 assert.deepEqual(actual,vector(1,limits.maxTotalBytes+51*limits.maxFrameBytes,2*limits.maxTotalBytes+2*limits.maxFrameBytes,4*limits.maxObservedRows+2*limits.maxFinalRows,8*limits.maxTotalBytes+8*limits.maxFrameBytes));assert.deepEqual(limits,original);
 assert.throws(()=>api.evidenceReservationFromLimits({...limits,maxTotalBytes:Number.MAX_SAFE_INTEGER}),/safe|overflow/i);
});
test('many canonical sources remain waiting explicitly, aliases share one reservation and one release cannot abort another',async()=>{
 const ledger=setup(),aborted=[],first=claim(ledger,'canonical-A',{onLastRelease:()=>aborted.push('A')}),alias=claim(ledger,'canonical-A'),second=claim(ledger,'canonical-B'),waiting=claim(ledger,'canonical-C');
 try{await first.ready;await alias.ready;await second.ready;assert.equal(waiting.snapshot().status,'waiting');assert.equal(ledger.diagnostics().resources,3);assert.equal(ledger.diagnostics().subscribers,4);assert.deepEqual(ledger.diagnostics().used,vector(2,20,20,20,20));
  first.release();assert.deepEqual(aborted,[]);assert.equal(waiting.snapshot().status,'waiting');alias.release();assert.deepEqual(aborted,['A']);assert.equal(waiting.snapshot().status,'waiting','abort intent is not reader cleanup acknowledgement');first.finish();await waiting.ready;assert.equal(waiting.snapshot().status,'admitted');
 }finally{first.release();alias.release();second.release();waiting.release();ledger.dispose();first.finish();second.finish();waiting.finish();}assert.deepEqual(ledger.diagnostics().used,vector());
});
test('whole-vector admission preserves foreground reserve and waiting last release never starts a transport',async()=>{
 const ledger=setup(),a=claim(ledger,'A'),b=claim(ledger,'B');await a.ready;await b.ready;
 let aborted=0;const blocked=claim(ledger,'C',{onLastRelease:()=>aborted++}),observed=observe(blocked.ready),foreground=claim(ledger,'visible',{priority:'foreground'});
 try{await foreground.ready;assert.deepEqual(ledger.diagnostics().used,vector(3,30,30,30,30));assert.equal(blocked.snapshot().status,'waiting');blocked.release();assert.equal((await observed).error.name,'AbortError');assert.equal(aborted,0);assert.equal(ledger.diagnostics().waiting,0);
 }finally{a.release();b.release();foreground.release();ledger.dispose();}
});
test('retained immutable payload transfers quota once across alias/cache references and survives reader finish until last retained release',async()=>{
 const ledger=setup(),ticket=claim(ledger,'A');await ticket.ready;const token={},cost=vector(0,0,7,4,0),active=ticket.retain({token,cost}),cache=ticket.retain({token,cost});
 try{assert.deepEqual(ledger.diagnostics().used,vector(1,10,10,10,10));ticket.finish();assert.deepEqual(ledger.diagnostics().used,cost);ticket.release();assert.deepEqual(ledger.diagnostics().used,cost);active.release();assert.deepEqual(ledger.diagnostics().used,cost);cache.release();assert.deepEqual(ledger.diagnostics().used,vector());
 }finally{active.release();cache.release();ticket.release();ledger.dispose();}
});
test('live foreground alias promotes one waiting canonical resource and demotion never aborts a remaining evidence consumer or fabricates reserve refund',async()=>{
 const ledger=setup(),aborts=[],a=claim(ledger,'A'),b=claim(ledger,'B'),evidence=claim(ledger,'C',{onLastRelease:()=>aborts.push('C')});await a.ready;await b.ready;assert.equal(evidence.snapshot().status,'waiting');
 const foreground=claim(ledger,'C',{priority:'foreground'});await foreground.ready;await evidence.ready;const next=claim(ledger,'D');
 try{assert.equal(evidence.snapshot().priority,'foreground');assert.deepEqual(ledger.diagnostics().used,vector(3,30,30,30,30));foreground.release();assert.equal(evidence.snapshot().priority,'evidence');assert.deepEqual(aborts,[]);assert.equal(next.snapshot().status,'waiting');assert.deepEqual(ledger.diagnostics().used,vector(3,30,30,30,30));a.release();a.finish();assert.equal(next.snapshot().status,'waiting');b.release();b.finish();await next.ready;assert.deepEqual(ledger.diagnostics().used,vector(2,20,20,20,20));
 }finally{a.release();b.release();foreground.release();evidence.release();next.release();ledger.dispose();}
});
test('retention overdraw/mismatched aliases or payload costs refuse without debit, partial reserve or lost original intent',async()=>{
 const ledger=setup(),ticket=claim(ledger,'A');await ticket.ready;const prior=ledger.diagnostics().used,token={};
 try{assert.throws(()=>claim(ledger,'A',{reservation:vector(1,1,1,1,1)}),/reservation|conflict/i);assert.throws(()=>ticket.retain({token,cost:vector(0,0,11,1,0)}),/reserve|quota/i);assert.deepEqual(ledger.diagnostics().used,prior);
  const held=ticket.retain({token,cost:vector(0,0,2,2,0)});assert.throws(()=>ticket.retain({token,cost:vector(0,0,3,2,0)}),/conflict|cost/i);held.release();
 }finally{ticket.release();ledger.dispose();}
});
test('finish permits compatible new retry without stale prior-key release cancelling or debiting its replacement',async()=>{
 const ledger=setup(),aborts=[],old=claim(ledger,'same',{onLastRelease:()=>aborts.push('old')});await old.ready;old.finish();const replacement=claim(ledger,'same',{onLastRelease:()=>aborts.push('new')}),alias=claim(ledger,'same');
 try{await replacement.ready;await alias.ready;old.release();assert.deepEqual(aborts,[]);assert.deepEqual(ledger.diagnostics().used,vector(1,10,10,10,10));replacement.release();assert.deepEqual(aborts,[]);alias.release();assert.deepEqual(aborts,['new']);
 }finally{old.release();replacement.release();alias.release();ledger.dispose();}
});
test('invalid actor/session/vector and unadmittable resource are explicit refusal, no underflow or hidden fewer-source success',async()=>{
 assert.equal(typeof api.createEvidenceResourceLedger,'function');for(const patch of [{actorId:''},{sessionToken:null},{capacity:vector(-1)},{foregroundReserve:vector(4)}])assert.throws(()=>setup(patch));
 const ledger=setup(),ticket=claim(ledger,'too-large',{reservation:vector(4,1,1,1,1)}),result=await observe(ticket.ready);
 try{assert.equal(result.error.name,'ResourceLimitError');assert.equal(ticket.snapshot().status,'refused');assert.deepEqual(ledger.diagnostics().used,vector());ticket.release();ticket.release();assert.deepEqual(ledger.diagnostics().used,vector());}finally{ledger.dispose();}
});
test('actor/session retirement rejects held waiting work, aborts exact admitted resource once and cannot cross ledger ABA',async()=>{
 let live=true;const ledger=setup({isCurrent:()=>live}),aborts=[],a=claim(ledger,'A',{onLastRelease:()=>aborts.push('A')}),b=claim(ledger,'B'),waiting=claim(ledger,'C'),result=observe(waiting.ready);await a.ready;await b.ready;
 live=false;ledger.dispose();assert.equal((await result).error.name,'AbortError');assert.deepEqual(aborts,['A']);assert.deepEqual(ledger.diagnostics().used,vector(2,20,20,20,20),'retiring readers retain debit after authority retirement until actual cleanup');a.finish();b.finish();assert.deepEqual(ledger.diagnostics().used,vector());assert.throws(()=>claim(ledger,'D'),/retired|disposed/i);
 const replacement=setup(),current=claim(replacement,'A');try{await current.ready;a.release();waiting.release();assert.deepEqual(replacement.diagnostics().used,vector(1,10,10,10,10));}finally{current.release();replacement.dispose();}
});
test('external payload release cannot refund data still held by the admitted reader, and finish releases the exact internal payload hold',async()=>{
 const ledger=setup(),reader=claim(ledger,'A');await reader.ready;const payload=reader.retain({token:{},cost:vector(0,0,7,4,0)});
 try{payload.release();assert.deepEqual(ledger.diagnostics().used,vector(1,10,10,10,10));reader.finish();assert.deepEqual(ledger.diagnostics().used,vector());}
 finally{payload.release();reader.release();ledger.dispose();reader.finish();}
});
test('last subscriber cancellation retains transient quota until captured cleanup, and old finish cannot debit a replacement resource',async()=>{
 const ledger=setup({capacity:vector(1,10,10,10,10),foregroundReserve:vector()}),aborts=[],old=claim(ledger,'same',{onLastRelease:()=>aborts.push('old')});await old.ready;old.release();const current=claim(ledger,'same');
 try{assert.deepEqual(aborts,['old']);assert.equal(current.snapshot().status,'waiting');assert.deepEqual(ledger.diagnostics().used,vector(1,10,10,10,10));old.finish();await current.ready;old.finish();old.release();assert.deepEqual(ledger.diagnostics().used,vector(1,10,10,10,10));}
 finally{current.release();ledger.dispose();old.finish();current.finish();}
});
test('FIFO whole-vector admission never partly debits a blocked resource or skips its intent for a smaller follower',async()=>{
 const ledger=setup(),a=claim(ledger,'A',{reservation:vector(1,20,1,1,1)}),b=claim(ledger,'B',{reservation:vector(1,1,20,1,1)}),c=claim(ledger,'C',{reservation:vector(1,0,1,1,1)});await a.ready;
 try{assert.deepEqual(ledger.diagnostics().used,vector(1,20,1,1,1));assert.equal(b.snapshot().status,'waiting');assert.equal(c.snapshot().status,'waiting');a.release();assert.equal(b.snapshot().status,'waiting');a.finish();await b.ready;assert.equal(c.snapshot().status,'waiting');b.finish();await c.ready;assert.equal(c.snapshot().status,'admitted');}
 finally{a.release();b.release();c.release();ledger.dispose();a.finish();b.finish();c.finish();assert.deepEqual(ledger.diagnostics().used,vector());}
});
test('capacity/reservation snapshots are immutable values, unsafe/getter/symbol vectors never enter accounting',async()=>{
 const capacity=vector(3,30,30,30,30),ledger=setup({capacity}),cost=vector(1,10,10,10,10),a=claim(ledger,'A',{reservation:cost});await a.ready;capacity.readers=99;cost.transientBytes=99;const snapshot=ledger.diagnostics();snapshot.used.readers=0;
 try{assert.deepEqual(ledger.diagnostics().used,vector(1,10,10,10,10));assert.equal(ledger.diagnostics().capacity.readers,3);let reads=0;const accessor={...vector()};Object.defineProperty(accessor,'readers',{enumerable:true,get(){reads++;return 1;}});assert.throws(()=>claim(ledger,'getter',{reservation:accessor}),/vector/i);assert.equal(reads,0);assert.throws(()=>claim(ledger,'symbol',{reservation:{...vector(),[Symbol('hidden')]:1}}),/vector/i);assert.deepEqual(ledger.diagnostics().used,vector(1,10,10,10,10));}
 finally{a.release();ledger.dispose();a.finish();}
});
test('throwing abort owner cannot refund retiring allocations, strand other waiting tickets or prevent remaining cleanup',async()=>{
 const ledger=setup(),aborts=[],a=claim(ledger,'A',{onLastRelease(){aborts.push('A');throw Error('owned abort failure');}}),b=claim(ledger,'B',{onLastRelease:()=>aborts.push('B')}),waiting=claim(ledger,'C'),result=observe(waiting.ready);await a.ready;await b.ready;
 assert.throws(()=>ledger.dispose(),/owned abort failure/);assert.equal((await result).error.name,'AbortError');assert.deepEqual(aborts,['A','B']);assert.deepEqual(ledger.diagnostics().used,vector(2,20,20,20,20));a.finish();b.finish();assert.deepEqual(ledger.diagnostics().used,vector());ledger.dispose();a.release();b.release();waiting.release();
});
