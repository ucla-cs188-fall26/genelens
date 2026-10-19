// Startup-only reconciliation. This records uncertainty; it never submits,
// resumes or contacts a remote provider. Persistence must finish before serving.
export async function recoverRemoteSubmissions({db,save,observeJobStatus,observeProviderReplay}) {
  const recoveredRemoteSubmission = new Set();
  // A restart must not blindly resubmit a request that the remote GPU may have accepted.
  for (const w of Object.values(db.workspaces)) {
    for(const run of w.computationRuns || []) {
      if(['reserved','running'].includes(run.status)) {
        recoveredRemoteSubmission.add(w.id);
        run.status='unknown';run.updatedAt=Date.now();
        run.error='Server restarted before this computation acknowledged a result. Its original request identity is retained; reconcile recorded/provider outputs before starting another job.';
        observeJobStatus(run,{source:'restart-recovery'});
      }
    }
    for (const job of w.alphafoldJobs || []) {
      if (job.status === "submitting") {
        recoveredRemoteSubmission.add(w.id);
        job.status = "failed";
        job.error = "BioLens restarted during submission. The job may have reached the backend; check it before retrying.";
        job.updatedAt = Date.now();
        observeProviderReplay(w,job,{source:'restart-recovery'});
      }
    }
    for (const job of w.proteinSearchJobs || []) {
      if (job.status === "submitting") {
        recoveredRemoteSubmission.add(w.id);
        job.status = "failed";
        job.error = "BioLens restarted during protein search submission. Check the remote service before retrying.";
        job.updatedAt = Date.now();
        observeProviderReplay(w,job,{source:'restart-recovery'});
      }
    }
  }
  if (recoveredRemoteSubmission.size) await save({ workspaceIds: [...recoveredRemoteSubmission] });
}
