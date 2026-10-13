import { useEffect, useRef,useMemo } from 'react';
import { api } from './api.js';
import { mergeLinkedDraft, editedInputOwnership, selectedPrimerTarget, codonContextBinding, contextRelinkOwnership, analysisContextFields } from '../shared/analysis-binding.js';
import { useWorkspaceField } from './use-workspace-field.js';
import {editedPopulationReview,populationCompatibilityReview,populationCompatibilityReadiness,isSyntheticPopulation} from '../shared/population-readiness.js';
import {populationGuideContext} from '../shared/population-source.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
const importedStatus='Imported dataset is pinned, including omitted fields. Relink context fields explicitly to derive inputs from this workspace.';

export function useAnalysisBinding({ workspaceId, kind, state, selection, input, setInput, transcript, enabled = true, scope='optimization' }) {
  const [ownership, setOwnership] = useWorkspaceField(workspaceId, scope, 'ownership:' + kind, {});
  const [status, setStatus] = useWorkspaceField(workspaceId, scope, 'bindingStatus:'+kind, 'defaulted');
  const [relink, setRelink] = useWorkspaceField(workspaceId, scope, 'relink:'+kind, 0);
  const [populationReview,setPopulationReview]=useWorkspaceField(workspaceId,scope,'populationReview:'+kind,null);
  const ownerRef = useRef(ownership); ownerRef.current = ownership;
  const populationContext=ownership.$dataset==='user-supplied'?null:{assembly:state?.genome??null,source:state?.source??null,sourceVersion:declaredSourceVersion(state||{}),sequenceRevision:state?.sequenceRevision?.id??null};
  let parameters = {};
  try { const parsed=JSON.parse(input);if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))parameters=parsed; } catch { /* retain unfinished JSON */ }
  const parameterKey = JSON.stringify(['length','step','ampliconMin','ampliconMax','tmMin','tmMax','gcMin','gcMax'].map(key => parameters[key]));
  const codonParameterKey=JSON.stringify([parameters.sequence,parameters.protein,parameters.geneticCode,parameters.translationTable,ownership.sequence,ownership.protein,ownership.geneticCode,ownership.translationTable]);
  const codonSourceKey=useMemo(()=>kind==='codon'?JSON.stringify([transcript?.origin,transcript?.transcript,transcript?.referenceSegments,transcript?.residues]):null,[kind,transcript?.origin,transcript?.transcript,transcript?.referenceSegments,transcript?.residues]);
  const primer = ['primer','multiplex-pcr'].includes(kind);
  function edit(text, imported = false) {
    try {
      if(kind==='population-crispr'){let previous;try{previous=JSON.parse(input);}catch{}setPopulationReview(editedPopulationReview(previous,JSON.parse(text),populationReview,{imported,context:imported?null:populationContext}));}
      const owned = editedInputOwnership(input,text,ownerRef.current,imported);
      ownerRef.current = owned; setOwnership(owned);
      if(imported)setStatus(importedStatus);
    } catch { /* Keep incomplete JSON verbatim; no automatic replacement. */ }
    setInput(text);
  }
  function link() { const next=contextRelinkOwnership(ownerRef.current,analysisContextFields(kind),{unpinDataset:true});ownerRef.current=next;setOwnership(next);if(kind==='population-crispr')setInput(current=>{try{const data=JSON.parse(current);if(isSyntheticPopulation(data)){delete data.provenance;return JSON.stringify(data,null,2);}}catch{}return current;});setRelink(n=>n+1); }
  function linkFields(fields) { const next=contextRelinkOwnership(ownerRef.current,fields);ownerRef.current=next;setOwnership(next);setRelink(n=>n+1); }
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const finishPreparation=message=>{if(!cancelled)setStatus(ownerRef.current.$dataset==='user-supplied'?importedStatus:message);};
    const bind = derived => {
      if (cancelled) return;
      setInput(current => {
        if(ownerRef.current.$dataset==='user-supplied')return current;
        let merged; try { merged = mergeLinkedDraft(current,derived,ownerRef.current); } catch { return current; }
        ownerRef.current = merged.ownership;
        // Avoid notifying a second external store during render/update calculation.
        queueMicrotask(() => { if (!cancelled) setOwnership(merged.ownership); });
        return merged.text;
      });
    };
    async function prepare() {
      if(ownerRef.current.$dataset==='user-supplied'){setStatus(importedStatus);return;}
      if (!state?.sequence) { setStatus('No working sequence available; manual inputs retained.'); return; }
      if (kind === 'motif') { bind({ sequence: state.sequence }); setStatus('Working sequence linked; choose a compatible motif collection or pattern.'); return; }
      if(kind==='codon'){const prepared=codonContextBinding(transcript,ownerRef.current,parameters,state);if(Object.keys(prepared.derived).length)bind(prepared.derived);setStatus(prepared.status);return;}
      if (['primer','multiplex-pcr'].includes(kind)) {
        if (ownerRef.current.candidates === 'user-supplied' || ownerRef.current.targets === 'user-supplied' || ownerRef.current.sequence === 'user-supplied') { setStatus('User-supplied primer dataset is pinned. Relink context fields to regenerate local candidates.'); return; }
        const target = selectedPrimerTarget(state.sequence, selection);
        if (!target) { bind({ sequence: state.sequence, targets: [], candidates: [] }); setStatus('Select an exact non-empty target in the working sequence to prepare primers.'); return; }
        let parameters; try { parameters = JSON.parse(input); } catch { setStatus('Finish editing valid JSON before preparing candidates.'); return; }
        setStatus('Preparing local primer candidates…');
        bind({ sequence: state.sequence, targets: [target.id], candidates: [] });
        const candidates = await api('/primers', { ...parameters, sequence: state.sequence, targets: [target] });
        bind({ sequence: state.sequence, targets: [target.id], candidates });
        finishPreparation(`Genomic working template; selected target [${target.start}, ${target.end}). ${candidates.length} local pairs; search limit 500; experimental specificity not validated.`);
        return;
      }
      if (['crispr','minimal-guides','multiplex-crispr','population-crispr'].includes(kind)) {
        if (ownerRef.current.candidates === 'user-supplied' || ownerRef.current.targets === 'user-supplied') { setStatus('User-supplied guide dataset is pinned. Relink context fields to regenerate local candidates.'); return; }
        const target = `${state.chrom}:${state.start + 1}-${state.start + state.sequence.length}`;
        setStatus('Preparing local guide candidates…'); bind({ candidates: [] });
        const candidates = await api('/guides', { sequence: state.sequence, offset: state.start, target, chrom: state.chrom });
        const coverage=kind==='population-crispr'?1:2;
        bind({ targets: [{ id: target, coverage }], candidates,...(kind==='population-crispr'?{populationGuideContext:populationGuideContext(state)}:{}) });
        finishPreparation(`Guide positions linked to working sequence; local heuristic scores, not genome-wide specificity. Coverage ${coverage} is an editable default objective. Population/cohort inputs remain supplied data.`);
        return;
      }
      setStatus(kind === 'codon' ? 'Choose a coding interpretation before supplying a CDS; arbitrary genomic DNA is not automatically translated.' : 'Structured scientific dataset required. Example values are simulated defaults, not inferred from the selected gene.');
    }
    prepare().catch(error => finishPreparation('Input preparation failed: ' + error.message));
    return () => { cancelled = true; };
  }, [workspaceId, kind, state?.sequence, state?.start, state?.chrom,state?.genome,declaredSourceVersion(state||{}),state?.sequenceRevision?.id, primer ? selection?.start : null, primer ? selection?.end : null, primer ? parameterKey : null, kind==='codon'?transcript?.cds:null,kind==='codon'?transcript?.protein:null,kind==='codon'?(transcript?.transcript?.geneticCode??transcript?.geneticCode):null,kind==='codon'?transcript?.status:null,kind==='codon'?codonParameterKey:null,codonSourceKey,relink, enabled]);
  function reviewPopulation(){setPopulationReview(populationCompatibilityReview(parameters,populationContext));}
  return { ownership, status, edit, link, linkFields, reviewPopulation, populationReadiness:kind==='population-crispr'?populationCompatibilityReadiness(parameters,populationReview,populationContext):null, preparing: status.startsWith('Preparing') };
}
