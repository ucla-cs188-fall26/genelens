const sameLocus=(a,b)=>!!a&&!!b&&['owner','genome','chrom','start'].every(key=>a[key]===b[key]);
export const editorDraftOrigin=work=>work?{owner:work.id,genome:work.state.genome,chrom:work.state.chrom,start:work.state.start}:null;
/** Called by an editor event, never during render. No DNA writes or submission. */
export function acceptEditorDraft({origin,committed,currentWork,draft,publisher,setDraft}){
  if(!committed||committed.historyIndex!==null||!sameLocus(origin,committed.origin)||!sameLocus(origin,editorDraftOrigin(currentWork)))return false;
  if(draft!==null&&(!sameLocus(origin,draft)||typeof draft.sequence!=='string'))return false;
  const sequence=draft===null?currentWork.state.sequence:draft.sequence;
  const revision=(draft===null?currentWork.state.sequenceRevision?.id:draft.sequenceRevision?.id)||'initial';
  publisher.invalidateDraft({...origin,sequence,revision});
  setDraft(draft);return true;
}
