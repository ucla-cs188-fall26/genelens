import { useEffect, useRef,useMemo,useSyncExternalStore,useLayoutEffect } from 'react';
import { api } from './api.js';
import { mergeLinkedDraft, editedInputOwnership, selectedPrimerTarget, codonContextBinding, contextRelinkOwnership, analysisContextFields,guidePreparationScope,guidesForPreparationTarget } from '../shared/analysis-binding.js';
import { useWorkspaceField,workspaceToolFieldWriterMatches,writeWorkspaceToolUserDraft,writeWorkspaceToolDerivedDraft } from './use-workspace-field.js';
import {editedPopulationReview,populationCompatibilityReview,populationCompatibilityReadiness,isSyntheticPopulation} from '../shared/population-readiness.js';
import {populationGuideContext} from '../shared/population-source.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {acquireToolField} from '../shared/tool-field-scope.js';
const importedStatus='Imported dataset is pinned, including omitted fields. Relink context fields explicitly to derive inputs from this workspace.';

export function useAnalysisBinding({ workspaceId, kind, state, selection, input, setInput, transcript, enabled = true, scope='optimization',primerPresentation }) {
  const actorEpoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  const [ownership, setOwnership] = useWorkspaceField(workspaceId, scope, 'ownership:' + kind, {});
  const [status, setStatus] = useWorkspaceField(workspaceId, scope, 'bindingStatus:'+kind, 'defaulted');
  const [relink, setRelink] = useWorkspaceField(workspaceId, scope, 'relink:'+kind, 0);
  const [populationReview,setPopulationReview]=useWorkspaceField(workspaceId,scope,'populationReview:'+kind,null);
  const ownerRef = useRef(ownership); ownerRef.current = ownership;
  const populationContext=ownership.$dataset==='user-supplied'?null:{assembly:state?.genome??null,source:state?.source??null,sourceVersion:declaredSourceVersion(state||{}),sequenceRevision:state?.sequenceRevision?.id??null};
  let parameters = {};
  try { const parsed=JSON.parse(input);if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))parameters=parsed; } catch { /* retain unfinished JSON */ }
  const parameterKey = JSON.stringify(['length','step','ampliconMin','ampliconMax','tmMin','tmMax','gcMin','gcMax','tmTolerance'].map(key => parameters[key]));
  const codonParameterKey=JSON.stringify([parameters.sequence,parameters.protein,parameters.geneticCode,parameters.translationTable,ownership.sequence,ownership.protein,ownership.geneticCode,ownership.translationTable]);
  const codonSourceKey=useMemo(()=>kind==='codon'?JSON.stringify([transcript?.origin,transcript?.transcript,transcript?.referenceSegments,transcript?.residues]):null,[kind,transcript?.origin,transcript?.transcript,transcript?.referenceSegments,transcript?.residues]);
  const primer = ['primer','multiplex-pcr'].includes(kind);
  // Opt-in ONLY for the actual synchronous tool-store writer. No provenance
  // side effects are added to legacy/generic React functional updaters.
  const presentationCandidate=['primer','multiplex-pcr','crispr','minimal-guides','multiplex-crispr','population-crispr','codon','assembly','haplotype','breeding','knockout','metabolic','sequencing','variant-panel','regulatory','motif'].includes(kind)&&primerPresentation?.writer===setInput&&primerPresentation?.owner!=null;
  const presentationInputEntry=useMemo(()=>presentationCandidate?acquireToolField(workspaceFieldStore,workspaceId,scope,kind,'input',input).entry:null,[actorEpoch,workspaceId,scope,kind,primerPresentation?.writer,primerPresentation?.owner,setInput]);
  const presentationEnabled=presentationCandidate&&workspaceToolFieldWriterMatches(setInput,presentationInputEntry);
  const {ownership:_presentationOwnership,workingSequence:presentationSequence,...presentationSource}=primerPresentation?.sourceContext||{};
  const presentationSourceKey=JSON.stringify(presentationSource);
  const presentationContext=useMemo(()=>({}),[actorEpoch,workspaceId,scope,kind,enabled,presentationEnabled,primerPresentation?.writer,primerPresentation?.owner,presentationSourceKey,presentationSequence]);
  const presentationCommitted=useRef(null),presentationLineage=useRef(null),ownedPublication=useRef(null);
  const signal=useMemo(()=>{const value={epoch:{},listeners:new Set()};return {...value,subscribe:fn=>{value.listeners.add(fn);return()=>value.listeners.delete(fn);},snapshot:()=>value.epoch,retire:()=>{value.epoch={};for(const fn of value.listeners)fn();}};},[]);
  const publicationEpoch=useSyncExternalStore(signal.subscribe,signal.snapshot,signal.snapshot);
  const displayContext=useMemo(()=>({context:presentationContext,epoch:publicationEpoch}),[presentationContext,publicationEpoch]);
  const presentationEntries=useMemo(()=>presentationEnabled?{input:presentationInputEntry,ownership:workspaceFieldStore.acquire(workspaceId,scope,'ownership:'+kind,{})}:null,[presentationContext,presentationInputEntry]);
  useLayoutEffect(()=>{presentationCommitted.current=presentationContext;return()=>{if(presentationCommitted.current===presentationContext)presentationCommitted.current=null;};},[presentationContext]);
  const presentationCurrent=()=>{
    const {ownership:_currentOwnership,workingSequence:currentSequence,...currentSource}=primerPresentation?.sourceContext||{};
    return presentationEnabled&&enabled&&presentationCommitted.current===presentationContext&&workspaceFieldStore.actorAvailable()&&workspaceFieldStore.actorVersion()===actorEpoch&&currentSequence===presentationSequence&&JSON.stringify(currentSource)===presentationSourceKey;
  };
  const ownershipKey=value=>JSON.stringify(value);
  function invalidatePrimerPresentation(){presentationLineage.current=null;if(presentationEnabled)signal.retire();}
  function isPrimerPresentationCurrent(expected){return presentationCurrent()&&expected?.context===presentationContext&&expected.epoch===signal.snapshot();}
  useLayoutEffect(()=>{
    if(!presentationEntries)return;
    const removers=Object.values(presentationEntries).map(entry=>workspaceFieldStore.subscribe(entry,()=>{
      if(presentationCommitted.current!==presentationContext)return;
      const own=ownedPublication.current;
      if(own?.context===presentationContext&&own.entry===entry&&Object.is(workspaceFieldStore.value(entry),own.expected))return;
      invalidatePrimerPresentation();
    }));
    return()=>{for(const remove of removers)remove();};
  },[presentationContext,presentationEntries]);
  function publish(writer,entry,next){
    if(!presentationEnabled)return writer(next);
    const previous=ownedPublication.current,record={context:presentationContext,entry,expected:null};ownedPublication.current=record;
    try{const result=writer(current=>{const value=typeof next==='function'?next(current):next;record.expected=value;return value;});const lineage=presentationLineage.current;if(presentationCurrent()&&lineage?.context===presentationContext&&workspaceFieldStore.value(entry)===record.expected)primerPresentation?.fragments?.acknowledge(lineage.token);return result;}
    finally{ownedPublication.current=previous;}
  }
  function readPrimerPresentationReceipt(text){
    const value=presentationLineage.current;
    return presentationCurrent()&&value?.context===presentationContext&&value.rows.some(row=>row.text===text&&row.ownership===ownershipKey(ownership))?{token:value.token,context:displayContext,owner:primerPresentation.owner,input:text}:null;
  }
  const guide = ['crispr','minimal-guides','multiplex-crispr','population-crispr'].includes(kind);
  function edit(text, imported = false,metadata) {
    let presentationPrepared=false;
    try {
      if(kind==='population-crispr'){let previous;try{previous=JSON.parse(input);}catch{}setPopulationReview(editedPopulationReview(previous,JSON.parse(text),populationReview,{imported,context:imported?null:populationContext}));}
      const owned = editedInputOwnership(input,text,ownerRef.current,imported);
      if(!imported&&presentationCurrent()&&metadata?.primerEditToken&&typeof metadata.primerEditToken==='object'){
        presentationLineage.current={context:presentationContext,token:metadata.primerEditToken,rows:[{text:input,ownership:ownershipKey(ownerRef.current)},{text:input,ownership:ownershipKey(owned)},{text,ownership:ownershipKey(owned)}]};presentationPrepared=true;
      }
      ownerRef.current = owned; publish(setOwnership,presentationEntries?.ownership,owned);
      if(imported)setStatus(importedStatus);
    } catch { /* Keep incomplete JSON verbatim; no automatic replacement. */ }
    if(!presentationPrepared)invalidatePrimerPresentation();
    publish(next=>writeWorkspaceToolUserDraft(setInput,next),presentationEntries?.input,text);
  }
  function link() { invalidatePrimerPresentation();const next=contextRelinkOwnership(ownerRef.current,analysisContextFields(kind),{unpinDataset:true});ownerRef.current=next;setOwnership(next);if(kind==='population-crispr')setInput(current=>{try{const data=JSON.parse(current);if(isSyntheticPopulation(data)){delete data.provenance;return JSON.stringify(data,null,2);}}catch{}return current;});setRelink(n=>n+1); }
  function linkFields(fields) { invalidatePrimerPresentation();const next=contextRelinkOwnership(ownerRef.current,fields);ownerRef.current=next;setOwnership(next);setRelink(n=>n+1); }
  useEffect(() => {
    if (!enabled||!workspaceFieldStore.actorAvailable()) return;
    let cancelled = false;
    const owns=()=>!cancelled&&workspaceFieldStore.actorAvailable()&&workspaceFieldStore.actorVersion()===actorEpoch;
    const finishPreparation=message=>{if(owns())setStatus(ownerRef.current.$dataset==='user-supplied'?importedStatus:message);};
    const bind = derived => {
      if (!owns()) return;
      const fragmentToken=primerPresentation?.fragments?.currentEditToken();
      if(presentationCurrent()&&fragmentToken&&!presentationLineage.current)presentationLineage.current={context:presentationContext,token:fragmentToken,rows:[{text:input,ownership:ownershipKey(ownerRef.current)}]};
      publish(next=>writeWorkspaceToolDerivedDraft(setInput,next),presentationEntries?.input,current => {
        if(!owns())return current;
        if(ownerRef.current.$dataset==='user-supplied')return current;
        let merged; try { merged = mergeLinkedDraft(current,derived,ownerRef.current,{preservePrimerRaw:primer,preserveCodonRaw:kind==='codon',preserveMotifRaw:kind==='motif'}); } catch(error) { if(kind==='codon'||kind==='motif')queueMicrotask(()=>{if(owns())setStatus((kind==='codon'?'Codon':'Motif')+' preparation unavailable: '+error.message+' Original input retained.');});return current; }
        if(presentationEnabled){
          const value=presentationLineage.current,rows=value?.rows.filter(row=>row.text===current)||[];
          if(presentationCurrent()&&value?.context===presentationContext&&rows.some(row=>row.ownership===ownershipKey(ownerRef.current))){
            const nextRows=[...rows,...rows.map(row=>({text:merged.text,ownership:row.ownership})),{text:merged.text,ownership:ownershipKey(merged.ownership)}];
            presentationLineage.current={...value,rows:nextRows.filter((row,index)=>nextRows.findIndex(other=>other.text===row.text&&other.ownership===row.ownership)===index)};
          }else invalidatePrimerPresentation();
        }
        ownerRef.current = merged.ownership;
        // Avoid notifying a second external store during render/update calculation.
        queueMicrotask(() => { if (owns()) publish(setOwnership,presentationEntries?.ownership,merged.ownership); });
        return merged.text;
      });
    };
    async function prepare() {
      if(!owns())return;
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
        if(!owns())return;
        const candidates = await api('/primers', { ...parameters, sequence: state.sequence, targets: [target] });
        bind({ sequence: state.sequence, targets: [target.id], candidates });
        finishPreparation(`Genomic working template; selected target [${target.start}, ${target.end}). ${candidates.length} local pairs; search limit 500; experimental specificity not validated.`);
        return;
      }
      if (['crispr','minimal-guides','multiplex-crispr','population-crispr'].includes(kind)) {
        if (ownerRef.current.candidates === 'user-supplied' || ownerRef.current.targets === 'user-supplied') { setStatus('User-supplied guide dataset is pinned. Relink context fields to regenerate local candidates.'); return; }
        const target = guidePreparationScope(state,selection);
        setStatus('Preparing local guide candidates…'); bind({ candidates: [] });
        if(!owns())return;
        const allCandidates = await api('/guides', { sequence: state.sequence, offset: state.start, target:target.id, chrom: state.chrom });
        const candidates=guidesForPreparationTarget(allCandidates,target);
        const coverage=kind==='population-crispr'?1:2;
        bind({ targets: [{ id: target.id, coverage }], candidates,...(kind==='population-crispr'?{populationGuideContext:populationGuideContext(state)}:{}) });
        finishPreparation(`Whole working search template [${state.start}, ${state.start+state.sequence.length}); local matches and scores retain that template. ${target.description} ${candidates.length} guide candidates. Local heuristic scores, not genome-wide specificity. Coverage ${coverage} is an editable default objective. Population/cohort inputs remain supplied data.`);
        return;
      }
      setStatus(kind === 'codon' ? 'Choose a coding interpretation before supplying a CDS; arbitrary genomic DNA is not automatically translated.' : 'Structured scientific dataset required. Example values are simulated defaults, not inferred from the selected gene.');
    }
    prepare().catch(error => finishPreparation('Input preparation failed: ' + error.message));
    return () => { cancelled = true; };
  }, [actorEpoch,workspaceId, kind, state?.sequence, state?.start, state?.chrom,state?.genome,state?.source,declaredSourceVersion(state||{}),state?.sequenceRevision?.id, primer||guide ? selection?.start : null, primer||guide ? selection?.end : null, guide?selection!=null:null, primer ? parameterKey : null, kind==='codon'?transcript?.cds:null,kind==='codon'?transcript?.protein:null,kind==='codon'?(transcript?.transcript?.geneticCode??transcript?.geneticCode):null,kind==='codon'?transcript?.status:null,kind==='codon'?codonParameterKey:null,codonSourceKey,relink, enabled]);
  function reviewPopulation(){setPopulationReview(populationCompatibilityReview(parameters,populationContext));}
  return { ownership, status, edit, link, linkFields,readPrimerPresentationReceipt,invalidatePrimerPresentation,isPrimerPresentationCurrent,primerPresentationContext:displayContext, reviewPopulation, populationReadiness:kind==='population-crispr'?populationCompatibilityReadiness(parameters,populationReview,populationContext):null, preparing: status.startsWith('Preparing') };
}
