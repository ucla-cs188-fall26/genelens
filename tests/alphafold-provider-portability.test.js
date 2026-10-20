import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as portable from '../shared/alphafold-provider-capabilities.js';
import * as server from '../server/alphafold-provider-capabilities.js';
import { buildAlphaFold3 } from '../shared/alphafold.js';
import { testAF3Capabilities } from './helpers/alphafold-provider-fixture.js';

test('portable capability import graph contains only relative shared modules and no Node facilities', async () => {
  const sharedRoot = new URL('../shared/', import.meta.url).href;
  const pending = [new URL('../shared/alphafold-provider-capabilities.js', import.meta.url)];
  const seen = new Set();
  while (pending.length) {
    const url = pending.pop(); if (seen.has(url.href)) continue; seen.add(url.href);
    assert.ok(url.href.startsWith(sharedRoot), url.href);
    const source = await readFile(url, 'utf8');
    assert.doesNotMatch(source, /\bBuffer\b|\bprocess\s*\.\s*env\b|['"]node:/);
    for (const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"]([^'"]+)['"]/g)) {
      assert.ok(match[1].startsWith('./') || match[1].startsWith('../'), match[1]);
      pending.push(new URL(match[1], url));
    }
  }
  assert.equal(seen.size, 1);
});

test('server facade reexports the actual portable schema/parser/validator, not a divergent implementation', () => {
  for (const name of ['AF3CapabilityError', 'normalizeAF3Capabilities', 'parseAF3Capabilities', 'validateAF3ProviderInput']) assert.equal(server[name], portable[name]);
  assert.equal(server.AF3_CAPABILITIES_MAX_BYTES, portable.AF3_CAPABILITIES_MAX_BYTES);
  const manifest = testAF3Capabilities(); const native = buildAlphaFold3({ sequence: '>fixture\nac gt' });
  assert.deepEqual(portable.validateAF3ProviderInput(native, manifest), server.validateAF3ProviderInput(native, manifest));
  const normalized = portable.parseAF3Capabilities(JSON.stringify(manifest));
  assert.equal(server.af3CapabilityHash(normalized), server.af3CapabilityHash(manifest));
  manifest.limits.maxChains = 1; manifest.limits.maxResiduesPerChain.dna = 3;
  for (const api of [portable, server]) assert.throws(() => api.validateAF3ProviderInput(native, manifest), error => error instanceof portable.AF3CapabilityError && error.code === 'per-chain-limit');
});
