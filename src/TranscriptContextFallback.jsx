import React from 'react';
import OverflowChoice from './SceneOverflowChoice.jsx';
import {transcriptDisplayLabel} from '../shared/transcript-display.js';
import {useTranscriptAuthority} from './use-transcript-authority.js';

export default function TranscriptContextFallback({report,models,scope,canInspect,onSelect,preparation:providedPreparation}){
 const pending=report?.schema==='biolens-transcript-preparation/1',preparation=providedPreparation!==undefined?providedPreparation:report?.preparation!==undefined?report.preparation:pending?null:undefined;
 const authority=useTranscriptAuthority({models,scope,canInspect,onSelect,preparation});
 let ready=preparation===undefined;try{if(preparation)ready=preparation.isCurrent()===true;}catch{}
 if(!report)return null;
 return <aside className="transcript-context-fallback" aria-label="Transcript context fallback" style={{padding:'4px 12px',fontSize:14,color:'#ecedf0',background:'#292e36'}}><p role="status" style={{margin:0}}>{report.models} transcript models overlap the current locus · {report.displayedModels} geometry models · {pending?<>Full transcript part counts: {report.state}. Missing counts do not establish absent annotation.</>:<>{report.geometryParts} of {report.parts} intersecting parts represented by boxes.</>} No clear space for the transcript controls in the 3D viewport.</p><p style={{margin:'4px 0'}}>Choose a current model to inspect its original parts in the Inspector. This does not frame the view unless Ctrl is held.</p><OverflowChoice disabled={!ready} records={models} label={`current transcript models (${models.length})`} recordLabel={transcriptDisplayLabel} onSelect={authority.model}/></aside>;
}
