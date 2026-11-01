import React,{useContext,useMemo,useRef} from 'react';
import {PresentationBudgetContext} from './ScenePresentationContext.jsx';
import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {useReducedMotion} from './use-reduced-motion.js';
import {EvidenceLanes} from './SceneEvidenceRenderers.jsx';
import {useStagedSceneEvidence} from './use-staged-scene-evidence.js';
import {displayedGuideComplexes} from '../shared/guide-presentation.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
// One Canvas child owns evidence presentation through the supported sequence
// renderer switch. Biological geometry/scientific projections remain separate.
export default function SequenceEvidenceLayer({enabled=true,geneView=false,children,prepareSignalObservation,state,view,data,workspaceId,userId,historyIndex=null,isLive=true,strand='+',selectedFeature,transcriptPreparation,projectionScheduler,onSelect,onHover,onNavigate}){
 const lanes=useRef(),invalidate=useThree(value=>value.invalidate),systemReducedMotion=useReducedMotion(),reducedMotion=view.reducedMotion||systemReducedMotion;
 useFrame((_,delta)=>{if(!lanes.current)return;const target=geneView?0:view.rotation||0;lanes.current.rotation.x=geneView||reducedMotion?target:THREE.MathUtils.damp(lanes.current.rotation.x,target,8,delta);if(Math.abs(lanes.current.rotation.x-target)>.001)invalidate();});
 const budget=useContext(PresentationBudgetContext),min=view.center-view.span/2,max=view.center+view.span/2;
 const owner=useMemo(()=>Object.freeze({}),[workspaceId,userId,historyIndex,isLive,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,state.browsingReference,declaredSourceVersion(state),data?.genome,data?.chrom,declaredSourceVersion(data||{}),strand]);
 const guides=useMemo(()=>enabled&&!geneView?displayedGuideComplexes(state,min,max):null,[enabled,geneView,state.analyses,state.overlays,state.chrom,min,max]);
 const evidence=useStagedSceneEvidence({owner,enabled,prepareSignalObservation,tracks:data?.tracks,overlays:state.overlays,min,max,limit:budget.evidenceBins,displayedGuides:geneView?undefined:guides?.displayed,selected:selectedFeature,excludeGenes:geneView||transcriptPreparation!==undefined,fullOverflow:geneView,maximaById:!geneView,scheduler:projectionScheduler,presentationKey:geneView?'gene':'ordinary'});
 return <>{children({evidence,guides})}{enabled&&<group ref={lanes} rotation={geneView?[0,0,0]:undefined}><EvidenceLanes tracks={evidence.tracks} observationOwnerFor={evidence.observationOwnerFor} requestObservation={evidence.requestObservation} acknowledgeObservation={evidence.acknowledgeObservation} visualGateFor={evidence.visualGateFor} projectionGateFor={evidence.gateFor} isProjectionCurrent={evidence.isCurrent} selectedFeature={selectedFeature} baseY={geneView?-1.65:-3} rowSpacing={geneView ? .72 : .8} min={min} max={max} center={view.center} span={view.span} onSelect={onSelect} onHover={onHover} onNavigate={onNavigate}/></group>}</>;
}
