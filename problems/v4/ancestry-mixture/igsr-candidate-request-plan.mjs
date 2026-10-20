// INERT metadata request-plan author. No fetch, filesystem, environment reads,
// genotype access, alias traversal, or scientific/intake execution authority.
import {createHash} from 'node:crypto';

function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
function reject(code){throw new Error(`IGSR candidate request plan: ${code}`);}
export const IGSR_CANDIDATE_METADATA_PIN=freeze({
  path:'D:/BioLens-Verification-Archive/gnomad-sample-metadata-nested-v1/interpretation.json',
  bytes:68627,sha256:'7b4100134da7e846bfd342f81e0567574acfa20293fb860c70dbc9cb402e5204',
  schema:'biolens-local-metadata-interpretation/1',
});
// Literal candidateRows source IDs and labels, NOT inferred canonical donors.
// In particular G06/G07 are not replaced with HGDP01012/HGDP00855.
const groups={
  Colombian:['HGDP00703','HGDP00704','HGDP00708','HGDP00710','HGDP00970','LP6005441-DNA_A04','LP6005441-DNA_B04'],
  Surui:['HGDP00832','HGDP00837','HGDP00838','HGDP00843','HGDP00845','HGDP00849','LP6005441-DNA_A12','LP6005441-DNA_B12'],
  Maya:['HGDP00854','HGDP00856','HGDP00858','HGDP00859','HGDP00860','HGDP00861','HGDP00862','HGDP00863','HGDP00864','HGDP00865','HGDP00868','HGDP00869','HGDP00870','HGDP00871','HGDP00872','HGDP00873','HGDP00875','HGDP00876','HGDP00877','LP6005441-DNA_G07','LP6005441-DNA_H07'],
  Karitiana:['HGDP00995','HGDP00999','HGDP01001','HGDP01006','HGDP01009','HGDP01010','HGDP01013','HGDP01014','HGDP01019','LP6005441-DNA_G06','LP6005441-DNA_H06','SS6004476'],
  Pima:['HGDP01037','HGDP01041','HGDP01043','HGDP01050','HGDP01051','HGDP01053','HGDP01055','HGDP01056','HGDP01057','HGDP01058','HGDP01059','HGDP01060','LP6005441-DNA_E10','LP6005441-DNA_F10'],
};
export const IGSR_EXACT_CANDIDATES=freeze(Object.entries(groups).flatMap(([population,ids])=>ids.map(sourceSampleId=>({sourceSampleId,project:'HGDP',population,geneticRegion:'AMR'}))).sort((a,b)=>a.sourceSampleId<b.sourceSampleId?-1:a.sourceSampleId>b.sourceSampleId?1:0));
export const IGSR_CANDIDATE_REQUEST_LIMITS=freeze({maxRequests:62,concurrency:1,maxResponseBytes:65536,maxAggregateResponseBytes:4063232,perRequestSoftDeadlineMs:20000,batchSoftDeadlineMs:300000,maxRetries:0,redirect:'error',followAliases:false,hardKernelDeadline:false,cancellationCompletionCertified:false});

/** Membership proof only, NOT source-byte proof or donor eligibility. Exported
 * so generated fixtures can exercise the exact production membership gate
 * without pretending to manufacture the preimage of a retained SHA256 pin.
 * Source flags (including related/highQuality) never filter this inventory.
 */
export function validateIGSRCandidateRows(rows){
  if(!Array.isArray(rows)||rows.length!==62)reject('candidate-count');
  const expected=new Map(IGSR_EXACT_CANDIDATES.map(row=>[row.sourceSampleId,row]));
  const seen=new Set();
  for(const row of rows){
    if(!row||typeof row!=='object'||Array.isArray(row))reject('candidate-row');
    const frozen=expected.get(row.sourceSampleId);
    if(!frozen||seen.has(row.sourceSampleId))reject('candidate-membership');
    for(const key of ['project','population','geneticRegion'])if(row[key]!==frozen[key])reject('candidate-label');
    seen.add(row.sourceSampleId);
  }
  return IGSR_EXACT_CANDIDATES;
}

