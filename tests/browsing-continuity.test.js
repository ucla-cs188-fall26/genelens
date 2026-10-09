import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, initialState } from '../shared/model.js';
import { browsingState, enabledTrackIntents } from '../shared/browsing.js';
const event = (type, payload, id = type) => ({ type, payload, id, userId: 'test' });
test('browse another locus and return without changing edited construct, revision, notes or selection', () => {
  let state = applyAction(initialState(), event('load', { genome: 'hg38', chrom: 'chr1', start: 100, sequence: 'ACGT', source: 'UCSC' }));
  state = applyAction(state, event('edit', { start: 1, end: 2, sequence: 'NNR' }));
  state = applyAction(state, event('annotation', { start: 0, end: 2, label: 'keep' }));
  state = applyAction(state, event('selection', { kind: 'interval', start: 0, end: 2 }));
  const before = structuredClone(state);
  const away = applyAction(state, event('browse', { genome: 'hg38', chrom: 'chr2', start: 1000, end: 2000 }));
  assert.equal(away.sequence, before.sequence);
  assert.deepEqual(away.annotations, before.annotations);
  assert.deepEqual(away.selection, before.selection);
  assert.deepEqual(away.sequenceRevision, before.sequenceRevision);
  assert.equal(browsingState(away).browsingReference, true);
  assert.equal(browsingState(away).sequence, '');
  const returned = applyAction(away, event('browse', { genome: 'hg38', chrom: 'chr1', start: 100, end: 106 }));
  assert.equal(browsingState(returned).sequence, before.sequence);
  assert.deepEqual(returned.annotations, before.annotations);
  assert.equal(browsingState(returned).browsingReference, false);
});
test('non-default evidence intent preserves sample and locked scale through browsing', () => {
  const track = { id: 'mySignal', assembly: 'hg38', source: 'UCSC', kind: 'custom', sample: 'chosen', aggregation: 'mean', scaleLock: [-2, 4], features: [{ start: 1, end: 2, value: 0 }] };
  let state = applyAction(initialState(), event('track', track));
  state = applyAction(state, event('browse', { genome: 'hg38', chrom: 'chr3', start: 0, end: 1000 }));
  const intent = enabledTrackIntents(state, 'hg38')[0];
  assert.equal(intent.sample, 'chosen');
  assert.deepEqual(intent.scaleLock, [-2, 4]);
  assert.equal(intent.features, undefined);
  assert.equal(enabledTrackIntents(state, 'hg19')[0].assembly, 'hg38', 'an unavailable source remains enabled rather than silently disappearing');
  state = applyAction(state, event('overlay', { key: track.id, enabled: false }));
  assert.equal(enabledTrackIntents(state, 'hg38').length, 0);
});
test('browsing validates location independently of sequence', () => {
  assert.throws(() => applyAction(initialState(), event('browse', { genome: 'hg38', chrom: 'chr1', start: -1, end: 1 })), /Invalid browsing/);
});
