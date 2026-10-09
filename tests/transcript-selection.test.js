import test from 'node:test';
import assert from 'node:assert/strict';
import { overlappingTranscripts, transcriptSelectionKey } from '../shared/transcript-selection.js';

const model = { id: 'TX1', genome: 'hg38', chrom: 'chr1', strand: '+', version: 'v1', exons: [{ start: 10, end: 30 }], cdsStart: 12, cdsEnd: 27, geneticCode: 1 };
const scope = { genome: 'hg38', chrom: 'chr1', start: 20, end: 40 };
test('transcript choice preserves distinct sources and structures sharing an identifier', () => {
  const secondSource = { ...model, sourceVersion: 'another-source' };
  const otherStructure = { ...model, exons: [{ start: 10, end: 35 }] };
  const result = overlappingTranscripts([model, structuredClone(model), secondSource, otherStructure], scope);
  assert.equal(result.length, 3);
  assert.notEqual(transcriptSelectionKey(model), transcriptSelectionKey(secondSource));
  assert.notEqual(transcriptSelectionKey(model), transcriptSelectionKey(otherStructure));
});
test('transcript choice excludes wrong loci and nonoverlapping boundary contacts', () => {
  assert.deepEqual(overlappingTranscripts([model, null, { ...model, chrom: 'chr2' }, { ...model, genome: 'hg19' }, { ...model, exons: [{ start: 1, end: 20 }] }, { ...model, exons: [] }], scope), [model]);
});
