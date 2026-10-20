import {parseAF3Capabilities,af3CapabilityHash,af3ProviderContract,AF3CapabilityError} from './alphafold-provider-capabilities.js';

function freeze(value){return Object.freeze(value);}
function refusal(message,status){const error=new Error(message);error.status=status;throw error;}

/** Pure configuration adapter. Errors qualify NEW submission readiness without
 * disabling config inspection, portable exports or original-job reconciliation.
 * This takes only an endpoint hash and declaration text, never a token or URL.
 */
export function readAF3ProviderDeclaration({providerIdentity=null,capabilitiesText}={}){
 const empty={submissionReady:false,capabilityStatus:'missing',capabilityHash:null,providerContractHash:null,manifest:null,providerContract:null};
 if(capabilitiesText===undefined||capabilitiesText===null||capabilitiesText==='')return freeze({...empty,reason:'Configure BIOLENS_AF3_CAPABILITIES before submitting a new prediction. Preparation, export and original-job tracking remain available.'});
 let manifest;
 try{
  manifest=parseAF3Capabilities(capabilitiesText);
  if(providerIdentity===null)return freeze({...empty,capabilityStatus:manifest.declaration.accessAndLicense==='operator-confirmed'?'ready':'unverified',capabilityHash:af3CapabilityHash(manifest),manifest,reason:'No AlphaFold3 backend is configured. Input preparation and export remain available.'});
  const contract=af3ProviderContract(providerIdentity,manifest);
  return freeze({submissionReady:contract.submissionReady,capabilityStatus:contract.capabilityStatus,capabilityHash:contract.capabilityHash,providerContractHash:contract.providerContractHash,manifest:contract.manifest,providerContract:contract,reason:contract.submissionReady?null:'The operator has not confirmed provider access and license terms. New predictions are disabled; original jobs remain available.'});
 }catch(error){
  // Never echo operator text, endpoint configuration or unknown exception prose.
  const code=error instanceof AF3CapabilityError?error.code:'invalid-declaration';
  return freeze({...empty,capabilityStatus:'invalid',reason:`AlphaFold provider declaration is invalid (${code}). Correct BIOLENS_AF3_CAPABILITIES; preparation, export and original-job tracking remain available.`});
 }
}

/** New-submission admission only; do not call this on an original duplicate,
 * provider GET or cancellation merely because the manifest changed later.
 */
export function requireAF3ProviderDeclaration(state,expected={}){
 if(!state?.submissionReady||!state.providerContract)refusal(state?.reason||'AlphaFold provider capabilities are not ready for a new prediction.',503);
 const {providerIdentity,providerContractHash}=expected??{};
 const contract=state.providerContract;
 if(typeof providerIdentity!=='string'||typeof providerContractHash!=='string'||providerIdentity!==contract.providerIdentity||providerContractHash!==contract.providerContractHash)refusal('AlphaFold provider capabilities changed or were not explicitly authorized. Refresh the declaration and review this submission; no prediction was dispatched.',409);
 return contract;
}

/** Recheck after durable awaits and before calling the provider. A mismatch is
 * a confirmed local refusal only if the caller has not dispatched any HTTP yet.
 * Mark it through the existing private pre-dispatch boundary in the adapter.
 */
export function requireUnchangedAF3ProviderDeclaration(captured,currentState){
 if(!captured||typeof captured.providerIdentity!=='string'||typeof captured.providerContractHash!=='string')refusal('Original AlphaFold provider contract is unavailable; no prediction was dispatched.',409);
 return requireAF3ProviderDeclaration(currentState,captured);
}

