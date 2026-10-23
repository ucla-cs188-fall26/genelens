import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';

const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
test('payload forks survive factory retirement but never captured ledger retirement',async()=>{
 const {createEvidencePayloadOwnership}=await import('../src/evidence-payload-ownership.js');
 const sessionToken={};let live=true;
 const ledger=createEvidenceResourceLedger({actorId:'a',sessionToken,isCurrent:()=>live,capacity:{...zero,readers:1,retainedBytes:100,rowSlots:10},foregroundReserve:zero});
 const ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,readers:1,retainedBytes:100,rowSlots:10}});await ticket.ready;
 const pin=ticket.retain({token:Object.freeze({}),cost:{...zero,retainedBytes:20,rowSlots:2}});
 const factoryPin=createEvidencePayloadOwnership({pin,ledger,actorId:'a',sessionToken});
 const cachePin=factoryPin.retain();factoryPin.release();ticket.release();
 assert.equal(ledger.diagnostics().used.readers,1);
 ticket.finish();assert.equal(ledger.diagnostics().used.retainedBytes,20);
 const renderedPin=cachePin.retain();cachePin.release();
 assert.equal(ledger.diagnostics().used.retainedBytes,20);
 live=false;assert.throws(()=>renderedPin.retain(),{name:'AbortError'});
 renderedPin.release();assert.deepEqual(ledger.diagnostics().used,zero);
});

test('fork handles are independently idempotent and released handles cannot resurrect quota',async()=>{
 const {createEvidencePayloadOwnership}=await import('../src/evidence-payload-ownership.js');
 let releases=0;const sessionToken={};
 const ledger={owns:scope=>scope.actorId==='a'&&scope.sessionToken===sessionToken};
 const owner=createEvidencePayloadOwnership({pin:{release(){releases++;}},ledger,actorId:'a',sessionToken});
 const first=owner.retain(),second=owner.retain();owner.release();owner.release();
 assert.equal(releases,0);assert.throws(()=>owner.retain(),{name:'AbortError'});
 first.release();assert.equal(releases,0);second.release();second.release();assert.equal(releases,1);
});

test('foreign owner construction refuses before taking or releasing another owner pin',async()=>{
 const {createEvidencePayloadOwnership}=await import('../src/evidence-payload-ownership.js');
 let released=0;
 assert.throws(()=>createEvidencePayloadOwnership({pin:{release(){released++;}},ledger:{owns:()=>false},actorId:'foreign',sessionToken:{}}),{name:'AbortError'});
 assert.equal(released,0);
});
