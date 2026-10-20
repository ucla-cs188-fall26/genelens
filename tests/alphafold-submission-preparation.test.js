import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalInput } from '../shared/analysis-run.js';
import { buildAlphaFold3 } from '../shared/alphafold.js';
import { readAF3ProviderDeclaration } from '../server/alphafold-provider-readiness.js';
import { prepareAF3ProviderSubmission, revalidateAF3ProviderSubmission } from '../server/alphafold-submission-preparation.js';

const providerIdentity = 'a'.repeat(64);
const capturedAt = 1792454400000;
function manifest() {
  return { schema: 'biolens-af3-provider-capabilities/1', provider: { id: 'fixture', name: 'Generated provider fixture' },
    model: { name: 'Fixture only', version: null }, modelVersionStatus: 'unknown', adapterVersion: 'biolens-af3-http-jobs/1',
    input: { dialect: 'alphafold3', versions: [1] }, entities: ['dna', 'rna'], limits: { maxChains: 2, maxTotalResidues: 8, maxResiduesPerChain: { dna: 4, rna: 4 } },
    cancellation: { supported: false }, declaration: { source: 'Generated fixture, not a real provider', reviewedAt: '2026-10-20T00:00:00.000Z', accessAndLicense: 'operator-confirmed' } };
}
function state(value = manifest(), identity = providerIdentity) { return readAF3ProviderDeclaration({ providerIdentity: identity, capabilitiesText: JSON.stringify(value) }); }
function consent(ready) { return { providerIdentity, providerContractHash: ready.providerContractHash }; }
function prepare(raw = { sequence: 'ACGT' }, ready = state()) { return prepareAF3ProviderSubmission(raw, ready, consent(ready), capturedAt); }

