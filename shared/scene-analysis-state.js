import {eligibleAnalysisRecord} from './analysis-run.js';

export function hasPendingWorkingDraft(draft,work) {
  return Boolean(draft && work && draft.owner===work.id && draft.genome===work.state.genome && draft.chrom===work.state.chrom && draft.start===work.state.start && draft.sequence!==work.state.sequence);
}

// Scene-only scientific projection. Preserve the document and measured evidence.
export function currentSceneAnalyses(records,state,{draftPending=false,historyIndex=null}={}) {
  if(historyIndex===null && draftPending)return [];
  return records.filter(record=>eligibleAnalysisRecord(record,state));
}

export function sceneAnalyses(state,{activeAnalysis,workspaceId,actorId,actorSession,draftPending=false,historyIndex=null}={}) {
  const actorCurrent=actorId===undefined || !!actorId&&activeAnalysis?.actorId===actorId;
  const sessionCurrent=actorSession===undefined || activeAnalysis?.actorSession===actorSession;
  const selectedRun=actorCurrent && sessionCurrent && historyIndex===null && activeAnalysis?.manifest?.workspaceId===workspaceId ? activeAnalysis : null;
  const records=selectedRun ? [{id:selectedRun.manifest.id,kind:selectedRun.manifest.module,result:selectedRun.result,manifest:selectedRun.manifest}] : state.analyses;
  return currentSceneAnalyses(records,state,{draftPending,historyIndex});
}
