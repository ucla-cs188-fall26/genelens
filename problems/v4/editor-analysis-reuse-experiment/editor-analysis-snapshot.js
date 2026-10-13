import {prepareAnalysisDraft} from '../../../shared/automatic-analysis.js';
import {reviseSequence} from '../../../shared/coordinate-model.js';

/** Reuse the editor's canonical edit snapshot without creating another full
 * result string. Never infer a source mapping from an unrelated snapshot.
 * Fallback preserves the original preparation behavior for mismatched callers.
 */
export function prepareEditorAnalysisDraft(state,previous,edit,id,canonical){
  const base=previous?.sequence!=null?{...state,sequence:previous.sequence,sequenceRevision:previous.sequenceRevision}:state;
  const next=canonical?.next;
  if(canonical?.expected!==base.sequence||typeof next!=='string'||
    !Number.isSafeInteger(edit.start)||!Number.isSafeInteger(edit.end)||edit.start<0||edit.end<edit.start||edit.end>base.sequence.length||typeof edit.sequence!=='string'||
    next.length!==base.sequence.length-(edit.end-edit.start)+edit.sequence.length||
    !next.startsWith(base.sequence.slice(0,edit.start))||!next.startsWith(edit.sequence,edit.start)||!next.endsWith(base.sequence.slice(edit.end)))
    return prepareAnalysisDraft(state,previous,edit,id);
  return {sequence:next,sequenceRevision:reviseSequence(base,edit,id)};
}