test('preparation uses actual generic FASTA normalization and exact inclusive provider limits', () => {
  const raw = { sequence: '>main\nac gt', partners: [{ type: 'rna', sequence: '>partner\nac gu' }], seed: 7 };
  const ready = state(); const prepared = prepare(raw, ready);
  assert.deepEqual(prepared.input, buildAlphaFold3(raw));
  assert.equal(prepared.input.sequences[0].dna.sequence, 'ACGT');
  assert.equal(prepared.input.sequences[1].rna.sequence, 'ACGU');
  assert.equal(prepared.providerContract.declaredAt, new Date(capturedAt).toISOString());
  assert.equal(prepared.providerContract.schema, 'biolens-af3-provider-contract/1');
  assert.deepEqual(Object.keys(prepared.providerContract).sort(), ['schema', 'providerIdentity', 'capabilityHash', 'providerContractHash', 'manifest', 'declaredAt'].sort());
});
test('native input hash meaning stays native-only; clock and provider snapshot are separate', () => {
  const raw = { sequence: 'ACGT' }; const ready = state();
  const first = prepare(raw, ready), later = prepareAF3ProviderSubmission(raw, ready, consent(ready), capturedAt + 1000);
  const hash = value => createHash('sha256').update(canonicalInput(value)).digest('hex');
  assert.equal(hash(first.input), hash(buildAlphaFold3(raw)));
  assert.equal(hash(first.input), hash(later.input));
  assert.equal(first.providerContract.providerContractHash, later.providerContract.providerContractHash);
  assert.notEqual(first.providerContract.declaredAt, later.providerContract.declaredAt);
  assert.equal(first.providerContract.manifest.model.version, null);
  assert.equal(first.providerContract.manifest.modelVersionStatus, 'unknown');
  assert.equal(Object.hasOwn(first.input, 'providerContract'), false);
});
test('raw inputs, native output and provider declaration snapshots do not alias mutable caller data', () => {
  const raw = { sequence: 'ACGT', partners: [{ type: 'rna', sequence: 'ACGU' }] };
  const ready = state(); const beforeRaw = JSON.stringify(raw); const prepared = prepare(raw, ready);
  assert.equal(JSON.stringify(raw), beforeRaw);
  raw.sequence = 'TTTT'; raw.partners[0].sequence = 'UUUU';
  assert.equal(prepared.input.sequences[0].dna.sequence, 'ACGT'); assert.equal(prepared.input.sequences[1].rna.sequence, 'ACGU');
  assert.notEqual(prepared.providerContract.manifest, ready.manifest);
  assert.ok(Object.isFrozen(prepared)); assert.ok(Object.isFrozen(prepared.input.sequences[0].dna));
  assert.ok(Object.isFrozen(prepared.providerContract.manifest.limits.maxResiduesPerChain));
  assert.throws(() => { prepared.input.sequences[0].dna.sequence = 'TTTT'; }, TypeError);
});
test('new submission requires readiness and exact deliberate contract consent', () => {
  const ready = state();
  for (const expected of [undefined, {}, { ...consent(ready), providerContractHash: 'b'.repeat(64) }, { ...consent(ready), providerIdentity: 'b'.repeat(64) }]) {
    assert.throws(() => prepareAF3ProviderSubmission({ sequence: 'ACGT' }, ready, expected, capturedAt), error => error.status === 409);
  }
  assert.throws(() => prepareAF3ProviderSubmission({ sequence: 'ACGT' }, readAF3ProviderDeclaration(), {}, capturedAt), error => error.status === 503);
  const unverified = manifest(); unverified.declaration.accessAndLicense = 'unverified';
  assert.throws(() => prepare({ sequence: 'ACGT' }, state(unverified)), error => error.status === 503);
});
test('generic-valid sequences still reject declared chain, entity, per-chain and combined limits', () => {
  for (const [raw, mutate, code] of [
    [{ sequence: 'ACGTA' }, () => {}, 'per-chain-limit'],
    [{ type: 'protein', sequence: 'ACDE' }, () => {}, 'unsupported-entity'],
    [{ sequence: 'ACGT', partners: [{ type: 'rna', sequence: 'ACGU' }] }, m => { m.limits.maxChains = 1; }, 'chain-limit'],
    [{ sequence: 'ACGT', partners: [{ type: 'rna', sequence: 'ACGU' }] }, m => { m.limits.maxTotalResidues = 7; }, 'total-residue-limit'],
  ]) {
    const declaration = manifest(); mutate(declaration);
    assert.doesNotThrow(() => buildAlphaFold3(raw));
    assert.throws(() => prepare(raw, state(declaration)), error => error.code === code && error.status === 400);
  }
});
test('generic invalid DNA is a local 400, without changing readiness and consent errors', () => {
  assert.throws(() => prepare({ sequence: 'ACNT' }), error => error.status === 400 && /DNA/.test(error.message));
});
test('capture time is explicit valid integer milliseconds, never guessed from model version', () => {
  const ready = state();
  for (const time of [undefined, null, '123', NaN, Infinity, 1.5, 8640000000000001]) {
    assert.throws(() => prepareAF3ProviderSubmission({ sequence: 'ACGT' }, ready, consent(ready), time), error => error.status === 400);
  }
  assert.equal(prepareAF3ProviderSubmission({ sequence: 'ACGT' }, ready, consent(ready), 0).providerContract.declaredAt, '1970-01-01T00:00:00.000Z');
});
test('post-persistence revalidation refuses changed or removed declarations without rewriting original evidence', () => {
  const prepared = prepare(); const before = JSON.stringify(prepared);
  assert.equal(revalidateAF3ProviderSubmission(prepared, state()), prepared);
  for (const mutate of [m => { m.model.version = 'fixture-release'; m.modelVersionStatus = 'declared'; }, m => { m.limits.maxChains = 1; }, m => { m.declaration.reviewedAt = '2026-10-21T00:00:00.000Z'; }]) {
    const changed = manifest(); mutate(changed);
    assert.throws(() => revalidateAF3ProviderSubmission(prepared, state(changed)), error => error.status === 409);
  }
  assert.throws(() => revalidateAF3ProviderSubmission(prepared, state(manifest(), 'b'.repeat(64))), error => error.status === 409);
  assert.throws(() => revalidateAF3ProviderSubmission(prepared, readAF3ProviderDeclaration()), error => error.status === 503);
  assert.throws(() => revalidateAF3ProviderSubmission(null, state()), error => error.status === 409);
  assert.equal(JSON.stringify(prepared), before);
});

