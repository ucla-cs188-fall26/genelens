import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const vector=(readers=1,retainedBytes=4)=>({readers,transientBytes:4,retainedBytes,rowSlots:4,keySlots:4});
const capacity={readers:2,transientBytes:16,retainedBytes:16,rowSlots:16,keySlots:16};
const tick=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
function fixture(options={}){
 const governor=createEvidenceResourceGovernor({capacity:options.capacity??capacity,foregroundReserve:options.foregroundReserve??zero}),children=[];
 const child=()=>{const ledger=createGovernedEvidenceResourceLedger({governor,actorId:'private-actor',sessionToken:{},isCurrent:()=>true,capacity,foregroundReserve:zero});children.push(ledger);return ledger;};
 const request=(ledger,key,priority='evidence',reservation=vector())=>ledger.request({key,subscriber:{},priority,reservation});
 const cleanup=()=>{for(const ledger of children)ledger.dispose();governor.dispose();};
 return {governor,child,request,cleanup};
}

test('new session cannot reset parent debit while retired native cleanup is held',async()=>{
 const f=fixture({capacity:vector()}),old=f.child(),next=f.child();let a,b;
 try{a=f.request(old,'same-key');await a.ready;old.dispose();b=f.request(next,'same-key');let started=false;b.ready.then(()=>started=true);await tick();
  assert.equal(started,false);assert.equal(f.governor.diagnostics().used.readers,1);assert.equal(b.snapshot().status,'waiting');
  a.finish();await b.ready;assert.equal(started,true);assert.equal(f.governor.diagnostics().used.readers,1);a.finish();assert.equal(f.governor.diagnostics().used.readers,1);
  b.release();assert.equal(f.governor.diagnostics().used.readers,1);b.finish();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{a?.release();a?.finish();b?.release();b?.finish();f.cleanup();}
});

test('parent retains paired payload after native finish without retaining private DTO authority',async()=>{
 const f=fixture(),ledger=f.child();let ticket,pin;
 try{ticket=f.request(ledger,'payload');await ticket.ready;const secret=Object.freeze({sequence:'PRIVATE_DNA',actor:'private-actor'});pin=ticket.retain({token:secret,cost:{...zero,retainedBytes:3,rowSlots:1}});ticket.finish();
  assert.deepEqual(f.governor.diagnostics().used,{...zero,retainedBytes:3,rowSlots:1});assert.doesNotMatch(JSON.stringify(f.governor.diagnostics()),/PRIVATE_DNA|private-actor|sequence/);
  pin.release();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{pin?.release();ticket?.release();ticket?.finish();f.cleanup();}
});

test('same-child aliases share one grant but identical keys in another child never coalesce',async()=>{
 const f=fixture({capacity:vector()}),one=f.child(),two=f.child();let a,b,c;
 try{a=f.request(one,'catalog');b=f.request(one,'catalog');await Promise.all([a.ready,b.ready]);assert.equal(f.governor.diagnostics().used.readers,1);
  c=f.request(two,'catalog');let ready=false;c.ready.then(()=>ready=true);await tick();assert.equal(ready,false);
  a.release();assert.equal(f.governor.diagnostics().used.readers,1);b.release();assert.equal(f.governor.diagnostics().used.readers,1);a.finish();await c.ready;assert.equal(ready,true);c.release();c.finish();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{a?.release();b?.release();c?.release();a?.finish();c?.finish();f.cleanup();}
});

test('last waiter cancellation never receives a native grant or leaves provisional debit',async()=>{
 const f=fixture({capacity:vector()}),one=f.child(),two=f.child();let active,wait;
 try{active=f.request(one,'active');await active.ready;wait=f.request(two,'wait');let starts=0;wait.ready.then(()=>starts++,()=>{});await tick();wait.release();await assert.rejects(wait.ready,{name:'AbortError'});
  active.release();active.finish();await tick();assert.equal(starts,0);assert.deepEqual(f.governor.diagnostics().used,zero);assert.deepEqual(two.diagnostics().used,zero);
 }finally{active?.release();active?.finish();wait?.release();f.cleanup();}
});

test('parent foreground reserve and live alias promotion/demotion apply across child sessions',async()=>{
 const f=fixture({capacity:{...capacity,readers:2},foregroundReserve:{...zero,readers:1}}),one=f.child(),two=f.child();let active,queued,promoted;
 try{active=f.request(one,'active');await active.ready;queued=f.request(two,'queued');let ready=false;queued.ready.then(()=>ready=true);await tick();assert.equal(ready,false);
  promoted=f.request(two,'queued','foreground');await Promise.all([promoted.ready,queued.ready]);assert.equal(f.governor.diagnostics().used.readers,2);
  promoted.release();assert.equal(f.governor.diagnostics().used.readers,2,'demotion does not revoke already admitted work');queued.release();queued.finish();active.release();active.finish();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{promoted?.release();queued?.release();active?.release();queued?.finish();active?.finish();f.cleanup();}
});

test('governor disposal retires authority but captured finish alone confirms native release',async()=>{
 const f=fixture(),ledger=f.child();let ticket;
 try{ticket=f.request(ledger,'active');await ticket.ready;f.governor.dispose();assert.equal(f.governor.diagnostics().used.readers,1);assert.throws(()=>f.request(ledger,'new'),{name:'AbortError'});ticket.finish();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{ticket?.release();ticket?.finish();f.cleanup();}
});

test('forged or cloned governor cannot supply aggregate admission authority',()=>{
 const f=fixture();try{for(const governor of [{},Object.freeze({...f.governor}),structuredClone({})])assert.throws(()=>createGovernedEvidenceResourceLedger({governor,actorId:'actor',sessionToken:{},isCurrent:()=>true,capacity,foregroundReserve:zero}),TypeError);
 }finally{f.cleanup();}
});
