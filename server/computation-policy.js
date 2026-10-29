import crypto from 'node:crypto';
import {sendComputationRunJSON} from './workspace-json-publication.js';
import {applicationLineage} from '../shared/application-lineage.js';
import { canonicalInput } from '../shared/analysis-run.js';
import { observeJobStatus } from './job-history.js';
import {localSolverOutcome} from './local-solver-execution.js';
import {isPreDispatchRejection} from './execution-rejection.js';
import {verifyOptimizationInvocation} from './optimization-invocation.js';
import {sameOptimizationInvocation} from '../shared/optimization-invocation.js';

export const COMPUTATION_PROVIDERS = Object.freeze({ alphafold3: 'configured-af3', 'protein-similarity': 'embl-ebi-blastp', training: 'local-training', optimization:'local-optimizer',research:'local-research',generation:'local-generation',pretrained:'local-pretrained' });
const outstanding = new Set(['reserved','running','submitted','unknown']);
const liveJobs = new Set(['queued','running','submitting','loading','training','cancelling','RUNNING','PENDING']);
const requests = new Map();
function executionStatus(result) {
  if(localSolverOutcome(result)==='completed')return 'completed';
  if(liveJobs.has(result?.status))return 'submitted';
  if(result?.status==='failed'&&/may have reached|check.*before retry/i.test(result.error||''))return 'unknown';
  if(['failed','interrupted','ERROR','FAILURE'].includes(result?.status))return 'failed';
  if(['cancelled','canceled','CANCELLED'].includes(result?.status))return 'cancelled';
  if(result?.status==null||['complete','completed','ready','success','succeeded','COMPLETE','COMPLETED','SUCCESS','SUCCEEDED','FINISHED'].includes(result.status))return 'completed';
  return 'unknown';
}
function reject(message, status = 409) { throw Object.assign(new Error(message), { status }); }
export function computationInputHash(input) { return crypto.createHash('sha256').update(canonicalInput(input)).digest('hex'); }

export function addComputationPolicy(workspace, userId, body, now = Date.now()) {
  if(body.action==='pretrained')reject('Pretrained inference is manual-only; policy activation is not supported.',400);
  if (!body.name?.trim() || body.name.length > 120) reject('Name this computation policy.', 400);
  if (COMPUTATION_PROVIDERS[body.action] !== body.provider) reject('Unsupported action or provider.', 400);
  if (!/^[a-f0-9]{64}$/.test(body.inputHash || '')) reject('Policy must name the exact input SHA-256, not an unspecified dataset.', 400);
  if (!Number.isSafeInteger(body.maxRuns) || body.maxRuns < 1 || body.maxRuns > 100 || !Number.isSafeInteger(body.maxConcurrent) || body.maxConcurrent < 1 || body.maxConcurrent > 5) reject('Choose a run budget of 1–100 and concurrency limit of 1–5.', 400);
  const expiresAt = Number(body.expiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= now || expiresAt > now + 30 * 86400000) reject('Policy expiry must be within the next 30 days.', 400);
  if(body.mode&&body.mode!=='manual')reject('Automatic activation is not available until a durable dispatcher is configured.',400);
  const policy = { id: crypto.randomUUID(), userId, name: body.name.trim(), action: body.action, provider: body.provider, inputHash: body.inputHash, maxRuns:body.maxRuns, maxConcurrent:body.maxConcurrent, expiresAt, enabled: true, createdAt: now };
  workspace.computationPolicies ||= [];
  if (workspace.computationPolicies.length >= 100) reject('Policy history limit reached; create a new workspace.');
  workspace.computationPolicies.push(policy);
  return policy;
}

