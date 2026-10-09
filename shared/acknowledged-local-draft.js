/** Presentation cleanup only; never acknowledges/removes durable editor recovery. */
export function acknowledgedLocalDraft(draft,work){
  const state=work?.state;
  if(!draft||!state||draft.owner!==work.id||draft.genome!==state.genome||draft.chrom!==state.chrom||draft.start!==state.start||draft.sequence!==state.sequence)return draft;
  // Equal text can recur in a newer queued edit. Retain that different lineage.
  if(draft.operationId&&draft.operationId!==state.sequenceRevision?.id)return draft;
  return null;
}
