import crypto from "node:crypto";
import {markPreDispatchRejection} from './execution-rejection.js';
import { jobInputHash } from './job-history.js';
import {observeProviderReplay} from './provider-replay.js';
import {readAF3ProviderDeclaration} from './alphafold-provider-readiness.js';
import {prepareAF3ProviderSubmission,revalidateAF3ProviderSubmission} from './alphafold-submission-preparation.js';

const cache = new Map();
const terminal = new Set(["completed", "failed", "cancelled"]);
const statuses = new Set(["queued", "running", ...terminal]);
function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}
function endpoint() {
  if (!process.env.BIOLENS_AF3_URL) return null;
  let url;
  try { url = new URL(process.env.BIOLENS_AF3_URL); } catch { fail("Invalid server AlphaFold3 endpoint configuration.", 503); }
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))))
    fail("AlphaFold3 endpoint must use HTTPS, or HTTP on localhost, without URL credentials or query parameters.", 503);
  return url.href.replace(/\/$/, "");
}
export function alphaFoldConfig() {
  const base=endpoint();
  const providerIdentity=base ? crypto.createHash('sha256').update(base).digest('hex') : null;
  const declaration=readAF3ProviderDeclaration({providerIdentity,capabilitiesText:process.env.BIOLENS_AF3_CAPABILITIES});
  return { configured: Boolean(base), providerIdentity, ...declaration, cancellationSupported:declaration.manifest?.cancellation.supported===true, legacyCancellationSupported:process.env.BIOLENS_AF3_CANCEL_SUPPORTED==='true', cancellationContract:'POST /jobs/{original-provider-id}/cancel; response uses normal job status', adapter: "alphafold3-job-adapter", consentRequired: true, database: "AlphaFold Protein Structure Database", pollIntervalMs: 5000 };
}
async function jsonRequest(url, options = {}, fetcher = fetch) {
  let response;
  try {
    response = await fetcher(url, { ...options, redirect: "error", signal: AbortSignal.timeout(15000) });
  } catch { fail("AlphaFold service could not be reached within 15 seconds.", 502); }
  if (!response.ok) fail(`AlphaFold service returned HTTP ${response.status}.`, response.status === 404 ? 404 : 502);
  if (Number(response.headers.get("content-length")) > 2_000_000) fail("AlphaFold service response is too large.", 502);
  const reader = response.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2_000_000) { await reader.cancel(); fail("AlphaFold service response is too large.", 502); }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    if (error.status) throw error;
    fail("AlphaFold service returned invalid or incomplete JSON.", 502);
  }
}
export async function lookupAlphaFold(accession, fetcher = fetch) {
  const id = String(accession || "").toUpperCase();
  if (!/^(?:[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9](?:[A-Z][A-Z0-9]{2}[0-9]){1,2})(?:-[1-9][0-9]{0,2})?$/.test(id))
    fail("Enter a valid UniProt accession, such as P04637. DNA sequences cannot be searched in the protein database.");
  const cached = cache.get(id);
  if (cached && Date.now() - cached.time < 300000) return cached.result;
  const result = await jsonRequest("https://alphafold.ebi.ac.uk/api/prediction/" + encodeURIComponent(id), { headers: { Accept: "application/json", "User-Agent": "BioLens/1.0" } }, fetcher);
  if (!Array.isArray(result)) fail("AlphaFold database returned an unexpected response.", 502);
  if (cache.size >= 200) cache.delete(cache.keys().next().value);
  cache.set(id, { time: Date.now(), result });
  return result;
}
function adapterHeaders() {
  return { "Content-Type": "application/json", ...(process.env.BIOLENS_AF3_TOKEN ? { Authorization: "Bearer " + process.env.BIOLENS_AF3_TOKEN } : {}) };
}
function adapterStatus(result) {
  if (!result || !statuses.has(result.status)) fail("AlphaFold3 adapter returned an unsupported job status.", 502);
  return result.status;
}
export async function submitAlphaFoldJob(workspace, body, userId, persist, fetcher = fetch) {
  let base,input,job,prepared;
  try {
  if (body?.consent !== true) fail("Explicit consent is required before sending sequences to the configured AlphaFold3 backend.");
  base = endpoint();
  if (!base) fail("No AlphaFold3 backend is configured. Export an input JSON instead.", 503);
  prepared=prepareAF3ProviderSubmission(body.input,alphaFoldConfig(),{providerIdentity:body.providerIdentity,providerContractHash:body.providerContractHash},Date.now());
  input=prepared.input;
  workspace.alphafoldJobs ||= [];
  if (workspace.alphafoldJobs.filter(job => !terminal.has(job.status)).length >= 5)
    fail("Five AlphaFold3 jobs are already active in this workspace.", 429);
  if (workspace.alphafoldJobs.length >= 200) fail("This workspace has reached its 200-job history limit. Export inputs or use a new workspace.", 409);
  job = { id: crypto.randomUUID(), status: "submitting", userId, input, providerContract:prepared.providerContract, backendKey: crypto.createHash("sha256").update(base).digest("hex"), createdAt: Date.now(), updatedAt: Date.now() };
  job.inputHash=jobInputHash(input); observeProviderReplay(workspace,job,{source:'submission-reservation'});
  workspace.alphafoldJobs.push(job);
  await persist();
  revalidateAF3ProviderSubmission(prepared,alphaFoldConfig());
  } catch(error) {
    if(job){job.status='failed';job.error=error.message;job.submissionState='not-dispatched';observeProviderReplay(workspace,job,{source:'pre-dispatch-rejection'});}
    throw markPreDispatchRejection(error);
  }
  // No network request is inside the trusted pre-dispatch boundary above.
  try {
    const result = await jsonRequest(base + "/jobs", { method: "POST", headers: adapterHeaders(), body: JSON.stringify({ input }) }, fetcher);
    if (!result || typeof result.id !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(result.id)) fail("AlphaFold3 adapter returned an invalid job identifier.", 502);
    job.status = adapterStatus(result);
    job.remoteId = result.id;
    job.results = result.results ?? null;
  } catch (error) {
    // A timeout can occur after the remote service accepted a job; never automatically resubmit.
    job.status = "failed";
    job.error = error.message + " Submission may have reached the backend; check it before retrying.";
  }
  job.updatedAt = Date.now();
  observeProviderReplay(workspace,job,{source:'submission-response'});
  await persist();
  return job;
}
const polling = new Map();
const cancelling = new Map();
export async function cancelAlphaFoldJob(workspace,id,persist,fetcher=fetch) {
  const job=workspace.alphafoldJobs?.find(item=>item.id===id);
  if(!job)fail('AlphaFold3 job not found.',404);
  if(terminal.has(job.status))return job;
  const key=workspace.id+':'+id;
  if(cancelling.has(key))return cancelling.get(key);
  if(job.cancellation?.status==='requested'||job.cancellation?.status==='unknown')return job;
  const supportsCancellation=()=>job.providerContract
    ? job.providerContract.manifest?.cancellation.supported===true && alphaFoldConfig().manifest?.cancellation.supported===true
    : process.env.BIOLENS_AF3_CANCEL_SUPPORTED==='true';
  if(!supportsCancellation())fail('This adapter has not declared cancellation support. Stop refreshing does not cancel a provider job.',409);
  const base=endpoint();
  if(!base||job.backendKey!==crypto.createHash('sha256').update(base).digest('hex'))fail('Restore the original AlphaFold3 backend before cancelling this job.',409);
  if(!job.remoteId||!/^[A-Za-z0-9_-]{1,200}$/.test(job.remoteId))fail('Original provider job identity is unavailable; reconcile it before cancelling.',409);
  const operation=(async()=>{
    job.cancellation={status:'requested',requestedAt:Date.now()};observeProviderReplay(workspace,job,{source:'cancellation-requested'});
    try{await persist();}catch(error){job.cancellation={status:'not-dispatched',error:error.message};observeProviderReplay(workspace,job,{source:'cancellation-persistence-error'});throw error;}
    try{
      if(!supportsCancellation())fail('Cancellation support changed before dispatch; no cancellation was sent.',409);
      const currentBase=endpoint();
      if(!currentBase||currentBase!==base)fail('Restore the original AlphaFold3 backend before cancelling this job.',409);
    }catch(error){
      job.cancellation={status:'not-dispatched',error:error.message};
      observeProviderReplay(workspace,job,{source:'cancellation-pre-dispatch-rejection'});
      try{await persist();}catch(persistenceError){
        // No HTTP was sent, but disk may still say requested. Keep that
        // uncertainty explicit without replacing the original refusal.
        job.cancellation.persistenceError={status:'unconfirmed',message:persistenceError.message,at:Date.now()};
      }
      throw error;
    }
    try {
      const result=await jsonRequest(base+'/jobs/'+encodeURIComponent(job.remoteId)+'/cancel',{method:'POST',headers:adapterHeaders(),body:'{}'},fetcher);
      if(result?.id&&result.id!==job.remoteId)fail('Cancellation response refers to a different provider job.',502);
      const status=adapterStatus(result);
      if(!terminal.has(job.status))job.status=status; // A completed poll wins a late cancellation acknowledgement.
      job.cancellation={...job.cancellation,status:job.status==='cancelled'?'confirmed':terminal.has(job.status)?'not-cancelled':'requested',observedAt:Date.now()};
    } catch(error) {job.cancellation={...job.cancellation,status:'unknown',error:error.message,observedAt:Date.now()};}
    observeProviderReplay(workspace,job,{source:'cancellation-response'});await persist();return job;
  })();
  cancelling.set(key,operation);try{return await operation;}finally{cancelling.delete(key);}
}
export async function pollAlphaFoldJob(workspace, id, persist, fetcher = fetch) {
  const job = workspace.alphafoldJobs?.find(item => item.id === id);
  if (!job) fail("AlphaFold3 job not found.", 404);
  if (terminal.has(job.status) || !job.remoteId || Date.now() - (job.lastPolledAt || 0) < 5000) return job;
  const key = workspace.id + ":" + id;
  if (polling.has(key)) return polling.get(key);
  const request = (async () => {
    const base = endpoint();
    if (!base) fail("No AlphaFold3 backend is configured.", 503);
    if (job.backendKey !== crypto.createHash("sha256").update(base).digest("hex"))
      fail("This job belongs to a different AlphaFold3 backend. Restore the original server configuration to poll it.", 409);
    try {
      const remoteId=job.remoteId;
      const result = await jsonRequest(base + "/jobs/" + encodeURIComponent(remoteId), { headers: adapterHeaders() }, fetcher);
      if(result?.id!==undefined&&(typeof result.id!=='string'||result.id!==remoteId))fail('AlphaFold poll response does not match the original remote job.',502);
      const observedStatus=adapterStatus(result);
      if(!terminal.has(job.status))job.status=observedStatus;
      if(job.cancellation&&terminal.has(job.status))job.cancellation={...job.cancellation,status:job.status==='cancelled'?'confirmed':'not-cancelled',observedAt:Date.now()};
      job.results = result.results ?? null;
      job.error = job.status === "failed" ? "The AlphaFold3 backend reported a failed job. Check its logs." : null;
      job.pollError = null;
    } catch(error) { job.pollError=error.message; throw error; }
    finally {
      job.lastPolledAt = job.updatedAt = Date.now();
      observeProviderReplay(workspace,job,{source:job.pollError?'provider-poll-error-last-known-status':'provider-poll'});
      await persist();
    }
    return job;
  })();
  polling.set(key, request);
  try { return await request; } finally { polling.delete(key); }
}
