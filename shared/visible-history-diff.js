import {hasPendingWorkingDraft} from './scene-analysis-state.js';
import {acknowledgedLocalDraft} from './acknowledged-local-draft.js';

/** An intended draft is a comparison target, never a replacement history event. */
export function historyComparisonTarget(work,draft,historyIndex){
  const intended=historyIndex===null&&hasPendingWorkingDraft(draft,work)&&acknowledgedLocalDraft(draft,work)!==null;
  return {sequence:intended?draft.sequence:work?.state.sequence,isDraft:Boolean(intended)};
}

/** Hidden consumers must not replay/clone a document or diff its full sequence.
 * This function holds no cache: reopening always uses the supplied current state. */
export function visibleHistoryDiff({work,sequence,fromRevision,shownPanel,historyIndex}, {replay,diffChars}) {
  if(!work||shownPanel!=='history'||historyIndex!==null)return [];
  const baseline=replay(work.initial,work.events,Math.min(fromRevision,work.revision));
  return diffChars(baseline.sequence,sequence);
}
