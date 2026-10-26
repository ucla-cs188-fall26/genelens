import { canonicalInput,sourceReleaseMatches } from './analysis-run.js';
import {declaredCodonSourceContext} from './optimization-source.js';
import {patchPrimerDerivedContext} from './primer-input-fields.js';
import {patchCodonDerivedContext} from './codon-input-context.js';
import {patchMotifDerivedContext} from './motif-input-context.js';

export function changedInputFields(previous, next) {
  if (!previous || !next || Array.isArray(next) || typeof next !== 'object') return [];
  return [...new Set([...Object.keys(previous), ...Object.keys(next)])].filter(key => canonicalInput(previous[key]) !== canonicalInput(next[key]));
}
export function editedInputOwnership(previousText,nextText,ownership={},imported=false) {
  const next=JSON.parse(nextText);
  if(!next||typeof next!=='object'||Array.isArray(next))return ownership;
  // A valid import does not depend on the abandoned draft being valid JSON.
  // Recovering a malformed manual draft also pins all supplied fields.
  let previous;
  try { previous=JSON.parse(previousText); } catch { previous=null; }
  const keys=imported||!previous?Object.keys(next):changedInputFields(previous,next);
  return {...ownership,...Object.fromEntries(keys.map(key=>[key,'user-supplied'])),...(imported?{$dataset:'user-supplied'}:{})};
}
export function mergeLinkedFields(input, derived, ownership = {}) {
  // An imported dataset owns omissions too. A late preparation response must
  // not fill absent fields from a different, formerly linked source.
  if(ownership.$dataset==='user-supplied')return {values:{...input},ownership:{...ownership}};
  const values = { ...input }, states = { ...ownership };
  for (const [key, value] of Object.entries(derived)) {
    if (states[key] === 'user-supplied') continue;
    values[key] = structuredClone(value);
    states[key] = 'linked';
  }
  for (const key of Object.keys(values)) states[key] ||= 'defaulted';
  return { values, ownership: states };
}
/** Reopening a tool must not rewrite a draft when no linked value changed. */
export function mergeLinkedDraft(text,derived,ownership={}, {preservePrimerRaw=false,preserveCodonRaw=false,preserveMotifRaw=false}={}) {
  const input=JSON.parse(text);
  if(!input||typeof input!=='object'||Array.isArray(input))return {values:input,ownership,text};
  const merged=mergeLinkedFields(input,derived,ownership);
  const changed=changedInputFields(input,merged.values);
  if(!changed.length)return {...merged,text};
  const changes=Object.fromEntries(changed.map(key=>[key,merged.values[key]]));
  return {...merged,text:preservePrimerRaw?patchPrimerDerivedContext(text,changes):preserveCodonRaw?patchCodonDerivedContext(text,changes):preserveMotifRaw?patchMotifDerivedContext(text,changes):JSON.stringify(merged.values,null,2)};
}
/** A context command releases only its declared derived fields. Imported
 * datasets own omitted fields too and require their separate deliberate relink. */