// Synchronous reservation before any await provides atomic budgeting across
// callers in the supported single-server/data-directory deployment.
export function reserveComputation(workspace, userId, { action, provider, input, context = null, invocation = null, dispatchContext = context, authorization = {} }, now = Date.now()) {
  if (COMPUTATION_PROVIDERS[action] !== provider) reject('Unsupported computation provider.', 400);
  const inputHash = computationInputHash(input);
  const requestId = authorization.requestId || crypto.randomUUID();
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(requestId)) reject('Invalid computation request identity.', 400);
  const existingRuns=workspace.computationRuns||[];
  const previous = existingRuns.find(run => run.id === requestId);
  const claimedInvocation=action==='optimization'?(invocation??authorization.invocation??null):null;
  if (previous) {
    if (previous.userId !== userId || previous.inputHash !== inputHash || previous.action !== action || previous.provider !== provider) reject('Request identity was already used for different input.');
    if(claimedInvocation!==null){
      if(!previous.invocation)reject('Request identity was already used without an original invocation; it cannot be retargeted.');
      if(!sameOptimizationInvocation(claimedInvocation,previous.invocation))reject('Request identity was already used for a different original invocation.');
    }
    return { run: previous, existing: true };
  }
  const originalInvocation=claimedInvocation===null?null:verifyOptimizationInvocation(workspace,claimedInvocation,input);
  if(existingRuns.some(run=>run.userId===userId&&run.action===action&&run.provider===provider&&run.inputHash===inputHash&&outstanding.has(run.status)))reject('An earlier request for this exact input is outstanding or has an unknown outcome. Reconcile its original provider identity before another submission.');
  let policy;
  if (authorization.trigger === 'policy' || authorization.policyId) {
    policy = workspace.computationPolicies?.find(item => item.id === authorization.policyId);
    if (!policy || policy.userId !== userId || !policy.enabled || policy.expiresAt <= now) reject('Computation policy is missing, expired, or revoked.');
    if (policy.action !== action || policy.provider !== provider || policy.inputHash !== inputHash) reject('Computation policy does not match this action, provider, and exact dataset.');
    if(policy.mode==='automatic-exact-once'&&(!policy.activation||authorization.activationId!==policy.activation.id||requestId!==policy.activation.requestId||policy.activation.consent?.granted!==true||policy.activation.consent.userId!==userId))reject('Automatic policy requires its original explicitly consented activation and fixed request identity.');
    const prior = existingRuns.filter(run => run.policyId === policy.id);
    if (prior.length >= policy.maxRuns) reject('Computation policy run budget is exhausted.');
    if (prior.filter(run => outstanding.has(run.status)).length >= policy.maxConcurrent) reject('Computation policy concurrency budget is reserved.');
  } else if (authorization.trigger && authorization.trigger !== 'user') reject('Automatic computation requires a matching named policy.');
  if (existingRuns.length >= 1000) reject('Computation history limit reached; export and use a new workspace.');
  const run = { id: requestId, workspaceId: workspace.id, userId, action, provider, input: structuredClone(input), context: structuredClone(context), inputHash, application:applicationLineage(), trigger: policy ? 'policy' : 'user', policyId: policy?.id || null, status: 'reserved', createdAt: now, updatedAt: now };
  if(action==='optimization'){run.invocation=structuredClone(originalInvocation);run.dispatchContext=structuredClone(dispatchContext);}
  observeJobStatus(run,{source:'reservation',at:now});
  (workspace.computationRuns ||= []).push(run);
  return { run, existing: false };
}

