import test from 'node:test';
import assert from 'node:assert/strict';
import {EVIDENCE_PROGRESS_LIMITS} from '../shared/evidence-progress-wire.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';

test('construction metadata envelope prepays original bounded stream records and context',()=>{
 assert.equal(EVIDENCE_PROGRESS_LIMITS.maxPageFrames,7);
 const payloads=EVIDENCE_PROGRESS_LIMITS.maxPageFrames+1,slots=payloads+2;
 assert.equal(slots,10);
 const cost=estimateEvidenceEnvelope({intentUnits:0,aliasCount:slots});
 assert.deepEqual(cost.reservation,{readers:0,transientBytes:21504,retainedBytes:11264,rowSlots:352,keySlots:352});
 assert.deepEqual(cost.retainedCost,{readers:0,transientBytes:0,retainedBytes:11264,rowSlots:176,keySlots:0});
 assert.ok(cost.retainedCost.rowSlots>=16*slots);
 assert.ok(cost.retainedCost.retainedBytes>=1024*slots);
});
