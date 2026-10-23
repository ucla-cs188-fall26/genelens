import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedFixture} from './helpers/evidence-owned-fixture.js';
test('private sidecar predicate checks exact live captured ledger scope, not methods or serializable fields',async()=>{
 const {isEvidencePayloadOwnership}=await import('../src/evidence-payload-ownership.js');
 assert.equal(typeof isEvidencePayloadOwnership,'function');
 const f=ownedFixture(),foreign=ownedFixture(),data=f.fund('data');
 assert.equal(isEvidencePayloadOwnership(data.ownership,f),true);
 assert.equal(isEvidencePayloadOwnership(data.ownership,foreign),false);
 assert.equal(isEvidencePayloadOwnership(data.ownership,null),false);
 assert.equal(isEvidencePayloadOwnership(data.ownership,{get ledger(){throw Error('foreign getter');}}),false);
 assert.equal(isEvidencePayloadOwnership({...data.ownership},f),false);
 assert.equal(isEvidencePayloadOwnership(Object.freeze({retain(){},release(){}}),f),false);
 const fork=data.ownership.retain();data.ownership.release();
 assert.equal(isEvidencePayloadOwnership(data.ownership,f),false);assert.equal(isEvidencePayloadOwnership(fork,f),true);
 f.retire();assert.equal(isEvidencePayloadOwnership(fork,f),false);fork.release();
});
