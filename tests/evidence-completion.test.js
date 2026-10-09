import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completeEvidence } from '../server/evidence-completion.js';
import { coreTrackPreset } from '../server/genome.js';
test('core preset includes reference context but never chooses a tissue assay or array measurement', () => {
  const tracks = ['ncbiRefSeqCurated','phastCons100way','wgEncodeReg4MarkH3k27acAllHeart','epicV2illuminaMethylation'].map(id => ({ id, compatibility: { state: 'available' } }));
  assert.deepEqual(coreTrackPreset(tracks).map(track => track.id), ['ncbiRefSeqCurated', 'phastCons100way']);
});
test('capped source completes with distinct co-located records and overlapping records deduplicated', async () => {
  const shared = { start: 1, end: 9, name: 'across' };
  const result = await completeEvidence(0, 10, async (start, end) => end - start === 10 ? { rows: [shared], truncated: true } : { rows: [shared, { start: 2, end: 3, name: start ? 'second' : 'first' }], truncated: false });
  assert.equal(result.truncated, false);
  assert.equal(result.rows.length, 3);
  assert.equal(result.completionRequests, 3);
});
test('persistent cap stays explicitly partial within bounded budget; failed child retains retrieved parent', async () => {
  let calls = 0;
  const result = await completeEvidence(0, 1000, async () => { calls++; return { rows: [{ start: 1, end: 2 }], truncated: true }; });
  assert.equal(calls, 7); assert.equal(result.truncated, true);
  let requests = 0;
  const failed = await completeEvidence(0, 10, async () => { if (requests++) throw new Error('network unavailable'); return { rows: [{ start: 1, end: 2 }], truncated: true }; });
  assert.equal(failed.rows.length, 1); assert.equal(failed.truncated, true); assert.match(failed.completionError, /network/);
});
