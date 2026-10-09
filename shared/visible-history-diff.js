/** Hidden consumers must not replay/clone a document or diff its full sequence.
 * This function holds no cache: reopening always uses the supplied current state. */
export function visibleHistoryDiff({work,sequence,fromRevision,shownPanel,historyIndex}, {replay,diffChars}) {
  if(!work||shownPanel!=='history'||historyIndex!==null)return [];
  const baseline=replay(work.initial,work.events,Math.min(fromRevision,work.revision));
  return diffChars(baseline.sequence,sequence);
}