/** Author an inert prospective plan ONLY from original retained metadata bytes.
 * A valid plan still grants NO network/reader/run authority. A future separately
 * reviewed transport must retain every request outcome/raw body, including
 * missing/ambiguous literal IDs, without alias-following or eligibility claims.
 */
export function planIGSRCandidateRequests(rawBytes){
  if(!(rawBytes instanceof Uint8Array)||rawBytes.byteLength!==IGSR_CANDIDATE_METADATA_PIN.bytes)reject('metadata-bytes');
  // Copy before parsing so caller mutation cannot change the verified bytes.
  const retained=Uint8Array.from(rawBytes);
  if(createHash('sha256').update(retained).digest('hex')!==IGSR_CANDIDATE_METADATA_PIN.sha256)reject('metadata-sha256');
  let metadata;
  try{metadata=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(retained));}catch{reject('metadata-json');}
  if(metadata?.schema!==IGSR_CANDIDATE_METADATA_PIN.schema)reject('metadata-schema');
  validateIGSRCandidateRows(metadata.candidateRows);
  return describeIGSRCandidateRequests();
}

/** Static prospective contents only: calling this does NOT verify metadata
 * bytes. Actual root plan authoring uses planIGSRCandidateRequests(rawBytes). */
export function describeIGSRCandidateRequests(){
  const rows=IGSR_EXACT_CANDIDATES;
  return freeze({
    schema:'biolens-igsr-exact-candidate-request-plan/1',status:'PROPOSAL_NO_EXECUTION_AUTHORITY',
    metadataPin:{...IGSR_CANDIDATE_METADATA_PIN},membershipDerivation:"candidateRows: project === 'HGDP' and original declaredNativeSourceLabels membership; no quality or relationship filtering",
    limits:{...IGSR_CANDIDATE_REQUEST_LIMITS},
    requests:rows.map(row=>({...row,method:'GET',url:'https://www.internationalgenome.org/api/beta/sample/'+encodeURIComponent(row.sourceSampleId)})),
    outcomeRetention:{rawBodies:true,completeAndIncompleteBodies:true,statusAndFinalURL:true,selectedHeaders:true,retrievalTimes:true,sha256:true,unresolvedFailures:true,automaticRetries:false,followReturnedAliases:false},
    clockMeaning:'Soft JavaScript elapsed-time admission/deadline budget only; neither hard kernel completion nor cancellation certification. Stop admitting requests at the batch deadline and retain incomplete inventory.',
    scientificAcceptance:false,eligibilityAssessed:false,rightsAssessed:false,independenceAssessed:false,actualEntryGO:false,
  });
}

/** Exact content validation, NOT cryptographic proof of object origin or a
 * substitute for root's independent original metadata-byte plan authoring.
 * Copy only trusted template data after checking every own data descriptor. */
export function validateIGSRCandidateRequestPlan(plan){
  const expected=describeIGSRCandidateRequests();
  function compare(value,template){
    if(!template||typeof template!=='object'){if(value!==template)reject('plan-content');return;}
    if(!value||typeof value!=='object'||Array.isArray(value)!==Array.isArray(template))reject('plan-shape');
    if(![Object.prototype,Array.prototype,null].includes(Object.getPrototypeOf(value)))reject('plan-shape');
    const actual=Object.getOwnPropertyDescriptors(value),wanted=Object.getOwnPropertyDescriptors(template),keys=Reflect.ownKeys(wanted);
    if(Reflect.ownKeys(actual).length!==keys.length||Reflect.ownKeys(actual).some(key=>!keys.includes(key)))reject('plan-shape');
    for(const key of keys){if(!Object.hasOwn(actual[key],'value')||actual[key].enumerable!==wanted[key].enumerable)reject('plan-accessor');compare(actual[key].value,wanted[key].value);}
  }
  compare(plan,expected);
  return expected; // Fresh detached frozen snapshot before any batch await.
}
