import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const vector=(readers=1,retainedBytes=4)=>({readers,transientBytes:4,retainedBytes,rowSlots:4,keySlots:4});
const capacity={readers:2,transientBytes:16,retainedBytes:16,rowSlots:16,keySlots:16};
const tick=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
test('actor A cleanup pin holds SAME parent capacity against actor B until actual captured release',async()=>{
 const cap={readers:1,transientBytes:8,retainedBytes:8,rowSlots:8,keySlots:8},governor=createEvidenceResourceGovernor({capacity:cap,foregroundReserve:zero}),children=[];
 const child=actorId=>{const ledger=createGovernedEvidenceResourceLedger({governor,actorId,sessionToken:{},isCurrent:()=>true,capacity:cap,foregroundReserve:zero});children.push(ledger);return ledger;};let a,b,pin;
 try{const old=child('A'),next=child('B'),reservation={...zero,readers:1,transientBytes:4,retainedBytes:8,rowSlots:4,keySlots:4};a=old.request({key:'same',subscriber:{},priority:'foreground',reservation});await a.ready;pin=a.retainPhysical({token:{},cost:{...zero,retainedBytes:8,rowSlots:1}});a.finish();old.dispose();assert.deepEqual(governor.diagnostics().used,{...zero,retainedBytes:8,rowSlots:1});assert.equal(old.diagnostics().used.retainedBytes,8);b=next.request({key:'same',subscriber:{},priority:'foreground',reservation});let started=false;b.ready.then(()=>{started=true;pin.release();});await tick();assert.equal(started,false);assert.equal(b.snapshot().status,'waiting');a.release();a.finish();assert.equal(started,false);pin.release();pin.release();await b.ready;assert.equal(started,true);assert.equal(governor.diagnostics().used.readers,1);a.finish();pin.release();assert.equal(governor.diagnostics().used.readers,1,'late A cleanup cannot refund replacement B');b.release();b.finish();assert.deepEqual(governor.diagnostics().used,zero);}
 finally{pin?.release();a?.release();a?.finish();b?.release();b?.finish();for(const child of children)child.dispose();governor.dispose();}
});
test('physical pin remains visible after App parent disposal; logical aliases share backing and retain default cleanup',async()=>{
 const f=fixture(),ledger=f.child();let ticket,logical,physical;
 try{ticket=f.request(ledger,'mixed-payload');await ticket.ready;const token={};logical=ticket.retain({token,cost:{...zero,retainedBytes:3,rowSlots:1}});physical=ticket.retainPhysical({token,cost:{...zero,retainedBytes:3,rowSlots:1}});ticket.finish();assert.deepEqual(f.governor.diagnostics().used,{...zero,retainedBytes:3,rowSlots:1},'mixed handles share ONE original payload charge');ledger.dispose();logical.release();assert.deepEqual(f.governor.diagnostics().used,{...zero,retainedBytes:3,rowSlots:1});f.governor.dispose();assert.equal(f.governor.diagnostics().disposed,true);assert.deepEqual(f.governor.diagnostics().used,{...zero,retainedBytes:3,rowSlots:1},'App disposal is not consumer cleanup acknowledgement');physical.release();physical.release();physical=null;assert.deepEqual(f.governor.diagnostics().used,zero);assert.deepEqual(ledger.diagnostics().used,zero);}
 finally{logical?.release();physical?.release();ticket?.release();ticket?.finish();f.cleanup();}
});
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

