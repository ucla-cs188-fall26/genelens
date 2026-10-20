import { createHash } from 'node:crypto';
import { canonicalInput } from '../../../shared/analysis-run.js';

export const AF3_CAPABILITIES_MAX_BYTES = 16384;
const TYPES = ['protein', 'dna', 'rna'];
const SCHEMA = 'biolens-af3-provider-capabilities/1';
export class AF3CapabilityError extends Error {
  constructor(code) { super(`AlphaFold provider capabilities: ${code}.`); this.name = 'AF3CapabilityError'; this.code = code; }
}
function fail(code) { throw new AF3CapabilityError(code); }
// Descriptor inspection rejects getters without evaluating them. Only bounded,
// copied schema data reaches canonicalInput; user toJSON is never called.
function record(value, keys) {
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail('invalid-object');
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const actual = Reflect.ownKeys(descriptors);
  if (actual.length !== keys.length || actual.some(key => typeof key !== 'string' || !keys.includes(key))) fail('invalid-fields');
  for (const key of keys) if (!descriptors[key] || !Object.hasOwn(descriptors[key], 'value') || !descriptors[key].enumerable) fail('invalid-fields');
  return Object.fromEntries(keys.map(key => [key, descriptors[key].value]));
}
function list(value, max) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length < 1 || value.length > max) fail('invalid-list');
  const keys = ['length', ...Array.from({ length: value.length }, (_, i) => String(i))];
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).length !== keys.length || Reflect.ownKeys(descriptors).some(key => !keys.includes(key))) fail('invalid-list');
  return keys.slice(1).map(key => {
    if (!descriptors[key] || !Object.hasOwn(descriptors[key], 'value') || !descriptors[key].enumerable) fail('invalid-list');
    return descriptors[key].value;
  });
}
function string(value, max) {
  if (typeof value !== 'string' || value.length > max || !value.trim() || /[\u0000-\u001f\u007f]/u.test(value) || /[\ud800-\udfff]/u.test(value)) fail('invalid-string');
  return value;
}
function integer(value, max) { if (!Number.isSafeInteger(value) || value < 1 || value > max) fail('invalid-limit'); return value; }
function freeze(value) { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; }
function digest(value) { return createHash('sha256').update(canonicalInput(value), 'utf8').digest('hex'); }

export function normalizeAF3Capabilities(value) {
  const top = record(value, ['schema', 'provider', 'model', 'modelVersionStatus', 'adapterVersion', 'input', 'entities', 'limits', 'cancellation', 'declaration']);
  if (top.schema !== SCHEMA || top.adapterVersion !== 'biolens-af3-http-jobs/1') fail('unsupported-schema');
  const provider = record(top.provider, ['id', 'name']);
  const model = record(top.model, ['name', 'version']);
  const input = record(top.input, ['dialect', 'versions']);
  const versions = list(input.versions, 1);
  if (input.dialect !== 'alphafold3' || versions[0] !== 1) fail('unsupported-input-version');
  const entities = list(top.entities, 3);
  if (entities.some(type => !TYPES.includes(type)) || new Set(entities).size !== entities.length) fail('invalid-entities');
  if (!['declared', 'unknown'].includes(top.modelVersionStatus) || (top.modelVersionStatus === 'unknown' ? model.version !== null : model.version === null)) fail('inconsistent-model-version');
  const limits = record(top.limits, ['maxChains', 'maxTotalResidues', 'maxResiduesPerChain']);
  const total = integer(limits.maxTotalResidues, 100000);
  const perChain = record(limits.maxResiduesPerChain, entities);
  const cancellation = record(top.cancellation, ['supported']);
  if (typeof cancellation.supported !== 'boolean') fail('invalid-cancellation');
  const declaration = record(top.declaration, ['source', 'reviewedAt', 'accessAndLicense']);
  if (typeof declaration.reviewedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(declaration.reviewedAt) || !Number.isFinite(Date.parse(declaration.reviewedAt)) || new Date(declaration.reviewedAt).toISOString() !== declaration.reviewedAt) fail('invalid-review-time');
  if (!['operator-confirmed', 'unverified'].includes(declaration.accessAndLicense)) fail('invalid-attestation');
  const normalized = {
    schema: SCHEMA,
    provider: { id: string(provider.id, 128), name: string(provider.name, 200) },
    model: { name: string(model.name, 200), version: model.version === null ? null : string(model.version, 200) },
    modelVersionStatus: top.modelVersionStatus, adapterVersion: top.adapterVersion,
    input: { dialect: 'alphafold3', versions: [1] }, entities: [...entities],
    limits: { maxChains: integer(limits.maxChains, 26), maxTotalResidues: total, maxResiduesPerChain: Object.fromEntries(entities.map(type => [type, integer(perChain[type], total)])) },
    cancellation: { supported: cancellation.supported },
    declaration: { source: string(declaration.source, 2000), reviewedAt: declaration.reviewedAt, accessAndLicense: declaration.accessAndLicense },
  };
  if (Buffer.byteLength(canonicalInput(normalized), 'utf8') > AF3_CAPABILITIES_MAX_BYTES) fail('manifest-too-large');
  return freeze(normalized);
}

