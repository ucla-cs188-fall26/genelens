import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, initialState, inverseAction } from '../shared/model.js';
import { validateProjectBundle } from '../shared/import-format.js';
import { exportAnnotationBed } from '../shared/annotation-export.js';

const load = (state = initialState(), chrom = 'chr11') => applyAction(state, { id: `load-${chrom}`, type: 'load', payload: { genome: 'hg38', chrom, start: 100, sequence: 'ACGTACGT', source: 'UCSC' } });
const event = (anchor = {}) => ({ id: 'reference-highlight', type: 'annotation', userId: 'u', payload: { kind: 'highlight', label: 'Broad region', anchor: { domain: 'reference', kind: 'interval', assembly: 'hg38', contig: 'chr11', start: 50, end: 1_000_000, ...anchor } } });

test('reference highlights can exceed loaded DNA and remain immutable through edits and loads', () => {
  let state = applyAction(load(), event());
  const annotation = structuredClone(state.annotations[0]);
  const change = { id: 'edit', type: 'edit', payload: { start: 1, end: 4, sequence: '' } };
  assert.deepEqual(inverseAction(state, change).payload.restoreAnnotations, []);
  state = applyAction(state, change);
  assert.deepEqual(state.annotations[0], annotation);
  state = load(state, 'chr17');
  assert.deepEqual(state.annotations, [annotation]);
  assert.equal(state.annotationLibrary.length, 0);
  state = load(state);
  assert.deepEqual(state.annotations, [annotation]);
  assert.doesNotThrow(() => validateProjectBundle({ state }));
  assert.match(exportAnnotationBed(state), /chr11\t50\t1000000\tBroad region/);
});

test('reference highlights reject invalid coordinates, other tools and coordinate identity changes', () => {
  for (const anchor of [{ start: -1 }, { start: 2.5 }, { end: 5e9 + 1 }, { end: 50 }, { assembly: 'custom' }, { contig: '../chr11' }]) {
    assert.throws(() => applyAction(load(), event(anchor)), /reference assembly interval/);
  }
  const pin = event(); pin.payload.kind = 'pin';
  assert.throws(() => applyAction(load(), pin), /Only interval highlights/);
  const state = applyAction(load(), event());
  assert.throws(() => applyAction(state, { type: 'updateAnnotation', payload: { id: 'reference-highlight', anchor: { ...state.annotations[0].anchor, contig: 'chr17' } } }), /identity/);
  assert.throws(() => applyAction(state, { type: 'updateAnnotation', payload: { id: 'reference-highlight', anchor: { kind: 'interval', start: 0, end: 2 } } }), /identity/);
  const altered = structuredClone(state); altered.annotations[0].start++;
  assert.throws(() => validateProjectBundle({ state: altered }), /reference highlight/);
});

test('reference and project highlights retain their separate load and deletion lifecycles', () => {
  let state = applyAction(load(), event());
  state = applyAction(state, { id: 'local', type: 'annotation', payload: { start: 1, end: 3 } });
  state = load(state, 'chr17');
  assert.deepEqual(state.annotations.map(a => a.id), ['reference-highlight']);
  assert.deepEqual(state.annotationLibrary[0].annotations.map(a => a.id), ['local']);
  state = load(state);
  assert.deepEqual(state.annotations.map(a => a.id), ['reference-highlight', 'local']);
  state = applyAction(state, { type: 'removeAnnotation', payload: { id: 'reference-highlight' } });
  state = applyAction(state, { type: 'restoreAnnotation', payload: { id: 'reference-highlight' } });
  assert.equal(state.annotations.find(a => a.id === 'reference-highlight').anchor.domain, 'reference');
});
