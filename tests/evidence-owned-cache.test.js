import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedFixture,zeroResource} from './helpers/evidence-owned-fixture.js';
const library=()=>import('../src/evidence-owned-cache.js');
test('owned cache, active and committed forks have independent release; borrowed peek adds no authority',async()=>{
 const {createOwnedEvidenceCache}=await library(),f=ownedFixture(),cache=createOwnedEvidenceCache({...f,maxEntries:1,maxBytes:10000});
 const first=f.fund('first');assert.equal(cache.setOwned('first',first.snapshot,first.ownership),true);first.ownership.release();
 const borrowed=cache.peek('first');assert.equal(borrowed,first.snapshot);
 const committed=cache.forkOwnership('first');const next=f.fund('next');cache.setOwned('next',next.snapshot,next.ownership);next.ownership.release();
 assert.equal(cache.peek('first'),undefined);assert.equal(f.ledger.diagnostics().used.retainedBytes,200);
 cache.clear();assert.equal(f.ledger.diagnostics().used.retainedBytes,100);
 assert.equal(borrowed.id,'first','a borrowed JS reference may still exist; no GC/heap claim');
 committed.release();assert.deepEqual(f.ledger.diagnostics().used,zeroResource);cache.dispose();
});
test('cache replacement/refusal preserves legacy cache policy and releases only cache-owned pins',async()=>{
 const {createOwnedEvidenceCache}=await library(),f=ownedFixture(),cache=createOwnedEvidenceCache({...f,maxEntries:1,maxBytes:0}),data=f.fund('data');
 assert.equal(cache.setOwned('key',data.snapshot,data.ownership),false);assert.equal(cache.peek('key'),undefined);
 assert.equal(f.ledger.diagnostics().used.retainedBytes,100);data.ownership.release();assert.deepEqual(f.ledger.diagnostics().used,zeroResource);cache.dispose();
});
test('foreign/released/duck-typed ownership cannot enter cache or be charged to a different actor',async()=>{
 const {createOwnedEvidenceCache}=await library(),f=ownedFixture(),foreign=ownedFixture(),cache=createOwnedEvidenceCache({...f,maxEntries:1,maxBytes:10000});
 const other=foreign.fund('foreign');assert.throws(()=>cache.setOwned('x',other.snapshot,other.ownership));other.ownership.release();
 const data=f.fund('released');data.ownership.release();assert.throws(()=>cache.setOwned('x',data.snapshot,data.ownership));
 assert.throws(()=>cache.setOwned('x',{},Object.freeze({retain(){return this;},release(){}})));
 assert.deepEqual(f.ledger.diagnostics().used,zeroResource);assert.equal(cache.diagnostics().entries,0);cache.dispose();
});
