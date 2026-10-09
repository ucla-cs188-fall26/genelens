import test from 'node:test';
import assert from 'node:assert/strict';
import { EvidenceCache } from '../shared/evidence-cache.js';

test('evidence cache evicts least recently used tiles without altering source metadata', () => {
  const cache = new EvidenceCache({ maxEntries: 2, maxBytes: 10000 });
  const original = { features: [{ value: 0 }], retrievedAt: '2026-10-08', status: 'partial' };
  cache.set('a', original); cache.set('b', {});
  assert.equal(cache.get('a'), original);
  cache.set('c', {});
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('a').retrievedAt, '2026-10-08');
  assert.equal(cache.get('a').features[0].value, 0);
});

test('payload budget bounds dense tiles independently of entry count', () => {
  const cache = new EvidenceCache({ maxEntries: 96, maxBytes: 100 });
  for (let i = 0; i < 1000; i++) {
    cache.set(String(i), { data: 'x'.repeat(20) });
    assert.ok(cache.diagnostics().accountedBytes <= 100);
  }
  assert.ok(cache.diagnostics().entries < 96);
  const oversized = { features: ['x'.repeat(1000)] };
  assert.equal(cache.set('large', oversized), false);
  assert.equal(cache.get('large'), undefined);
  assert.equal(oversized.features[0].length, 1000);
});

test('replacement, deletion and uncacheable payloads preserve accounting', () => {
  const cache = new EvidenceCache({ maxBytes: 100 });
  cache.set('a', 'long value'); cache.set('a', 'x');
  assert.equal(cache.diagnostics().accountedBytes, 8);
  cache.delete('a'); cache.delete('missing');
  assert.equal(cache.diagnostics().accountedBytes, 0);
  const cycle = {}; cycle.self = cycle;
  assert.equal(cache.set('cycle', cycle), false);
  assert.equal(cache.set('undefined', undefined), false);
  assert.equal(new EvidenceCache({ maxEntries: 0 }).set('a', {}), false);
  assert.throws(() => new EvidenceCache({ maxBytes: -1 }), RangeError);
});