test('global same-priority FIFO survives distinct child sessions and captured late finishes',async()=>{
 const f=fixture({capacity:vector()}),children=[f.child(),f.child(),f.child()];let active,a,b;
 try{active=f.request(children[0],'active');await active.ready;a=f.request(children[1],'one');b=f.request(children[2],'two');const order=[];a.ready.then(()=>order.push('one'));b.ready.then(()=>order.push('two'));await tick();assert.deepEqual(order,[]);
  active.release();active.finish();await a.ready;await tick();assert.deepEqual(order,['one']);assert.equal(b.snapshot().status,'waiting');active.finish();assert.equal(f.governor.diagnostics().used.readers,1);
  a.release();a.finish();await b.ready;assert.deepEqual(order,['one','two']);b.release();b.finish();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{for(const ticket of [active,a,b]){ticket?.release();ticket?.finish();}f.cleanup();}
});

test('waiting alias demotion restores parent reserve before another foreground arrival',async()=>{
 const f=fixture({capacity:{...capacity,readers:2},foregroundReserve:{...zero,readers:1}}),one=f.child(),two=f.child();let first,second,queued,promoted,newForeground;
 try{first=f.request(one,'first','foreground');second=f.request(one,'second','foreground');await Promise.all([first.ready,second.ready]);
  queued=f.request(two,'queued');promoted=f.request(two,'queued','foreground');let ready=false;queued.ready.then(()=>ready=true);await tick();assert.equal(promoted.snapshot().priority,'foreground');assert.equal(ready,false);
  promoted.release();await assert.rejects(promoted.ready,{name:'AbortError'});assert.equal(queued.snapshot().priority,'evidence');first.release();first.finish();await tick();assert.equal(ready,false,'demoted background cannot take the reserved remaining slot');
  newForeground=f.request(one,'new','foreground');await newForeground.ready;assert.equal(ready,false);newForeground.release();newForeground.finish();second.release();second.finish();await queued.ready;assert.equal(ready,true);queued.release();queued.finish();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{for(const ticket of [first,second,queued,promoted,newForeground]){ticket?.release();ticket?.finish();}f.cleanup();}
});

test('combined observer snapshot never reports native admission from the local ticket alone',async()=>{
 const f=fixture({capacity:vector()}),one=f.child(),two=f.child();let active,wait;
 try{active=f.request(one,'active');await active.ready;wait=f.request(two,'waiting');let nativeStarts=0;wait.ready.then(()=>nativeStarts++,()=>{});await tick();
  assert.equal(two.diagnostics().used.readers,1,'local claim is provisional, not native permission');assert.equal(wait.snapshot().status,'waiting');assert.equal(nativeStarts,0);assert.throws(()=>wait.finish(),/combined ready/i);assert.equal(f.governor.diagnostics().used.readers,1);
  active.release();active.finish();await wait.ready;assert.equal(wait.snapshot().status,'admitted');assert.equal(nativeStarts,1);wait.release();wait.finish();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{active?.release();active?.finish();wait?.release();wait?.finish();f.cleanup();}
});

test('combined confirmation microtask is not reported as actual capacity pressure',async()=>{
 const f=fixture({capacity:vector()}),one=f.child(),two=f.child();let active,wait;
 try{active=f.request(one,'active');assert.equal(active.snapshot().status,'waiting');assert.equal(active.snapshot().waitingFor,'confirmation');await active.ready;
  wait=f.request(two,'waiting');assert.equal(wait.snapshot().waitingFor,'aggregate-capacity');assert.equal(wait.snapshot().status,'waiting');wait.release();await assert.rejects(wait.ready,{name:'AbortError'});active.release();active.finish();
 }finally{active?.release();active?.finish();wait?.release();f.cleanup();}
});

test('global refusal frees unspent local reservation and stays an explicit refused snapshot',async()=>{
 const f=fixture({capacity:{...capacity,readers:0}}),ledger=f.child();let ticket;
 try{ticket=f.request(ledger,'too-large');await assert.rejects(ticket.ready,{name:'ResourceLimitError'});await tick();assert.equal(ticket.snapshot().status,'refused');assert.deepEqual(ledger.diagnostics().used,zero);assert.deepEqual(f.governor.diagnostics().used,zero);assert.equal(f.governor.diagnostics().retiring,0);ticket.release();
 }finally{ticket?.release();ticket?.finish();f.cleanup();}
});

test('reentrant cancellation and identical string reuse never borrow the old parent generation',async()=>{
 const f=fixture({capacity:vector()}),ledger=f.child();let old,replacement,cancels=0;
 try{old=ledger.request({key:'same',subscriber:{},priority:'evidence',reservation:vector(),onLastRelease:()=>{cancels++;replacement=f.request(ledger,'same');}});await old.ready;old.release();assert.equal(cancels,1);let starts=0;replacement.ready.then(()=>starts++,()=>{});await tick();assert.equal(starts,0);assert.equal(f.governor.diagnostics().used.readers,1);
  old.finish();await replacement.ready;assert.equal(starts,1);old.finish();assert.equal(f.governor.diagnostics().used.readers,1);replacement.release();replacement.finish();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{old?.release();old?.finish();replacement?.release();replacement?.finish();f.cleanup();}
});

test('governed child preserves issued-key and original request validation boundaries',()=>{
 const f=fixture(),one=f.child(),two=f.child();try{
  const key=one.allocateResourceKey();assert.throws(()=>f.request(two,key),TypeError);assert.throws(()=>one.request({key:'bad',subscriber:{},priority:'evidence',reservation:vector(),onLastRelease:3}),TypeError);
  assert.equal(one.owns({actorId:'another',sessionToken:{}}),false);assert.equal(f.governor.diagnostics().resources,0);
 }finally{f.cleanup();}
});
