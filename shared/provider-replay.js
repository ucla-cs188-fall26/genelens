const timestamp=value=>typeof value==='number'?value:typeof value==='string'?Date.parse(value):NaN;
export function validReplayCutoff(cutoff){return !!cutoff&&Number.isSafeInteger(cutoff.revision)&&cutoff.revision>=0&&Number.isFinite(timestamp(cutoff.at))&&timestamp(cutoff.at)>=0;}
export function historicalStructureEvidence(records,cutoff){
  if(!validReplayCutoff(cutoff))return [];
  return (records||[]).filter(record=>Number.isFinite(timestamp(record.recordedAt))&&timestamp(record.recordedAt)>=0&&timestamp(record.recordedAt)<timestamp(cutoff.at)&&Number.isSafeInteger(record.origin?.revision)&&record.origin.revision>=0&&record.origin.revision<=cutoff.revision);
}
/** Select only captured state, never spread a current job into a past result. */
export function historicalProviderJobs(records,cutoff){
  if(!validReplayCutoff(cutoff))return [];
  const byId=new Map();
  for(const job of records||[]){
    if(!job?.replayInput)continue;
    // Document events and provider observations have no shared ordering within
    // one millisecond. Equal-time observations are conservatively unavailable.
    const eligible=(job.replaySnapshots||[]).filter(snapshot=>snapshot.schema==='biolens-provider-observation/1'&&Number.isSafeInteger(snapshot.workspaceRevision)&&snapshot.workspaceRevision>=0&&snapshot.workspaceRevision<=cutoff.revision&&Number.isFinite(timestamp(snapshot.observedAt))&&timestamp(snapshot.observedAt)>=0&&timestamp(snapshot.observedAt)<timestamp(cutoff.at));
    const snapshot=eligible.sort((a,b)=>timestamp(a.observedAt)-timestamp(b.observedAt)).at(-1);if(!snapshot)continue;
    if(job.replayOmittedFrom<=timestamp(cutoff.at)&&snapshot.observedAt<=job.replayOmittedThrough)continue;
    if(byId.get(job.id)?.historicalObservation?.observedAt>=snapshot.observedAt)continue;
    byId.set(job.id,{...structuredClone(job.replayInput),...structuredClone(snapshot.state),historicalObservation:{observedAt:snapshot.observedAt,workspaceRevision:snapshot.workspaceRevision,workspaceId:snapshot.workspaceId,omittedSnapshots:job.replaySnapshotsOmitted||0,source:snapshot.source}});
  }
  return [...byId.values()];
}
