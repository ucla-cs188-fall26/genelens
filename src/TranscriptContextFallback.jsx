import React,{useState,useLayoutEffect,useEffect,useCallback} from 'react';
import {createPortal} from 'react-dom';
import OverflowChoice from './SceneOverflowChoice.jsx';
import {transcriptDisplayLabel} from '../shared/transcript-display.js';
import {useTranscriptAuthority} from './use-transcript-authority.js';
import TranscriptContextHelp from './TranscriptContextHelp.jsx';

export default function TranscriptContextFallback({report,models,scope,canInspect,onSelect,preparation:providedPreparation,sceneElement}){
 const pending=report?.schema==='biolens-transcript-preparation/1',preparation=providedPreparation!==undefined?providedPreparation:report?.preparation!==undefined?report.preparation:pending?null:undefined;
 const [portalHost,setPortalHost]=useState(null);
 // A later sibling may attach the scene ref after this layout effect. The
 // passive check resolves that first mount without a global DOM lookup.
 const resolveHost=()=>{const next=sceneElement?.current??null;setPortalHost(previous=>previous===next?previous:next);};
 useLayoutEffect(resolveHost);useEffect(resolveHost);
 const currentCanInspect=useCallback(()=>{const ownsHost=()=>sceneElement===undefined||!!portalHost&&sceneElement.current===portalHost&&portalHost.isConnected!==false;return ownsHost()&&(!canInspect||canInspect())&&ownsHost();},[sceneElement,portalHost,canInspect]);
 const authority=useTranscriptAuthority({models,scope,canInspect:currentCanInspect,onSelect,preparation});
 let ready=preparation===undefined;try{if(preparation)ready=preparation.isCurrent()===true;}catch{}
 if(!report)return null;
 const panel=<aside className="transcript-context-fallback" data-genome-input-owner="transcript-controls" aria-label="Transcript context fallback" data-transcript-panel-placement={sceneElement===undefined?'external':'viewport'}>
  <details><summary>Transcript context</summary><div className="transcript-context-fallback-body">
  <p role="status" style={{margin:0}}>{report.models} transcript annotations · {report.displayedModels} selected for 3D{pending?` · part counts ${report.state}`:''}</p>
  <p style={{margin:'4px 0'}}>Inspect without moving the camera.</p>
  <OverflowChoice disabled={!ready} records={models} label={`current transcript models (${models.length})`} recordLabel={transcriptDisplayLabel} onSelect={authority.model}/>
  <TranscriptContextHelp models={report.models} displayedModels={report.displayedModels} parts={pending?null:report.parts} geometryParts={pending?null:report.geometryParts} state={report.state} external/>
  </div></details>
 </aside>;
 if(sceneElement===undefined)return panel;
 return portalHost&&sceneElement.current===portalHost&&portalHost.isConnected!==false?createPortal(panel,portalHost):null;
}
