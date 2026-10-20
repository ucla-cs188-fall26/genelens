import { buildAlphaFold3 } from '../shared/alphafold.js';
import { normalizeAF3Capabilities, validateAF3ProviderInput } from './alphafold-provider-capabilities.js';
import { requireAF3ProviderDeclaration, requireUnchangedAF3ProviderDeclaration } from './alphafold-provider-readiness.js';

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

/** Local preparation for a NEW, explicitly authorized submission. No reservation,
 * dispatch, native-input hash change, or claim of provider/model verification.
 * capturedAtMs comes from the server clock, never from an operator manifest.
 */
export function prepareAF3ProviderSubmission(rawInput, readiness, expectedContract, capturedAtMs) {
  const captured = requireAF3ProviderDeclaration(readiness, expectedContract);
  if (!Number.isSafeInteger(capturedAtMs) || !Number.isFinite(new Date(capturedAtMs).getTime())) {
    const error = new Error('Provide a valid server capture timestamp.');
    error.status = 400;
    throw error;
  }
  let input;
  try {
    input = buildAlphaFold3(rawInput);
    validateAF3ProviderInput(input, captured.manifest);
  } catch (error) {
    // Only local scientific-input validation is a 400. Declaration readiness
    // and deliberate-consent refusals above retain their original 503/409.
    error.status = 400;
    throw error;
  }
  // The generic builder creates fresh native sequence objects. Normalization
  // also detaches the manifest; later caller/config mutation cannot rewrite it.
  const providerContract = {
    schema: captured.schema,
    providerIdentity: captured.providerIdentity,
    capabilityHash: captured.capabilityHash,
    providerContractHash: captured.providerContractHash,
    manifest: normalizeAF3Capabilities(captured.manifest),
    declaredAt: new Date(capturedAtMs).toISOString(),
  };
  return freeze({ input, providerContract });
}

/** Call after persistence awaits, immediately BEFORE HTTP dispatch. A refusal is
 * pre-dispatch only when the adapter has not sent anything yet. Do not use this
 * admission check for original-job polling or duplicate reconciliation.
 */
export function revalidateAF3ProviderSubmission(prepared, currentReadiness) {
  requireUnchangedAF3ProviderDeclaration(prepared?.providerContract, currentReadiness);
  return prepared; // Preserve original declaration time and immutable snapshot.
}

