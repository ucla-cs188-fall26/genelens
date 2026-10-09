/** Presentation cleanup only; never acknowledges/removes durable editor recovery. */
export function acknowledgedLocalDraft(draft,work){
  const state=work?.state;
  if(!draft||!state||draft.owner!==work.id)return draft;
  if(draft.operationId){
    // An accepted edit stays acknowledged after collaborator edits or a load.
    // Only the exact pending token is retired; equal text is not proof.
    if(state.sequenceRevision?.id===draft.operationId)return null;
    for(let i=(work.events?.length||0)-1;i>=0;i--)if(work.events[i].id===draft.operationId)return work.events[i].type==='edit'?null:draft;
    return draft;
  }
  return draft.genome===state.genome&&draft.chrom===state.chrom&&draft.start===state.start&&draft.sequence===state.sequence?null:draft;
}
