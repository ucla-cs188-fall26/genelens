import crypto from 'node:crypto';
import {canonicalInput} from '../../../shared/analysis-run.js';

const digest=/^[a-f0-9]{64}(?![\s\S])/;
function reject(message,status=409){const error=new Error(message);error.status=status;throw error;}
function hash(value,status=400){
 try{const text=canonicalInput(value);if(typeof text!=='string')throw new Error();return crypto.createHash('sha256').update(text).digest('hex');}
 catch{reject('AlphaFold submission input is not a serializable exact input.',status);}
}
function object(value){return value!==null&&typeof value==='object'&&!Array.isArray(value);}

/** Select an immutable consent envelope BEFORE consulting current readiness.
 * This grants no execution authority: the existing reservation owner must still
 * check its exact hash, actor, action, provider and original request identity.
 * No configuration, provider request or saved-record mutation occurs here.
 */
export function selectAF3SubmissionEnvelope({workspace,userId,input,providerIdentity,providerContractHash,requestId}){
 if(!object(input))reject('AlphaFold input must be an object.',400);
 if(requestId!==undefined&&(typeof requestId!=='string'||!/^[A-Za-z0-9_-]{8,100}(?![\s\S])/.test(requestId)))reject('Invalid computation request identity.',400);
 const matches=requestId===undefined?[]:(workspace.computationRuns||[]).filter(run=>run.id===requestId);
 if(matches.length>1)reject('Original AlphaFold request identity is ambiguous; reconcile the recorded run.');
 const previous=matches[0];
 if(previous){
  if(previous.workspaceId!==workspace.id||previous.userId!==userId||previous.action!=='alphafold3'||previous.provider!=='configured-af3')reject('Request identity was already used for different ownership or computation.');
  const original=previous.input;
  if(!object(original)||!object(original.input)||typeof original.providerIdentity!=='string'||!digest.test(original.providerIdentity)||previous.inputHash!==hash(original,409))reject('Original AlphaFold consent envelope cannot be verified.');
  const keys=Object.keys(original).sort();
  const hasContract=Object.hasOwn(original,'providerContractHash');
  const expected=hasContract?['input','providerContractHash','providerIdentity']:['input','providerIdentity'];
  if(keys.length!==expected.length||keys.some((key,index)=>key!==expected[index]))reject('Original AlphaFold consent envelope has an unsupported format.');
  if(hash(input)!==hash(original.input,409))reject('Request identity was already used for different input.');
  if(hasContract){
   if(typeof original.providerContractHash!=='string'||!digest.test(original.providerContractHash)||providerIdentity!==original.providerIdentity||providerContractHash!==original.providerContractHash)reject('Original AlphaFold provider contract does not match this request.');
  }else{
   // An old client may omit identity fields on an ORIGINAL legacy retry. It
   // cannot use today's declaration to upgrade that old request's consent.
   if(providerContractHash!==undefined||providerIdentity!==undefined&&providerIdentity!==original.providerIdentity)reject('Legacy AlphaFold request must retain its original provider envelope.');
  }
  return {existing:true,envelope:structuredClone(original)};
 }
 if(typeof providerIdentity!=='string'||!digest.test(providerIdentity)||typeof providerContractHash!=='string'||!digest.test(providerContractHash))reject('Refresh AlphaFold provider capabilities and deliberately authorize the exact provider contract.');
 // Snapshot caller consent, not whatever backend happens to be configured now.
 const envelope={input:structuredClone(input),providerIdentity,providerContractHash};
 hash(envelope);
 return {existing:false,envelope};
}
