import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {createEvidencePayloadOwnership,isEvidencePayloadOwnership} from '../src/evidence-payload-ownership.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
function fixture(){const sessionToken={};let live=true;const ledger=createEvidenceResourceLedger({actorId:'a',sessionToken,isCurrent:()=>live,capacity:{...zero,readers:1,retainedBytes:1000,rowSlots:10},foregroundReserve:zero}),scope={ledger,actorId:'a',sessionToken};return {scope,ledger,fund(){const ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,readers:1,retainedBytes:100,rowSlots:1}}),pin=ticket.retain({token:Object.freeze({}),cost:{...zero,retainedBytes:100,rowSlots:1}}),owner=createEvidencePayloadOwnership({...scope,pin});ticket.finish();ticket.release();return owner;},retire(){live=false;ledger.dispose();}};}
test('nested same-scope composites join funded leaves without duplicating alias charges or releasing another fork',async()=>{
 const {createEvidenceCompositeOwnership}=await import('../src/evidence-payload-ownership.js');assert.equal(typeof createEvidenceCompositeOwnership,'function');
 const f=fixture(),a=f.fund(),b=f.fund(),alias=a.retain(),first=createEvidenceCompositeOwnership([a,alias,b],f.scope),second=createEvidenceCompositeOwnership([first,a,first],f.scope);
 assert.equal(isEvidencePayloadOwnership(second,f.scope),true);a.release();alias.release();b.release();first.release();assert.equal(f.ledger.diagnostics().used.retainedBytes,200);
 const cache=second.retain();second.release();assert.equal(f.ledger.diagnostics().used.retainedBytes,200);cache.release();assert.deepEqual(f.ledger.diagnostics().used,zero);
});
test('composites reject foreign/released/cloned handles and actor retirement denies new forks without laundering ownership',async()=>{
 const {createEvidenceCompositeOwnership}=await import('../src/evidence-payload-ownership.js');assert.equal(typeof createEvidenceCompositeOwnership,'function');
 const f=fixture(),other=fixture(),a=f.fund(),foreign=other.fund();
 for(const invalid of [foreign,{...a},Object.freeze({retain(){},release(){}})])assert.throws(()=>createEvidenceCompositeOwnership([a,invalid],f.scope));
 assert.equal(f.ledger.diagnostics().used.retainedBytes,100);const composite=createEvidenceCompositeOwnership([a],f.scope);a.release();assert.throws(()=>createEvidenceCompositeOwnership([a],f.scope));f.retire();assert.throws(()=>composite.retain(),{name:'AbortError'});composite.release();foreign.release();assert.deepEqual(f.ledger.diagnostics().used,zero);
});
