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
  if(shownPanel!=='history')return [];
  // null means unavailable; [] is reserved for an actually computed empty diff.
  if(!work||!work.initial||!Array.isArray(work.events)||!Number.isSafeInteger(work.revision)||work.revision<0||!Number.isSafeInteger(fromRevision)||fromRevision<0)return null;
  const baselineRevision=Math.min(fromRevision,work.revision);
  if(baselineRevision>work.events.length||historyIndex!==null&&(!Number.isSafeInteger(historyIndex)||historyIndex<0||historyIndex>work.revision||historyIndex>work.events.length))return null;
  try{
    const baseline=replay(work.initial,work.events,baselineRevision);
    const target=historyIndex===null?sequence:replay(work.initial,work.events,historyIndex)?.sequence;
    if(typeof baseline?.sequence!=='string'||typeof target!=='string')return null;
    const comparison=diffChars(baseline.sequence,target);
    return Array.isArray(comparison)?comparison:null;
  }catch{return null;}
}
