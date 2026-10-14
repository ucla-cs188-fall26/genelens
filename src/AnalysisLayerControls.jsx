import React from 'react';
import {AutomaticDetails} from './automatic-result-presentation-context.js';

const descriptions={
  motifs:'Actual sequence, selected motif collection/version, score threshold, fixed background and boundary coverage determine this prediction.',
  orfs:'Actual sequence, genetic code, strand/frame, start/stop, minimum length and circularity determine ORF candidates.',
  guides:'Actual sequence, exact target and configured nuclease/PAM geometry determine local candidates. This is not an off-target search.',
  primers:'Actual sequence, exact target, primer length and genomic or spliced-transcript template determine geometry. Specificity is not established.',
  transcripts:'Source-to-working base identities, loaded transcript models, CDS phase, genetic code and pinned reference flanks determine consequences.',
};
const sourceSummary=source=>source?{...source,sequence:undefined,sequenceLength:source.sequence?.length}:null;

export default function AnalysisLayerControls({settings,states={},onChange,onRun,disabled=false}) {
  return <AutomaticDetails presentationKey="layer-controls"><summary>Individual analysis refresh controls</summary>
    <p>Pausing a layer stops its automatic refresh. Run now requests one local computation; it never submits an external job. Results from changed inputs must be refreshed before they apply.</p>
    {Object.entries(descriptions).map(([id,description])=>{
      const control=settings.layers?.[id]||{},state=states[id];
      const enabled=id==='transcripts'||settings[id];
      const update=patch=>onChange({layers:{...settings.layers,[id]:{...control,...patch}}});
      return <fieldset key={id}><legend>{id}</legend>
        <span role="status">{!enabled?'disabled':state?.status||(control.paused?'paused':'waiting')}</span>
        <button disabled={disabled||!enabled} onClick={()=>update({paused:!control.paused})}>{control.paused?'Resume':'Pause'} {id}</button>
        <button disabled={disabled||!enabled} onClick={()=>onRun(id)}>Run {id} now</button>
        <AutomaticDetails presentationKey={'layer-why:'+id}><summary>Why this result?</summary><p>{description}</p>{state?.reason&&<p>{state.reason}</p>}{state?.computedFor&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify({computedFor:sourceSummary(state.computedFor),currentFor:sourceSummary(state.currentFor)},null,2)}</pre>}</AutomaticDetails>
      </fieldset>;
    })}
  </AutomaticDetails>;
}
