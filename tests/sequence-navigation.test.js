import test from 'node:test';
import assert from 'node:assert/strict';
import { genomicPan, referenceTile, sequenceBase, referenceExcerpt } from '../shared/sequence-navigation.js';

test('reference preview follows the viewport with bounded canonical coordinates', () => {
  const reference = { start: 1000, sequence: 'ACGT'.repeat(250) };
  assert.deepEqual(referenceExcerpt(reference, { center: 1500, span: 36 }), {
    start: 1482, end: 1518, sequence: reference.sequence.slice(482, 518), excerpt: false
  });
  const wide = referenceExcerpt(reference, { center: 1500, span: 5000 });
  assert.equal(wide.sequence.length, 200);
  assert.equal(wide.start, 1400);
  assert.equal(wide.excerpt, true);
});

test('fractional detailed viewport preview includes the physically rendered base indices', () => {
  const reference={start:8400,sequence:'ACGT'.repeat(100)};
  const narrow=referenceExcerpt(reference,{center:8448.50000149883,span:36});
  assert.deepEqual(narrow,{start:8431,end:8467,sequence:reference.sequence.slice(31,67),excerpt:false});
  // A fractional span can contain fewer integer base instances than ceil(span).
  const fractional=referenceExcerpt(reference,{center:8448.25,span:35.1});
  assert.equal(fractional.start,8431);assert.equal(fractional.end,8466);
  const retainedDetail=referenceExcerpt(reference,{center:8500.25,span:179.5});
  assert.equal(retainedDetail.start,8411);assert.equal(retainedDetail.end,8590);
  const wide=referenceExcerpt(reference,{center:8500.25,span:5000});
  assert.equal(wide.start,8400);assert.equal(wide.end,8600);assert.equal(wide.excerpt,true);
  const partial=referenceExcerpt({start:8440,sequence:'ACGT'.repeat(20)},{center:8448.5,span:36});
  assert.equal(partial.start,8440);assert.equal(partial.end,8467);
  assert.equal(partial.sequence.length,27,'clip the requested interval instead of shifting its right edge');
});

test('reference preview never fabricates bases or displays stale tiles', () => {
  const reference = { start: 1000, sequence: 'ACGT' };
  assert.equal(referenceExcerpt(reference, { center: 999, span: 36 }), null);
  assert.equal(referenceExcerpt(reference, { center: 1004, span: 36 }), null);
  assert.equal(referenceExcerpt(null, { center: 1002, span: 36 }), null);
  assert.deepEqual(referenceExcerpt(reference, { center: 1002, span: 36 }), {
    start: 1000, end: 1004, sequence: 'ACGT', excerpt: false
  });
});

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
  const project = {genome:'hg38',chrom:'chr1',start: 100, sequence: 'ATGC'};
  const reference = {genome:'hg38',chrom:'chr1',start: 98,end:106, sequence: 'CCCCCCCC'};
  assert.equal(sequenceBase(100, project, reference), 'A');
  assert.equal(sequenceBase(101.5, project, reference), 'T');
  assert.equal(sequenceBase(98, project, reference), 'C');
  assert.equal(sequenceBase(106, project, reference), null,'missing transport no longer synthesizes N');
});
