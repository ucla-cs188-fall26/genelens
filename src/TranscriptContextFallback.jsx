import React from 'react';
import OverflowChoice from './SceneOverflowChoice.jsx';
import {transcriptDisplayLabel} from '../shared/transcript-display.js';
import {useTranscriptAuthority} from './use-transcript-authority.js';
import TranscriptContextHelp from './TranscriptContextHelp.jsx';

export default function TranscriptContextFallback({report,models,scope,canInspect,onSelect,preparation:providedPreparation}){
 const pending=report?.schema==='biolens-transcript-preparation/1',preparation=providedPreparation!==undefined?providedPreparation:report?.preparation!==undefined?report.preparation:pending?null:undefined;
 const authority=useTranscriptAuthority({models,scope,canInspect,onSelect,preparation});
 let ready=preparation===undefined;try{if(preparation)ready=preparation.isCurrent()===true;}catch{}
 if(!report)return null;
 return <aside className="transcript-context-fallback" data-genome-input-owner="transcript-controls" aria-label="Transcript context fallback" style={{padding:'4px 12px',fontSize:14,color:'#ecedf0',background:'#292e36'}}>
  <p role="status" style={{margin:0}}>{report.models} transcript annotations · {report.displayedModels} selected for 3D{pending?` · part counts ${report.state}`:''}</p>
  <p style={{margin:'4px 0'}}>Inspect without moving the camera.</p>
  <OverflowChoice disabled={!ready} records={models} label={`current transcript models (${models.length})`} recordLabel={transcriptDisplayLabel} onSelect={authority.model}/>
  <TranscriptContextHelp models={report.models} displayedModels={report.displayedModels} parts={pending?null:report.parts} geometryParts={pending?null:report.geometryParts} state={report.state} external/>
 </aside>;
}
