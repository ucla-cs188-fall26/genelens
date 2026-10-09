import {analysisCurrency} from './analysis-run.js';

export function hasPendingWorkingDraft(draft,work) {
  return Boolean(draft && work && draft.owner===work.id && draft.genome===work.state.genome && draft.chrom===work.state.chrom && draft.start===work.state.start && draft.sequence!==work.state.sequence);
}

// Scene-only scientific projection. Preserve the document and measured evidence.
export function currentSceneAnalyses(records,state,{draftPending=false,historyIndex=null}={}) {
  if(historyIndex===null && draftPending)return [];
  return records.filter(record=>record.manifest && analysisCurrency(record.manifest,state)==='current');
}

export function sceneAnalyses(state,{activeAnalysis,workspaceId,draftPending=false,historyIndex=null}={}) {
  const selectedRun=historyIndex===null && activeAnalysis?.manifest?.workspaceId===workspaceId ? activeAnalysis : null;
  const records=selectedRun ? [{id:selectedRun.manifest.id,kind:selectedRun.manifest.module,result:selectedRun.result,manifest:selectedRun.manifest}] : state.analyses;
  return currentSceneAnalyses(records,state,{draftPending,historyIndex});
}
