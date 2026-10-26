import React from 'react';
import {useAutomaticDetail} from './automatic-result-presentation-context.js';
import {SettingsControl,useSettingsDisclosure} from './settings-destination-context.js';

const descriptions={
  motifs:'Actual sequence, selected motif collection/version, score threshold, fixed background and boundary coverage determine this prediction.',
  orfs:'Actual sequence, genetic code, strand/frame, start/stop, minimum length and circularity determine ORF candidates.',
  guides:'Actual sequence, exact target and configured nuclease/PAM geometry determine local candidates. This is not an off-target search.',
  primers:'Actual sequence, exact target, primer length and genomic or spliced-transcript template determine geometry. Specificity is not established.',
  transcripts:'Source-to-working base identities, loaded transcript models, CDS phase, genetic code and pinned reference flanks determine consequences.',
};
const sourceSummary=source=>source?{...source,sequence:undefined,sequenceLength:source.sequence?.length}:null;

function LayerWhy({id,description,state,ready}){
  const detail=useAutomaticDetail('layer-why:'+id);
  useSettingsDisclosure({ids:['settings.automatic.'+id+'.why'],open:detail.open,onOpen:()=>detail.setOpen(true)});
  return <details {...detail}><SettingsControl id={'settings.automatic.'+id+'.why'} ready={ready&&detail.open}><summary>Why this result?</summary></SettingsControl><p>{description}</p>{state?.reason&&<p>{state.reason}</p>}{state?.computedFor&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify({computedFor:sourceSummary(state.computedFor),currentFor:sourceSummary(state.currentFor)},null,2)}</pre>}</details>;
}

export default function AnalysisLayerControls({settings,states={},onChange,onRun,disabled=false}) {
  const detail=useAutomaticDetail('layer-controls');
  const globalPauseReason='Local refresh is paused globally. Resume local refresh before using individual refresh controls.';
  useSettingsDisclosure({ids:Object.keys(descriptions).flatMap(id=>['pause','run','why'].map(action=>'settings.automatic.'+id+'.'+action)),open:detail.open,onOpen:()=>detail.setOpen(true)});
  return <details {...detail}><summary>Individual analysis refresh controls</summary>
    <p>Pausing a layer stops its automatic refresh. When local refresh is not globally paused, Run now requests one local computation even if this individual layer is paused; it never submits an external job. Results from changed inputs must be refreshed before they apply.</p>
    {Object.entries(descriptions).map(([id,description])=>{
      const control=settings.layers?.[id]||{},state=states[id];
      const enabled=id==='transcripts'||settings[id];
      const update=patch=>onChange({layers:{...settings.layers,[id]:{...control,...patch}}});
      return <fieldset key={id}><legend>{id}</legend>
        <span role="status">{!enabled?'disabled':state?.status||(control.paused?'paused':'waiting')}</span>
        <SettingsControl id={'settings.automatic.'+id+'.pause'} ready={detail.open} unavailableReason={disabled?(settings.paused?globalPauseReason:'Local analysis controls are unavailable.'):'Enable this layer to change its refresh policy.'}><button disabled={disabled||!enabled} onClick={()=>update({paused:!control.paused})}>{control.paused?'Resume':'Pause'} {id}</button></SettingsControl>
        <SettingsControl id={'settings.automatic.'+id+'.run'} ready={detail.open} unavailableReason={disabled?(settings.paused?globalPauseReason:'Local analysis execution is unavailable.'):'Enable this layer before requesting a computation.'}><button disabled={disabled||!enabled} onClick={()=>onRun(id)}>Run {id} now</button></SettingsControl>
        <LayerWhy id={id} description={description} state={state} ready={detail.open}/>
      </fieldset>;
    })}
  </details>;
}
