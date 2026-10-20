import {selectAF3SubmissionEnvelope} from './alphafold-submission-envelope.js';
import {prepareAF3ProviderSubmission} from './alphafold-submission-preparation.js';
import {af3ReservationPersist} from './alphafold-reservation-guard.js';
// Registration is inert until installed; lifecycle and canonical services stay owned by index.
export function installStructureRoutes(app,{authorize,limited,workspace,alphaFoldConfig,lookupAlphaFold,lookupAlphaFoldCoordinates,recordStructureCorrespondence,retrieveStructureEvidence,dispatchComputation,submitAlphaFoldJob,pollAlphaFoldJob,reconcileComputationJob,save,cancelAlphaFoldJob,submitProteinSearch,pollProteinSearch,getDatabase,isStopping=()=>false}){
app.get("/api/alphafold/config", authorize, (req, res) => res.json(alphaFoldConfig()));
app.get("/api/alphafold/database/:accession", authorize, limited, async (req, res) =>
  res.json(await lookupAlphaFold(req.params.accession)),
);
app.get('/api/alphafold/database/:accession/structure',authorize,limited,async(req,res)=>res.json(await lookupAlphaFoldCoordinates(req.params.accession,req.query.entryId)));
app.get('/api/workspaces/:id/structure-evidence',authorize,(req,res)=>res.json(workspace(req).structureEvidence||[]));
app.get('/api/workspaces/:id/structure-correspondences',authorize,(req,res)=>res.json(workspace(req).structureCorrespondences||[]));
app.post('/api/workspaces/:id/structure-correspondences',authorize,limited,async(req,res)=>{const w=workspace(req);res.json(await recordStructureCorrespondence(w,req.body,()=>save({workspaceIds:[w.id]})));});
app.post('/api/workspaces/:id/structure-evidence',authorize,limited,async(req,res)=>{
  const w=workspace(req);res.json(await retrieveStructureEvidence(w,req.body,()=>save({workspaceIds:[w.id]})));
});
app.get("/api/workspaces/:id/alphafold/jobs", authorize, (req, res) =>
  res.json(workspace(req).alphafoldJobs || []),
);
app.post("/api/workspaces/:id/alphafold/jobs", authorize, limited, async (req, res) => {
  const w = workspace(req), persist = () => save({workspaceIds:[w.id]});
  const body=req.body??{},selected=selectAF3SubmissionEnvelope({workspace:w,userId:req.auth.userId,input:body.input,providerIdentity:body.providerIdentity,providerContractHash:body.providerContractHash,requestId:body.computation?.requestId});
  const submissionBody=selected.existing?body:Object.freeze({...body,input:structuredClone(selected.envelope.input),providerIdentity:selected.envelope.providerIdentity,providerContractHash:selected.envelope.providerContractHash});
  let context;
  if(!selected.existing){
    if(body.consent!==true)throw Object.assign(new Error('Explicit consent is required before sending sequences to the configured AlphaFold3 backend.'),{status:400});
    const prepared=prepareAF3ProviderSubmission(body.input,alphaFoldConfig(),selected.envelope,Date.now());
    context={providerContract:prepared.providerContract};
  }
  // Original requests use their recorded envelope before current readiness is
  // consulted. The reservation owner alone returns output or reconciliation-only
  // refusal; changing configuration can never manufacture a replacement request.
  res.status(202).json(await dispatchComputation({workspace:w,userId:req.auth.userId,action:'alphafold3',provider:'configured-af3',input:selected.envelope,context,authorization:body.computation,persist,
    execute:run=>submitAlphaFoldJob(w,submissionBody,req.auth.userId,af3ReservationPersist({workspace:w,userId:req.auth.userId,run,persist,validate:()=>{if(isStopping())throw Object.assign(new Error('Server shutdown prevents a new AlphaFold dispatch.'),{status:503});}}))}));
});
app.get("/api/workspaces/:id/alphafold/jobs/:jobId", authorize, limited, async (req, res) => {
  const w=workspace(req), job=await pollAlphaFoldJob(w,req.params.jobId,()=>save({workspaceIds:[w.id]}));
  if(reconcileComputationJob(w,job)) await save({workspaceIds:[w.id]}); res.json(job);
});
app.post('/api/workspaces/:id/alphafold/jobs/:jobId/cancel',authorize,limited,async(req,res)=>{
  const w=workspace(req),job=w.alphafoldJobs?.find(item=>item.id===req.params.jobId);
  if(!job)return res.status(404).json({error:'AlphaFold job not found.'});
  if(job.userId!==req.auth.userId&&w.owner!==req.auth.userId)return res.status(403).json({error:'Only the submitter or workspace owner can cancel this job.'});
  const persist=async()=>{reconcileComputationJob(w,job);await save({workspaceIds:[w.id]});};
  res.json(await cancelAlphaFoldJob(w,job.id,persist));
});
app.get("/api/workspaces/:id/alphafold/similarity", authorize, (req, res) =>
  res.json(workspace(req).proteinSearchJobs || []),
);
app.post("/api/workspaces/:id/alphafold/similarity", authorize, limited, async (req, res) => {
  const w = workspace(req);
  const activeCount = Object.values(getDatabase().workspaces).reduce((count, item) =>
    count + (item.proteinSearchJobs || []).filter(job => !["completed", "failed"].includes(job.status)).length, 0);
  if (activeCount >= 30) return res.status(429).json({ error: "Thirty protein searches are already active on this server. Wait for existing jobs to finish." });
  const persist=()=>save({workspaceIds:[w.id]});
  res.status(202).json(await dispatchComputation({workspace:w,userId:req.auth.userId,action:'protein-similarity',provider:'embl-ebi-blastp',input:{sequence:req.body.sequence,email:req.body.email},authorization:req.body.computation,persist,
    execute:()=>submitProteinSearch(w,req.body,req.auth.userId,persist)}));
});
app.get("/api/workspaces/:id/alphafold/similarity/:jobId", authorize, limited, async (req, res) => {
  const w=workspace(req), job=await pollProteinSearch(w,req.params.jobId,()=>save({workspaceIds:[w.id]}));
  if(reconcileComputationJob(w,job)) await save({workspaceIds:[w.id]}); res.json(job);
});
}
