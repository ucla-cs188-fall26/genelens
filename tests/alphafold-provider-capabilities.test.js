import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalInput } from '../shared/analysis-run.js';
import { buildAlphaFold3 } from '../shared/alphafold.js';
import { normalizeAF3Capabilities, parseAF3Capabilities, af3CapabilityHash, af3ProviderContract, validateAF3ProviderInput, AF3CapabilityError } from '../server/alphafold-provider-capabilities.js';

function fixture() {
  return { schema: 'biolens-af3-provider-capabilities/1', provider: { id: 'test-only', name: 'Operator fixture, not a real deployment' },
    model: { name: 'Declared fixture model', version: 'fixture-release' }, modelVersionStatus: 'declared', adapterVersion: 'biolens-af3-http-jobs/1',
    input: { dialect: 'alphafold3', versions: [1] }, entities: ['protein', 'dna', 'rna'],
    limits: { maxChains: 3, maxTotalResidues: 12, maxResiduesPerChain: { protein: 8, dna: 8, rna: 8 } },
    cancellation: { supported: false }, declaration: { source: 'Generated test declaration; no provider attestation inferred', reviewedAt: '2026-10-20T12:00:00.000Z', accessAndLicense: 'operator-confirmed' } };
}
const identity = 'a'.repeat(64);
const rejects = (fn, code) => assert.throws(fn, error => error instanceof AF3CapabilityError && error.code === code);
test('manifest normalization detaches and freezes; parser and canonical hashing agree', () => {
  const original = fixture(); const normalized = normalizeAF3Capabilities(original);
  assert.deepEqual(parseAF3Capabilities(JSON.stringify(original)), normalized);
  original.provider.name = 'changed'; assert.notEqual(normalized.provider.name, original.provider.name);
  assert.ok(Object.isFrozen(normalized.limits.maxResiduesPerChain));
  const shuffled = Object.fromEntries(Object.entries(fixture()).reverse());
  shuffled.provider = { name: shuffled.provider.name, id: shuffled.provider.id };
  assert.equal(af3CapabilityHash(shuffled), af3CapabilityHash(fixture()));
  assert.equal(af3CapabilityHash(fixture()), createHash('sha256').update(canonicalInput(normalized)).digest('hex'));
  const contract = af3ProviderContract(identity, fixture());
  assert.equal(contract.submissionReady, true); assert.equal(contract.capabilityStatus, 'ready');
  assert.equal(contract.providerContractHash, createHash('sha256').update(canonicalInput({ providerIdentity: identity, capabilityHash: contract.capabilityHash })).digest('hex'));
});
test('unknown version is explicit, not dialect-derived; unverified is never ready', () => {
  const manifest = fixture(); manifest.model.version = null; manifest.modelVersionStatus = 'unknown';
  const contract = af3ProviderContract(identity, manifest);
  assert.equal(contract.manifest.model.version, null); assert.equal(contract.submissionReady, true);
  manifest.declaration.accessAndLicense = 'unverified';
  assert.equal(af3ProviderContract(identity, manifest).submissionReady, false);
  assert.equal(af3ProviderContract(identity, manifest).capabilityStatus, 'unverified');
  rejects(() => validateAF3ProviderInput(buildAlphaFold3({ sequence: 'ACGT' }), manifest), 'access-unverified');
  manifest.modelVersionStatus = 'declared'; rejects(() => normalizeAF3Capabilities(manifest), 'inconsistent-model-version');
  manifest.model.version = 'known'; manifest.modelVersionStatus = 'unknown'; rejects(() => normalizeAF3Capabilities(manifest), 'inconsistent-model-version');
});
test('exact fields and data descriptors reject accessors without invoking code', () => {
  for (const mutate of [m => { m.token = 'secret'; }, m => { m.provider.endpoint = 'private'; }, m => { m.limits.maxResiduesPerChain.ligand = 1; }, m => { m.entities.extra = 'dna'; }, m => { m[Symbol('hidden')] = 1; }]) {
    const manifest = fixture(); mutate(manifest); assert.throws(() => normalizeAF3Capabilities(manifest), AF3CapabilityError);
  }
  let calls = 0; const manifest = fixture();
  Object.defineProperty(manifest.provider, 'name', { enumerable: true, get() { calls++; throw Error('private'); } });
  rejects(() => normalizeAF3Capabilities(manifest), 'invalid-fields'); assert.equal(calls, 0);
  const versions = fixture(); versions.input.versions[0] = { toJSON() { calls++; return 1; } };
  rejects(() => normalizeAF3Capabilities(versions), 'unsupported-input-version'); assert.equal(calls, 0);
  const getterVersion = fixture(); Object.defineProperty(getterVersion.input.versions, '0', { enumerable: true, get() { calls++; return 1; } });
  rejects(() => normalizeAF3Capabilities(getterVersion), 'invalid-list'); assert.equal(calls, 0);
  const inherited = Object.create(fixture()); rejects(() => normalizeAF3Capabilities(inherited), 'invalid-object');
  const hidden = fixture(); Object.defineProperty(hidden, 'schema', { value: hidden.schema, enumerable: false });
  rejects(() => normalizeAF3Capabilities(hidden), 'invalid-fields');
});
test('bounded parser, UTF8 bytes, entity consistency and strict scalar validation', () => {
  rejects(() => parseAF3Capabilities(' '.repeat(16385)), 'manifest-too-large');
  rejects(() => parseAF3Capabilities('é'.repeat(8193)), 'manifest-too-large');
  rejects(() => parseAF3Capabilities('{bad'), 'invalid-json');
  rejects(() => parseAF3Capabilities(undefined), 'manifest-text-required');
  for (const mutate of [m => { m.entities = ['dna', 'dna']; }, m => { m.entities = []; }, m => { m.entities = ['ligand']; }, m => { m.entities = ['dna']; },
    m => { m.limits.maxChains = 27; }, m => { m.limits.maxChains = 1.5; }, m => { m.limits.maxTotalResidues = 100001; },
    m => { m.limits.maxResiduesPerChain.dna = 13; }, m => { m.limits.maxResiduesPerChain.dna = 0; },
    m => { m.provider.id = 'x'.repeat(129); }, m => { m.provider.name = ' '; }, m => { m.model.version = 1; },
    m => { m.declaration.source = 'x'.repeat(2001); }, m => { m.declaration.reviewedAt = '2026-02-30T00:00:00.000Z'; },
    m => { m.declaration.reviewedAt = '2026-10-20T12:00:00+00:00'; }, m => { m.declaration.accessAndLicense = 'verified-by-provider'; },
    m => { m.cancellation.supported = 'true'; }, m => { m.input.versions = [2]; }, m => { m.adapterVersion = 'other'; }]) {
    const manifest = fixture(); mutate(manifest); assert.throws(() => normalizeAF3Capabilities(manifest), AF3CapabilityError);
  }
  const padded = JSON.stringify(fixture()); assert.ok(Buffer.byteLength(padded) < 16384);
  assert.deepEqual(parseAF3Capabilities(padded.padEnd(16384)), normalizeAF3Capabilities(fixture()));
});
test('contract identity binds every declared dependency and endpoint, without environment input', () => {
  const before = af3ProviderContract(identity, fixture()).providerContractHash;
  for (const mutate of [m => { m.model.name += '2'; }, m => { m.model.version += '2'; }, m => { m.limits.maxChains = 2; },
    m => { m.declaration.reviewedAt = '2026-10-21T12:00:00.000Z'; }, m => { m.declaration.source += '2'; },
    m => { m.cancellation.supported = true; }, m => { m.entities = ['dna']; m.limits.maxResiduesPerChain = { dna: 8 }; }]) {
    const manifest = fixture(); mutate(manifest); assert.notEqual(af3ProviderContract(identity, manifest).providerContractHash, before);
  }
  assert.notEqual(af3ProviderContract('b'.repeat(64), fixture()).providerContractHash, before);
  rejects(() => af3ProviderContract('https://private.example', fixture()), 'invalid-provider-identity');
});
test('actual generic builder normalization and inclusive declared boundaries remain unchanged', () => {
  const input = buildAlphaFold3({ sequence: '>main\nac gt', partners: [{ type: 'rna', sequence: 'acgu' }, { type: 'protein', sequence: 'ACDE' }] });
  const before = JSON.stringify(input);
  assert.deepEqual(validateAF3ProviderInput(input, fixture()), { chains: 3, residues: 12, entityChains: { dna: 1, protein: 1, rna: 1 } });
  assert.equal(JSON.stringify(input), before);
  const named = buildAlphaFold3({ name: 'Interior\nnewline', sequence: 'ACGT' });
  assert.equal(validateAF3ProviderInput(named, fixture()).residues, 4);
  const boundary = fixture(); boundary.limits.maxChains = 1; boundary.limits.maxTotalResidues = 4; boundary.limits.maxResiduesPerChain = { dna: 4, rna: 4, protein: 4 };
  assert.equal(validateAF3ProviderInput(buildAlphaFold3({ sequence: 'ACGT' }), boundary).residues, 4);
});
test('generic-valid native jobs are rejected for unsupported entity, chain, per-chain and total capacity', () => {
  for (const type of ['protein', 'dna', 'rna']) {
    const manifest = fixture(); manifest.entities = manifest.entities.filter(value => value !== type); delete manifest.limits.maxResiduesPerChain[type];
    const input = buildAlphaFold3({ type, sequence: type === 'protein' ? 'ACDE' : 'ACG' });
    rejects(() => validateAF3ProviderInput(input, manifest), 'unsupported-entity');
  }
  const chain = fixture(); chain.limits.maxChains = 1;
  rejects(() => validateAF3ProviderInput(buildAlphaFold3({ sequence: 'AC', partners: [{ type: 'dna', sequence: 'GT' }] }), chain), 'chain-limit');
  rejects(() => validateAF3ProviderInput(buildAlphaFold3({ sequence: 'ACGTACGTA' }), fixture()), 'per-chain-limit');
  rejects(() => validateAF3ProviderInput(buildAlphaFold3({ sequence: 'ACGTACGT', partners: [{ type: 'dna', sequence: 'ACGTA' }] }), fixture()), 'total-residue-limit');
});
test('checker rejects foreign native extensions and malformed data rather than silently counting', () => {
  const input = buildAlphaFold3({ sequence: 'ACGT' }); input.sequences[0].dna.modifications = [];
  rejects(() => validateAF3ProviderInput(input, fixture()), 'invalid-fields');
  const foreign = buildAlphaFold3({ sequence: 'ACGT' }); foreign.sequences.push({ ligand: { id: 'B', ccdCodes: ['ATP'] } });
  rejects(() => validateAF3ProviderInput(foreign, fixture()), 'unsupported-entity');
  const raw = buildAlphaFold3({ sequence: 'ACGT' }); raw.sequences[0].dna.sequence = '>fasta\nACGT';
  rejects(() => validateAF3ProviderInput(raw, fixture()), 'invalid-native-input');
  const trailing = buildAlphaFold3({ sequence: 'ACGT' }); trailing.sequences[0].dna.sequence += '\n';
  rejects(() => validateAF3ProviderInput(trailing, fixture()), 'invalid-native-input');
  let calls = 0;
  const seed = buildAlphaFold3({ sequence: 'ACGT' }); seed.modelSeeds[0] = { valueOf() { calls++; return 1; }, toJSON() { calls++; return 1; } };
  rejects(() => validateAF3ProviderInput(seed, fixture()), 'invalid-native-input'); assert.equal(calls, 0);
  const getterSeed = buildAlphaFold3({ sequence: 'ACGT' });
  Object.defineProperty(getterSeed.modelSeeds, '0', { enumerable: true, get() { calls++; return 1; } });
  rejects(() => validateAF3ProviderInput(getterSeed, fixture()), 'invalid-list'); assert.equal(calls, 0);
});

