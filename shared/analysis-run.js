import {applicationLineage} from './application-lineage.js';
import {captureRunCoordinateMap} from './run-coordinate-map.js';
import {verifiedPopulationSource} from './population-source.js';
import {declaredSourceVersion} from './local-layer-state.js';
export const RUN_STATES = ['queued','running','completed','failed','cancelled','unknown'];
/** Existing synchronous solvers may omit status. A supplied status must name a
 * known successful terminal result, not an unknown/pending/provider failure. */
export function successfulAnalysisOutput(output){
  return !!output&&output.feasible!==false&&(output.status==null||['optimal','feasible','completed','complete','ready','success','succeeded'].includes(String(output.status).toLowerCase()));
}
/** Current scene geometry requires confirmed successful completion, not merely
 * matching DNA. Preserve rejected/pending outputs in history, not active layers. */
export function eligibleAnalysisRecord(record,state){
  return !!record?.manifest && record.manifest.status==='completed' && successfulAnalysisOutput(record.result) && analysisCurrency(record.manifest,state)==='current';
}
export function canonicalInput(value){
  return JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
}
export async function inputHash(value){
  const bytes=new TextEncoder().encode(canonicalInput(value));
  const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(hash)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
export async function createAnalysisRun({module,input,state,workspaceId=null,ownership={},scope='sequence',modelVersion='BioLens 1.0.0',outputType='report',valueKind='predicted'}){
  const application=applicationLineage();
  const fieldOwnership=structuredClone(ownership);
  const inputs=structuredClone(input),source=scope==='sequence'?{assembly:state.genome,contig:state.chrom,start0:state.start,end0:state.start+state.sequence.length,revision:state.sequenceRevision?.id||null,coordinateDomain:state.sequenceRevision||state.genome==='custom'?'project':'reference',sequence:state.sequence,release:declaredSourceVersion(state)??'not supplied'}:null;
  const [contentHash,sequenceHash]=await Promise.all([inputHash(inputs),source?inputHash(source.sequence):null]);
  return freeze({schemaVersion:2,id:globalThis.crypto.randomUUID(),module,workspaceId,fieldOwnership,trigger:'explicit-user-action',status:'running',createdAt:new Date().toISOString(),scope,
    inputs,inputHash:contentHash,source:source?{...source,sequenceHash,coordinateMap:captureRunCoordinateMap(state)}:null,modelVersion,application,
    samples:structuredClone(inputs.samples||inputs.individuals?.map(person=>person.id)||[]),
    randomSeed:inputs.seed??inputs.config?.seed??null,objective:inputs.objective||'Module-defined objective; see immutable configuration and result assumptions',
    units:inputs.units||'Module-specific; see result',constraints:structuredClone(inputs.constraints||inputs.config||{}),
    outputType,valueKind,limitations:['A predicted or simulated result is not measured biological efficacy.']});
}
export function finishAnalysisRun(run,status='completed',details={}){
  if(!RUN_STATES.includes(status))throw new Error('Unknown analysis execution state.');
  return freeze({...structuredClone(run),...structuredClone(details),status,finishedAt:['completed','failed','cancelled'].includes(status)?new Date().toISOString():null});
}
export function analysisExecutionStatus(output) {
  const status=String(output?.manifest?.status??output?.executionState??output?.status??'completed').toLowerCase();
  if(['complete','completed','ready','success','succeeded','optimal','feasible'].includes(status))return 'completed';
  if(['failed','failure','error','interrupted'].includes(status))return 'failed';
  if(['cancelled','canceled'].includes(status))return 'cancelled';
  if(['queued','reserved','pending'].includes(status))return 'queued';
  if(['running','submitted','submitting'].includes(status))return 'running';
  return 'unknown';
}
export function unresolvedRunBlocksSubmission(run,input) {
  return !!run&&['unknown','queued','running'].includes(run.status)&&canonicalInput(run.inputs)===canonicalInput(input);
}
/** Find the original outstanding request after reload, without submitting work. */
export async function findOutstandingAnalysis({workspaceId,action,provider,module,input,readSummaries,readRun}) {
  const hash=await inputHash({kind:module,input});
  const response=await readSummaries();
  if(!Array.isArray(response?.runs))throw new Error('Cannot verify existing computation identities. No new computation was submitted.');
  const matches=response.runs.filter(record=>record.workspaceId===workspaceId&&record.action===action&&record.provider===provider&&record.inputHash===hash&&['reserved','queued','running','submitted','submitting','unknown'].includes(record.status));
  if(!matches.length)return null;
  const record=await readRun(matches[0].id);
  if(record?.id!==matches[0].id||record.workspaceId!==workspaceId||record.action!==action||record.provider!==provider||record.input?.kind!==module||canonicalInput(record.input.input)!==canonicalInput(input))throw new Error('Existing computation identity could not be verified. No new computation was submitted.');
  return restoreComputationManifest(record);
}
/** Reconcile only the original identity; this function never submits execution. */
export async function reconcileAnalysisFailure({run,error,dispatched,action,readRun}) {
  if(!run)return null;
  if(!dispatched)return finishAnalysisRun(run,'failed',{error:error.message,submission:'not-dispatched'});
  if(run.workspaceId&&readRun)try{
    const record=await readRun(run.id);
    if(record?.id===run.id&&record.workspaceId===run.workspaceId&&record.action===action&&record.input?.kind===run.module&&canonicalInput(record.input.input)===canonicalInput(run.inputs)){
      const restored=await restoreComputationManifest(record);
      return freeze({...restored,reconciliation:'durable-ledger'});
    }
  }catch{/* No proof of execution failure from a missing/unavailable ledger. */}
  // A proxy's status (including 409/503) is not execution evidence. Without
  // authenticated matching ledger data, preserve uncertainty for this identity.
  return finishAnalysisRun(run,'unknown',{error:error.message,reconciliation:'ledger-unavailable',submission:'outcome-unconfirmed'});
}
/** The requesting browser may have been built before the execution server. */
export function finishRemoteAnalysisRun(run,status,output,details={}){
  const producer=structuredClone(output?.executionApplication??{name:'BioLens',status:'unknown-execution-runtime',revision:null,sourceTreeSha256:null});
  return finishAnalysisRun(run,status,{...details,output,requesterApplication:structuredClone(run.requesterApplication??run.application),application:producer,executionApplication:producer});
}
export function analysisCurrency(run,state,input){
  if(!run)return 'incompatible';
  if(input!==undefined&&canonicalInput(input)!==canonicalInput(run.inputs))return 'stale';
  if(run.scope!=='sequence')return 'current';
  if(!run.source||run.source.assembly!==state.genome||run.source.contig!==state.chrom)return 'incompatible';
  if(!sourceReleaseMatches(run.source,state))return 'stale';
  return run.source.start0===state.start&&run.source.sequence===state.sequence&&(!run.source.revision||run.source.revision===state.sequenceRevision?.id)?'current':'stale';
}
export function sourceReleaseMatches(source,state){
  return source?.release==null||source.release==='not supplied'||source.release===declaredSourceVersion(state||{});
}
export function genomicRunTarget(run,start0,end0,strand='.'){
  if(run?.scope!=='sequence'||!Number.isSafeInteger(start0)||!Number.isSafeInteger(end0)||start0<run.source.start0||end0<start0||end0>run.source.end0)return null;
  return {assembly:run.source.assembly,contig:run.source.contig,revision:run.source.revision,coordinateDomain:run.source.coordinateDomain,kind:start0===end0?'boundary':'interval',start0,end0,strand,runId:run.id};
}
export async function restoreComputationManifest(record){
  const module=record.input?.kind||record.action,input=record.input?.input||record.input;
  const synthetic=module==='population-crispr'&&input?.provenance?.kind==='synthetic-example';
  const sequence=!synthetic&&(module!=='population-crispr'||verifiedPopulationSource(input,record.context))&&typeof record.context?.sequence==='string'&&typeof record.context.genome==='string'&&typeof record.context.chrom==='string'&&Number.isSafeInteger(record.context.start)&&['motif','codon','crispr','minimal-guides','multiplex-crispr','population-crispr','primer','multiplex-pcr'].includes(module);
  const manifest=await createAnalysisRun({module,input,state:record.context,workspaceId:record.workspaceId,scope:sequence?'sequence':'scenario',valueKind:synthetic||record.action==='research'?'simulated':'predicted'});
  const status=record.status==null?'unknown':analysisExecutionStatus({status:record.status}),terminal=['completed','failed','cancelled'].includes(status);
  const iso=value=>value!=null&&Number.isFinite(new Date(value).getTime())?new Date(value).toISOString():null;
  // Restoring stored output is not a new completion. Unknown historical times
  // stay unknown instead of using this browser's current wall clock.
  return freeze({...manifest,id:record.id,status,createdAt:iso(record.createdAt),finishedAt:terminal?iso(record.finishedAt??record.updatedAt):null,output:structuredClone(record.output),trigger:record.trigger,error:record.error||null,persistenceError:structuredClone(record.persistenceError??null),application:structuredClone(record.application??{name:'BioLens',status:'unknown-legacy-run',revision:null,sourceTreeSha256:null}),executionApplication:structuredClone(record.output?.executionApplication??record.application??{name:'BioLens',status:'unknown-legacy-run',revision:null,sourceTreeSha256:null}),requesterApplication:structuredClone(record.requesterApplication??null)});
}