export function parseAF3Capabilities(text) {
  if (typeof text !== 'string') fail('manifest-text-required');
  if (Buffer.byteLength(text, 'utf8') > AF3_CAPABILITIES_MAX_BYTES) fail('manifest-too-large');
  let value;
  try { value = JSON.parse(text); } catch { fail('invalid-json'); }
  return normalizeAF3Capabilities(value);
}
export function af3CapabilityHash(manifest) { return digest(normalizeAF3Capabilities(manifest)); }
export function af3ProviderContract(providerIdentity, manifest) {
  if (typeof providerIdentity !== 'string' || providerIdentity.length !== 64 || !/^[a-f0-9]{64}$/.test(providerIdentity)) fail('invalid-provider-identity');
  const normalized = normalizeAF3Capabilities(manifest);
  const capabilityHash = digest(normalized);
  const submissionReady = normalized.declaration.accessAndLicense === 'operator-confirmed';
  return freeze({ schema: 'biolens-af3-provider-contract/1', providerIdentity, capabilityHash,
    providerContractHash: digest({ providerIdentity, capabilityHash }), manifest: normalized,
    submissionReady, capabilityStatus: submissionReady ? 'ready' : 'unverified' });
}

// Receives the native output of buildAlphaFold3, NOT raw FASTA/draft fields.
// Validates this narrow native dialect too, so malformed callers cannot use a
// count summary as proof that unsupported ligands/modifications were accepted.
export function validateAF3ProviderInput(nativeInput, manifest) {
  const capabilities = normalizeAF3Capabilities(manifest);
  if (capabilities.declaration.accessAndLicense !== 'operator-confirmed') fail('access-unverified');
  const input = record(nativeInput, ['name', 'modelSeeds', 'sequences', 'dialect', 'version']);
  if (input.dialect !== capabilities.input.dialect || !capabilities.input.versions.includes(input.version)) fail('unsupported-input-version');
  // Preserve the generic builder's name contract, not declaration-string policy.
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 120) fail('invalid-native-input');
  const seeds = list(input.modelSeeds, 1);
  if (!Number.isSafeInteger(seeds[0]) || seeds[0] < 0 || seeds[0] > 2147483647) fail('invalid-native-input');
  const chains = list(input.sequences, 26);
  if (chains.length > capabilities.limits.maxChains) fail('chain-limit');
  const ids = new Set(); const counts = { protein: 0, dna: 0, rna: 0 }; let residues = 0;
  for (const chain of chains) {
    if (!chain || typeof chain !== 'object') fail('invalid-native-input');
    const keys = Reflect.ownKeys(chain);
    if (keys.length !== 1 || !TYPES.includes(keys[0])) fail('unsupported-entity');
    const type = keys[0];
    if (!capabilities.entities.includes(type)) fail('unsupported-entity');
    const data = record(record(chain, [type])[type], ['id', 'sequence']);
    if (typeof data.id !== 'string' || !/^[A-Z]{1,4}$/.test(data.id) || /[^A-Z]/.test(data.id) || ids.has(data.id)) fail('invalid-native-input');
    ids.add(data.id);
    const invalidBase = { dna: /[^ACGT]/, rna: /[^ACGU]/, protein: /[^ACDEFGHIKLMNPQRSTVWYX]/ }[type];
    if (typeof data.sequence !== 'string' || !data.sequence.length || data.sequence.length > 100000 || invalidBase.test(data.sequence)) fail('invalid-native-input');
    if (data.sequence.length > capabilities.limits.maxResiduesPerChain[type]) fail('per-chain-limit');
    counts[type]++; residues += data.sequence.length;
  }
  if (residues > capabilities.limits.maxTotalResidues) fail('total-residue-limit');
  return freeze({ chains: chains.length, residues, entityChains: counts });
}
