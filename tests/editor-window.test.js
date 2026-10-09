import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editorWindowStart, editorWindowBounds } from '../shared/editor-window.js';

test('editor follows the genomic viewport with a bounded 200-base window', () => {
  const base = { start: 1000, length: 1000 };
  assert.equal(editorWindowStart({ ...base, center: 1600 }), 500);
  assert.equal(editorWindowStart({ ...base, center: 900 }), 0);
  assert.equal(editorWindowStart({ ...base, center: 2200 }), 800);
  assert.equal(editorWindowStart({ start: 1000, length: 80, center: 1040 }), 0);
});

test('reverse display follows the same genomic region with canonical coordinate labels', () => {
  const base = { start: 1000, length: 1000, center: 1600, strand: '-' };
  const windowStart = editorWindowStart(base);
  assert.equal(windowStart, 300);
  assert.deepEqual(editorWindowBounds({ ...base, windowStart, visibleLength: 200 }), { start: 1500, end: 1700 });
  assert.deepEqual(editorWindowBounds({ ...base, strand: '+', windowStart: 500, visibleLength: 200 }), { start: 1500, end: 1700 });
  assert.deepEqual(editorWindowBounds({ start: 10, length: 8, strand: '-', windowStart: 0, visibleLength: 8 }), { start: 10, end: 18 });
});