export function analysisContextFields(kind) {
  if(kind==='population-crispr')return ['targets','candidates','populationGuideContext'];
  if(kind==='motif')return ['sequence'];
  if(['crispr','minimal-guides','multiplex-crispr','population-crispr'].includes(kind))return ['targets','candidates'];
  if(['primer','multiplex-pcr'].includes(kind))return ['sequence','targets','candidates'];
  if(kind==='codon')return ['sequence','protein','codonSourceContext'];
  return [];
}
export function contextRelinkOwnership(ownership={},fields=[],{unpinDataset=false}={}) {
  if(ownership.$dataset==='user-supplied'&&!unpinDataset)throw new Error('Imported dataset is pinned. Use Relink context fields explicitly before deriving inputs from the open sequence.');
  const next={...ownership};if(unpinDataset)delete next.$dataset;for(const field of fields)delete next[field];return next;
}
export function selectedPrimerTarget(sequence, selection) {
  const length = sequence?.length || 0;
  if (!Number.isSafeInteger(selection?.start) || !Number.isSafeInteger(selection?.end) || selection.start < 0 || selection.end <= selection.start || selection.end > length) return null;
  return { id: 'selected-target', start: selection.start, end: selection.end };
}
/** Target overlap is distinct from the full template used for local uniqueness. */
export function guidePreparationScope(state,selection) {
  const selected=selectedPrimerTarget(state.sequence,selection);
  const start=state.start+(selected?.start??0),end=state.start+(selected?.end??state.sequence.length);
  const id=`${state.chrom}:${start+1}-${end}`;
  const supplied=selection!==undefined&&selection!==null;
  return {id,start,end,selected:!!selected,
    description:selected?`Selected guide target [${start}, ${end}); guide-interval overlap only.`:
      `${supplied?'Invalid or outside selection; ':''}existing default whole-construct target [${start}, ${end}).`};
}
export function guidesForPreparationTarget(candidates,target) {
  if(!target.selected)return candidates;
  return candidates.filter(guide=>Number.isSafeInteger(guide.guideInterval?.start)&&Number.isSafeInteger(guide.guideInterval?.end)&&guide.guideInterval.end>guide.guideInterval.start&&guide.guideInterval.start<target.end&&guide.guideInterval.end>target.start);
}
export function codonContextBinding(transcript,ownership={},currentInput=null,state=null) {
  // Clearing an inherited opposite input is necessary; inserting an absent
  // empty field is not. The optional draft preserves legacy preparation callers.
  const clearPresent=key=>currentInput&&!Object.hasOwn(currentInput,key)?{}:{[key]:''};
  if(ownership.protein==='user-supplied')return {derived:ownership.sequence==='user-supplied'?{}:clearPresent('sequence'),status:'User-supplied protein is pinned and is the codon objective; no transcript CDS is substituted.'};
  if(ownership.sequence==='user-supplied')return {derived:clearPresent('protein'),status:'User-supplied CDS is pinned; inherited example protein cleared so the solver translates this CDS.'};
  if(transcript?.status==='ready'&&transcript.cds?.length&&transcript.protein?.length&&!transcript.incompleteCodon){
    const code=transcript.transcript?.geneticCode??transcript.geneticCode??null;
    const derived={sequence:transcript.cds,protein:transcript.protein};
    if(ownership.codonSourceContext!=='user-supplied'){
      const evidence=declaredCodonSourceContext(transcript,state);
      if(evidence)derived.codonSourceContext=evidence;
      else if(currentInput&&Object.hasOwn(currentInput,'codonSourceContext'))derived.codonSourceContext=undefined;
    }
    if(ownership.geneticCode!=='user-supplied')derived.geneticCode=ownership.translationTable==='user-supplied'?undefined:code;
    return {derived,status:`CDS and translated protein linked to the selected annotated transcript; declared genetic code ${code??'unresolved'}. The current codon optimizer uses Standard code (1); nonstandard or unresolved interpretations cannot pass proposal validation. User-supplied interpretation overrides remain pinned.`};
  }
  return {derived:Object.fromEntries(['sequence','protein'].filter(key=>ownership[key]==='linked').map(key=>[key,''])),status:'Choose a complete coding interpretation before supplying a CDS; arbitrary genomic DNA is not automatically translated.'};
}
export function proposalApplicability(run, state) {
  if (!run?.source) return { applicable: false, reason: 'No verified working-sequence input. Open as a separate construct.' };
  if(!sourceReleaseMatches(run.source,state))return {applicable:false,reason:'The source version changed. Keep the candidate separate or revalidate against the current source.'};
  if (run.source.assembly !== state.genome || run.source.contig !== state.chrom || run.source.start0 !== state.start || run.source.sequence !== state.sequence || (run.source.revision && run.source.revision!==state.sequenceRevision?.id))
    return { applicable: false, reason: 'The working sequence changed. Keep the candidate separate or revalidate against the current construct.' };
  return { applicable: true, reason: 'Matches the original sequence; application still requires your explicit command.' };
}
