import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const capacity={...zero,readers:3,retainedBytes:100};
function fixture(run){const governor=createEvidenceResourceGovernor({capacity,foregroundReserve:zero}),children=[];const child=(actorId='A',limits=capacity)=>{const ledger=createGovernedEvidenceResourceLedger({governor,actorId,sessionToken:{},isCurrent:()=>true,capacity:limits,foregroundReserve:zero});children.push(ledger);return ledger;};return Promise.resolve().then(()=>run({governor,child})).finally(()=>{for(const ledger of children)ledger.dispose();governor.dispose();});}
const request=(ledger,priority='foreground',reservation={...zero,readers:1},key=ledger.allocateResourceKey())=>ledger.request({key,subscriber:{},priority,reservation});
test('local queued foreground demand is observable before parent admission; evidence and refused requests are not',()=>fixture(async({governor,child})=>{
 const ledger=child('A',{...capacity,readers:1}),block=request(ledger,'evidence');await block.ready;
 const channel=governor.foregroundDemand;assert.equal(channel.getSnapshot().blocked,false);const pending=request(ledger);assert.equal(pending.snapshot().status,'waiting');assert.equal(channel.getSnapshot().blocked,true);assert.equal(governor.diagnostics().waiting,0,'pending local reader has not attached parent');pending.release();assert.equal(channel.getSnapshot().blocked,false);
 const refused=request(ledger,'foreground',{...zero,readers:2});await assert.rejects(refused.ready,{name:'ResourceLimitError'});assert.equal(channel.getSnapshot().blocked,false);refused.release();block.release();block.finish();
}));
test('reader-zero retained envelope does not block; native finish clears demand while ready consumer remains',()=>fixture(async({governor,child})=>{
 const ledger=child(),envelope=request(ledger,'foreground',{...zero,retainedBytes:20});await envelope.ready;const pin=envelope.retain({token:{},cost:{...zero,retainedBytes:20}});envelope.finish();assert.equal(governor.foregroundDemand.getSnapshot().blocked,false);
 const native=request(ledger);assert.equal(governor.foregroundDemand.getSnapshot().blocked,true);await native.ready;native.finish();assert.equal(governor.foregroundDemand.getSnapshot().blocked,false);assert.equal(governor.diagnostics().used.retainedBytes,20);native.release();pin.release();envelope.release();
}));
test('aliases and retiring sessions cannot clear another captured demand; abort never refunds native debit',()=>fixture(async({governor,child})=>{
 const old=child('old'),key=old.allocateResourceKey(),one=request(old,'foreground',{...zero,readers:1},key),alias=request(old,'foreground',{...zero,readers:1},key);await one.ready;await alias.ready;one.release();assert.equal(governor.foregroundDemand.getSnapshot().blocked,true);alias.release();assert.equal(governor.foregroundDemand.getSnapshot().blocked,false);assert.equal(governor.diagnostics().used.readers,1);
 const fresh=child('new'),next=request(fresh);assert.equal(governor.foregroundDemand.getSnapshot().blocked,true);await next.ready;old.dispose();one.finish();assert.equal(governor.foregroundDemand.getSnapshot().blocked,true);next.release();assert.equal(governor.foregroundDemand.getSnapshot().blocked,false);assert.equal(governor.diagnostics().used.readers,1);next.finish();assert.equal(governor.diagnostics().used.readers,0);
}));
test('aggregate refusal clears provisional local demand without releasing another owner',()=>fixture(async({governor,child})=>{
 const ledger=child('large',{...capacity,readers:4}),ticket=request(ledger,'foreground',{...zero,readers:4});assert.equal(governor.foregroundDemand.getSnapshot().blocked,true);await assert.rejects(ticket.ready,{name:'ResourceLimitError'});assert.equal(governor.foregroundDemand.getSnapshot().blocked,false);ticket.release();
}));
test('subscription snapshots isolate reentrant additions/removals and throwing/rejecting observers',()=>fixture(async({governor,child})=>{
 const channel=governor.foregroundDemand,states=[];let remove,late=0,calls=0;
 const listener=()=>{calls++;if(calls===2){remove();remove=channel.subscribe(listener);channel.subscribe(()=>late++);}};
 remove=channel.subscribe(listener);assert.equal(calls,1,'one explicit initial notification');channel.subscribe(()=>{throw Error('observer');});channel.subscribe(()=>Promise.reject(Error('observer rejection')));channel.subscribe(()=>states.push(channel.getSnapshot().blocked));
 const ticket=request(child());assert.equal(calls,3,'transition plus explicit re-subscribe initial only');assert.equal(late,1,'added listener receives only explicit initial notification');assert.deepEqual(states,[false,true]);await ticket.ready;ticket.release();ticket.finish();assert.equal(channel.getSnapshot().blocked,false);assert.deepEqual(states,[false,true,false]);await Promise.resolve();remove();
}));
test('listener may synchronously retire its own admitted demand and disposal clears only live registrations',()=>fixture(async({governor,child})=>{
 const ledger=child(),ticket=request(ledger);await ticket.ready;let retired=0;const off=governor.foregroundDemand.subscribe(()=>{if(governor.foregroundDemand.getSnapshot().blocked){retired++;ticket.release();}});assert.equal(retired,1);assert.equal(governor.foregroundDemand.getSnapshot().blocked,false);assert.equal(governor.diagnostics().used.readers,1);ticket.finish();off();const pending=request(ledger);await pending.ready;governor.dispose();assert.equal(governor.foregroundDemand.getSnapshot().blocked,false);pending.finish();assert.equal(governor.diagnostics().used.readers,0);
}));

test('synchronous observer disposal during registration cannot leak a demand or start a parent reader',()=>fixture(async({governor,child})=>{
 const ledger=child(),channel=governor.foregroundDemand,initial=channel.getSnapshot();assert.ok(Object.isFrozen(channel));assert.ok(Object.isFrozen(initial));assert.deepEqual(Object.keys(initial),['blocked','epoch']);assert.equal(channel.getSnapshot(),initial);
 const off=channel.subscribe(()=>{if(channel.getSnapshot().blocked)ledger.dispose();});const ticket=request(ledger);await assert.rejects(ticket.ready,{name:'AbortError'});assert.equal(channel.getSnapshot().blocked,false);assert.deepEqual(governor.diagnostics().used,zero);off();
 governor.dispose();let notified=0;const retiredOff=channel.subscribe(()=>notified++);assert.equal(notified,1);assert.equal(channel.getSnapshot().blocked,false);retiredOff();
}));
