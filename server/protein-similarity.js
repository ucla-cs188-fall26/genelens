import crypto from "node:crypto";
import {markPreDispatchRejection} from './execution-rejection.js';
import { jobInputHash } from './job-history.js';
import {observeProviderReplay} from './provider-replay.js';
import { normalizeSequence } from "../shared/alphafold.js";
import {parseGappedProteinHsps} from '../shared/protein-alignment.js';

const base = "https://www.ebi.ac.uk/Tools/services/rest/ncbiblast";
const terminal = new Set(["completed", "failed"]);
const polling = new Map();
const submissionTimes = [];
function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}
async function request(path, options = {}, fetcher = fetch) {
  let response;
  try { response = await fetcher(base + path, { ...options, redirect: "error", signal: AbortSignal.timeout(15000) }); }
  catch { fail("EMBL-EBI protein search could not be reached within 15 seconds.", 502); }
  if (!response.ok) fail(`EMBL-EBI protein search returned HTTP ${response.status}.`, 502);
  if (Number(response.headers.get("content-length")) > 2_000_000) fail("Protein search response is too large.", 502);
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2_000_000) { await reader.cancel(); fail("Protein search response is too large.", 502); }
      chunks.push(value);
    }
  } catch (error) { if (error.status) throw error; fail("Protein search returned an incomplete response.", 502); }
  return Buffer.concat(chunks).toString("utf8").trim();
}

// Parse first-HSP statistics only. Retain the plain-text report for review;
// absence of a recognizable hit is not silently treated as a biological no-hit.
export function parseProteinHits(output) {
  const hits = [];
  const seen = new Set();
  const accessionPattern = /(?:[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9](?:[A-Z][A-Z0-9]{2}[0-9]){1,2})(?:-[1-9][0-9]{0,2})?/;
  for (const block of output.split(/\n(?=>)/)) {
    if (!block.startsWith(">")) continue;
    const title = block.slice(1).split(/\r?\n/)[0];
    const match = title.match(new RegExp(`(?:sp|tr)[|:](${accessionPattern.source})(?:[|\\s]|$)`));
    if (!match || seen.has(match[1])) continue;
    seen.add(match[1]);
    const identity = block.match(/Identities\s*=\s*(\d+)\/(\d+)\s*\(([^)]+)%\)/i);
    const expect = block.match(/Expect(?:\(\d+\))?\s*=\s*([\deE.+-]+)/i);
    const score = block.match(/Score\s*=\s*([\d.]+)\s*bits/i);
    const evalue = expect ? Number(expect[1].replace(/^e/i, "1e")) : null;
    hits.push({ accession: match[1], description: title.slice(0, 500),
      identityPercent: identity ? Number(identity[3]) : null,
      alignmentLength: identity ? Number(identity[2]) : null,
      evalue: Number.isFinite(evalue) ? evalue : null,
      bitScore: score ? Number(score[1]) : null,
      statisticsScope: "first alignment segment (HSP), not whole-query identity",alignments:parseGappedProteinHsps(block),alignmentsTruncated:(block.match(/\bScore\s*=/g)||[]).length>100 });
    if (hits.length === 25) break;
  }
  return { hits, noHits: /No hits found/i.test(output),
    parsingWarning: hits.length || /No hits found/i.test(output) ? null : "No recognizable UniProt hit sections were parsed. Review the plain-text BLAST report; this is not a confirmed no-hit result." };
}

export async function submitProteinSearch(workspace, body, userId, persist, fetcher = fetch) {
  let sequence,email,job;
  try {
  if (body?.consent !== true) fail("Explicit consent is required to send the protein sequence and email to EMBL-EBI.");
  sequence = normalizeSequence(body.sequence, "protein");
  if (sequence.length < 10 || sequence.length > 10000) fail("Protein searches require 10–10,000 amino acids.");
  email = String(body.email || "").trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("EMBL-EBI requires a valid email address for protein search jobs.");
  workspace.proteinSearchJobs ||= [];
  if (workspace.proteinSearchJobs.filter(job => !terminal.has(job.status)).length >= 5) fail("Five protein search jobs are already active in this workspace.", 429);
  if (workspace.proteinSearchJobs.length >= 200) fail("Protein search history has reached its 200-job limit. Use a new workspace.", 409);
  const now = Date.now();
  while (submissionTimes.length && submissionTimes[0] < now - 60000) submissionTimes.shift();
  if (submissionTimes.length >= 30) fail("Protein search submission limit reached. Wait before submitting another job.", 429);
  submissionTimes.push(now);
  job = { id: crypto.randomUUID(), status: "submitting", userId, sequence,
    provider: "EMBL-EBI NCBI BLAST", database: "uniprotkb_swissprot", createdAt: now, updatedAt: now, hits: [] };
  job.inputHash=jobInputHash({sequence,database:job.database}); observeProviderReplay(workspace,job,{source:'submission-reservation'});
  workspace.proteinSearchJobs.push(job);
  await persist();
  } catch(error) {
    if(job){job.status='failed';job.error=error.message;job.submissionState='not-dispatched';observeProviderReplay(workspace,job,{source:'pre-dispatch-rejection'});}
    throw markPreDispatchRejection(error);
  }
  // Provider calls must remain outside the trusted rejection boundary.
  try {
    const form = new URLSearchParams({ email, program: "blastp", stype: "protein", database: "uniprotkb_swissprot", sequence, alignments: "25", scores: "25" });
    const remoteId = await request("/run", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() }, fetcher);
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(remoteId)) fail("EMBL-EBI returned an invalid protein search job identifier.", 502);
    job.remoteId = remoteId;
    job.status = "queued";
  } catch (error) {
    job.status = "failed";
    job.error = error.message + " Submission may have reached EMBL-EBI; check before retrying.";
  }
  job.updatedAt = Date.now();
  observeProviderReplay(workspace,job,{source:'submission-response'});
  await persist();
  return job;
}

export async function pollProteinSearch(workspace, id, persist, fetcher = fetch) {
  const job = workspace.proteinSearchJobs?.find(item => item.id === id);
  if (!job) fail("Protein search job not found.", 404);
  if (terminal.has(job.status) || !job.remoteId || Date.now() - (job.lastPolledAt || 0) < 5000) return job;
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(job.remoteId)) fail("Stored protein search job identifier is invalid.", 409);
  const key = workspace.id + ":" + id;
  if (polling.has(key)) return polling.get(key);
  const action = (async () => {
    try {
      const status = await request("/status/" + encodeURIComponent(job.remoteId), {}, fetcher);
      if (status === "FINISHED") {
        const output = await request("/result/" + encodeURIComponent(job.remoteId) + "/out", {}, fetcher);
        Object.assign(job, parseProteinHits(output));
        job.result = output.slice(0, 100000);
        job.resultTruncated = output.length > 100000;
        job.status = "completed";
        job.error = null;
      } else if (["PENDING", "QUEUED", "RUNNING"].includes(status)) {
        job.status = status === "RUNNING" ? "running" : "queued";
        job.error = null;
      } else if (["ERROR", "FAILURE", "NOT_FOUND"].includes(status)) {
        job.status = "failed";
        job.error = "EMBL-EBI reported " + status + ". Jobs may expire; submit a new search explicitly if needed.";
      } else fail("EMBL-EBI returned an unsupported protein search status.", 502);
    } catch (error) { job.error = error.message; throw error; }
    finally { job.lastPolledAt = job.updatedAt = Date.now(); observeProviderReplay(workspace,job,{source:'provider-poll'}); await persist(); }
    return job;
  })();
  polling.set(key, action);
  try { return await action; } finally { polling.delete(key); }
}