export async function dispatchComputation({ workspace, userId, action, provider, input, context, invocation, dispatchContext=context, authorization, persist, execute }) {
  const { run, existing } = reserveComputation(workspace, userId, { action, provider, input, context, invocation, dispatchContext, authorization });
  const key = workspace.id + ':' + run.id;
  if (requests.has(key)) return requests.get(key);
  if (existing) {
    if (run.output) return structuredClone(run.output);
    reject('This request already has a reserved or unknown outcome. Reconcile its saved identity before submitting another job.');
  }
  const operation = (async () => {
    let dispatched=false,executionRecorded=false;
    try {
      await persist(); // No scientific side effect before durable reservation.
      run.status = 'running'; run.updatedAt = Date.now();
      observeJobStatus(run,{source:'dispatch'});
      await persist();
      if(run.policyId){const policy=workspace.computationPolicies?.find(item=>item.id===run.policyId);if(!policy?.enabled||policy.expiresAt<=Date.now())reject('Computation policy expired or was revoked before execution.');}
      dispatched=true;
      const result = await execute(run);
      run.output = structuredClone(result);
      run.jobId = result?.id || null;
      run.error = result?.error || null;
      run.status = executionStatus(result);
      run.updatedAt = Date.now();
      observeJobStatus(run,{source:'execution-response',providerStatus:result?.status || null});
      executionRecorded=true;
      await persist();
      return result;
    } catch (error) {
      if(executionRecorded) {
        // The live server knows what executed even when durable storage failed.
        // GET reconciliation may recover this output; restart recovery is not
        // promised until persistence succeeds. Never replace scientific status.
        run.persistenceError={message:error.message,status:'unconfirmed',at:Date.now()};
        throw error;
      }
      // HTTP status alone cannot prove whether a provider received the request.
      // Only our pre-execute boundary or a private, confirmed local-worker stop
      // proves failure. Other adapters may need equally explicit rejection proof.
      run.status = !dispatched || isPreDispatchRejection(error) || localSolverOutcome(error)==='failed' ? 'failed' : 'unknown'; run.error = error.message; run.updatedAt = Date.now();
      observeJobStatus(run,{source:'execution-error'});
      try { await persist(); } catch { /* original error remains actionable */ }
      throw error;
    } finally { requests.delete(key); }
  })();
  requests.set(key, operation);
  return operation;
}

export function reconcileComputationJob(workspace, job) {
  let changed=false;
  for (const run of workspace.computationRuns || []) {
    if (run.jobId !== job.id) continue;
    const status=executionStatus(job);
    if (run.status===status && canonicalInput(run.output)===canonicalInput(job) && run.statusHistory?.length) continue;
    run.output = structuredClone(job); run.updatedAt = Date.now();
    run.status=status; run.error=job.error||null;
    run.cancellation=job.cancellation?structuredClone(job.cancellation):null;
    observeJobStatus(run,{source:'job-reconciliation',providerStatus:job.status||null});
    changed=true;
  }
  return changed;
}

export function installComputationPolicyRoutes(app, { authorize, workspace, persist, createAutomatic }) {
  app.get('/api/workspaces/:id/computation-policies', authorize, (req, res) => {
    const w = workspace(req);
    res.json({ policies: (w.computationPolicies || []).filter(p => p.userId === req.auth.userId).map(p=>{if(!p.activation)return p;const {input,context,...activation}=p.activation;return {...p,activation};}), runs: (w.computationRuns || []).filter(r => r.userId === req.auth.userId).map(({input, output, context, recoveryArchive, ...summary}) => summary) });
  });
  app.get('/api/workspaces/:id/computation-runs/:runId', authorize, (req,res)=>{
    const run=workspace(req).computationRuns?.find(item=>item.id===req.params.runId&&item.userId===req.auth.userId);
    if(!run)reject('Computation run not found.',404);
    if(req.headers?.['x-biolens-owned-source']==='computation-run-v1')return sendComputationRunJSON(res,run);
    res.json(run);
  });
  app.post('/api/workspaces/:id/computation-policies', authorize, async (req, res) => {
    if(req.body.mode==='automatic-exact-once'){
      if(!createAutomatic)reject('Automatic workflow service is unavailable.',503);
      return res.status(201).json(await createAutomatic(workspace(req),req.auth.userId,req.body));
    }
    const w = workspace(req), policy = addComputationPolicy(w, req.auth.userId, req.body);
    await persist(w.id); res.status(201).json(policy);
  });
  app.post('/api/workspaces/:id/computation-policies/:policyId/revoke', authorize, async (req, res) => {
    const w = workspace(req), policy = w.computationPolicies?.find(p => p.id === req.params.policyId && p.userId === req.auth.userId);
    if (!policy) reject('Policy not found.', 404);
    policy.enabled = false; policy.revokedAt = Date.now(); await persist(w.id); res.json(policy);
  });
}
