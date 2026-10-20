import { createHash } from 'node:crypto';
import { canonicalInput } from '../shared/analysis-run.js';
import { normalizeAF3Capabilities, AF3CapabilityError } from '../shared/alphafold-provider-capabilities.js';
export { AF3_CAPABILITIES_MAX_BYTES, AF3CapabilityError, normalizeAF3Capabilities, parseAF3Capabilities, validateAF3ProviderInput } from '../shared/alphafold-provider-capabilities.js';
function fail(code) { throw new AF3CapabilityError(code); }
function freeze(value) { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; }
function digest(value) { return createHash('sha256').update(canonicalInput(value), 'utf8').digest('hex'); }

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

