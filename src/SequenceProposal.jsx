import React, {useMemo,useState,useRef,useInsertionEffect} from 'react';
import {prepareSequenceProposal} from '../shared/sequence-proposal.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {download} from './api.js';
import {proposalDifferenceLabel} from '../shared/proposal-coordinate-presentation.js';

export default function SequenceProposal({manifest,result,state,readOnly,onApply,onCreate,onError,isExportCurrent}){
  const sourceVersion=declaredSourceVersion(state);
  const proposal=useMemo(()=>prepareSequenceProposal(manifest,result,state),[manifest,result,state.sequence,state.start,state.chrom,state.genome,state.sequenceRevision?.id,sourceVersion]);
  const [busy,setBusy]=useState(false);
  const exportMounted=useRef(false);
  useInsertionEffect(()=>{exportMounted.current=true;return()=>{exportMounted.current=false;};},[]);
  if(!proposal)return null;
  const difference=proposal.difference,preview=text=>text.length>4000?text.slice(0,4000)+'\n… display capped; full sequence is in the immutable proposal export.':text;
  return <section aria-label="Prepared sequence proposal" className="sequence-proposal">
    <h3>Review sequence proposal</h3><p role="status">{proposal.reason}</p><p>{proposal.validation.message}</p>
    <p>Original: {proposal.original?.length??'unmapped'} bases · candidate: {proposal.candidate.length} bases. Optimization does not apply DNA changes automatically.</p>
    {difference&&<><p>{proposalDifferenceLabel(proposal)||'Original-input target unavailable'}: remove {difference.removed.length}, insert {difference.inserted.length} bases. Coordinates describe the original input sequence. This is one exact edit envelope, not a minimal variant decomposition.</p>
      <details><summary>Difference: original and candidate segments</summary><p>Native original-input local coordinates: replacement envelope [{difference.start}, {difference.end}) (0-based, end-exclusive).</p><label>Removed / original</label><pre className="sequence-result">{preview(difference.removed)||'(none)'}</pre><label>Inserted / candidate</label><pre className="sequence-result">{preview(difference.inserted)||'(none)'}</pre></details></>}
    <button onClick={()=>{if(exportMounted.current&&(!isExportCurrent||isExportCurrent()))download(`proposal-${manifest?.id||'unmapped'}.json`,JSON.stringify({manifest,proposal},null,2));}}>Export proposal comparison</button>
    {onApply&&<button disabled={readOnly||busy||!proposal.canApply} onClick={async()=>{setBusy(true);try{await onApply(proposal);}catch(error){onError(error.message);}finally{setBusy(false);}}}>Apply reviewed proposal</button>}
    {onCreate&&<button disabled={readOnly||busy||!proposal.canOpenSeparately} onClick={async()=>{setBusy(true);try{await onCreate(proposal.candidate,`${manifest?.module||'Designed'} sequence candidate`,manifest);}catch(error){onError(error.message);}finally{setBusy(false);}}}>Open proposal as separate construct</button>}
  </section>;
}
