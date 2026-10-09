import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSnapshotWriter } from '../server/persistence-queue.js';
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  let state = 0; const writes = [], acknowledgements = [];
  const save = createSnapshotWriter({ snapshot: () => JSON.stringify({ state }), persist: text => new Promise((resolve, reject) => writes.push({ text, resolve, reject })) });
  return { writes, acknowledgements, save: value => { state = value; return save().then(() => acknowledgements.push(value)); } };
}
test('save bursts capture latest state once and never acknowledge before persistence', async () => {
  const f = fixture(), pending = [f.save(1), f.save(2), f.save(3)];
  assert.equal(f.writes.length, 0); await tick();
  assert.equal(f.writes.length, 1); assert.equal(f.writes[0].text, '{"state":3}');
  assert.deepEqual(f.acknowledgements, []);
  f.writes[0].resolve(); await Promise.all(pending);
  assert.deepEqual(f.acknowledgements, [1,2,3]);
});
test('mutations arriving during a write wait for their own captured generation', async () => {
  const f = fixture(), first = f.save(1); await tick();
  const second = f.save(2), third = f.save(3);
  f.writes[0].resolve(); await first; await tick();
  assert.deepEqual(f.acknowledgements, [1]); assert.equal(f.writes.length, 2);
  assert.equal(f.writes[0].text, '{"state":1}'); assert.equal(f.writes[1].text, '{"state":3}');
  f.writes[1].resolve(); await Promise.all([second, third]);
  assert.deepEqual(f.acknowledgements, [1,2,3]);
});
test('failed persistence rejects captured generations and a later save can retry', async () => {
  const f = fixture(), first = f.save(1), rejection = assert.rejects(first, /disk unavailable/);
  await tick(); f.writes[0].reject(new Error('disk unavailable')); await rejection;
  assert.deepEqual(f.acknowledgements, []);
  const retry = f.save(2); await tick(); assert.equal(f.writes[1].text, '{"state":2}');
  f.writes[1].resolve(); await retry; assert.deepEqual(f.acknowledgements, [2]);
});
test('serialization failures reject the save without calling persistence', async () => {
  let fail = true, writes = 0;
  const save = createSnapshotWriter({ snapshot: () => { if (fail) throw new Error('serialization failed'); return '{}'; }, persist: async () => { writes++; } });
  await assert.rejects(save(), /serialization failed/); assert.equal(writes, 0);
  fail = false; await save(); assert.equal(writes, 1);
});
