import test from 'node:test';
import assert from 'node:assert/strict';
import { genomicPan, referenceTile, sequenceBase } from '../shared/sequence-navigation.js';

test('horizontal scene translation advances genomic coordinates on either strand', () => {
  assert.equal(genomicPan(11, 72), 36);
  assert.equal(genomicPan(-11, 72), -36);
  assert.equal(genomicPan(11, 72, '-'), -36);
  assert.equal(genomicPan(0, 72), 0);
});
test('buffered tiles cover the viewport before and after an aligned tile transition', () => {
  for (const span of [12, 72, 512, 5000, 50000, 90000, 100000]) {
    for (const center of [0, 1000, 12345, 500123, 998000, 1000000]) {
      const tile = referenceTile(center, span, 1000000);
      assert.ok(tile.start >= 0 && tile.end <= 1000000);
      assert.ok(tile.end - tile.start <= 100000);
      assert.ok(tile.start <= Math.max(0, center-span/2));
      assert.ok(tile.end >= Math.min(1000000, center+span/2));
    }
  }
  assert.deepEqual(referenceTile(1074, 72), referenceTile(1090, 72));
  assert.equal(referenceTile(1000, 100001), null);
});
test('streamed flanks do not replace local edits with reference DNA', () => {
  const project = {start: 100, sequence: 'ATGC'};
  const reference = {start: 98, sequence: 'CCCCCCCC'};
  assert.equal(sequenceBase(100, project, reference), 'A');
  assert.equal(sequenceBase(101.5, project, reference), 'T');
  assert.equal(sequenceBase(98, project, reference), 'C');
  assert.equal(sequenceBase(106, project, reference), 'N');
});
