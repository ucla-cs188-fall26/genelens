import SequenceEvidenceLayer from './SequenceEvidenceLayer.jsx';
import {useCanonicalTranscriptSpanScene} from './use-canonical-transcript-span-scene.js';
import RecordedSceneConsumer from './RecordedSceneConsumer.js';
import WorkingMacroLayerTiming from './WorkingMacroLayerTiming.js';
import {SceneAnnotationTimingProvider} from './scene-annotation-timing-context.js';
import {EvidencePinProvider} from './evidence-pin-context.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import React, { useMemo, useRef, useState, useLayoutEffect, useInsertionEffect, useCallback, useEffect } from "react";
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from '../shared/automatic-scene-gate.js';
import {beginPhaseRender,endPhaseRender} from '../shared/phase-diagnostic.js';
import {useCommitDiagnostic} from './use-commit-diagnostic.js';
import { Canvas, useFrame, useThree, addAfterEffect } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import {Html,HtmlPortalContext,PresentationBudgetContext,SceneViewInformationProvider} from './ScenePresentationContext.jsx';
import {Chromosomes,ChromosomeOverview} from './SceneChromosomeRenderers.jsx';
import {GeneStructure,Molecule} from './SceneMolecularRenderers.jsx';
import Line from './StableLine.jsx';
import * as THREE from "three";
import { genomicPan } from "../shared/sequence-navigation.js";
import SceneInteraction from "./SceneInteraction.jsx";
import AnnotationIntervalHandles from './AnnotationIntervalHandles.jsx';
import {PINCH_CONTROL_CLEANUP} from '../shared/genomic-pinch.js';
import GraphicsRecoveryNotice from './GraphicsRecoveryNotice.jsx';
import { SceneAnnotations, SceneRecordCard } from "./SceneAnnotations.jsx";
import {savedAnnotationCard} from './saved-annotation-card.js';
import {cardPlacementKey} from '../shared/layout-preferences.js';
import {attachCameraSnapshot} from '../shared/camera-snapshot.js';
import {cameraGesturePose,sameCameraGesturePose} from '../shared/camera-gesture-pose.js';
import {broadSceneFeaturePosition,sceneChromosomeLayout} from '../shared/scene-chromosome-layout.js';
import { localXAtCoordinate } from "./scene-targets.js";
import { initialRenderLoad, observeRenderLoad, presentationBudgets } from '../shared/adaptive-presentation.js';
import {createDemandFrameSampler} from '../shared/demand-frame-sampler.js';
import ViewerProjection from './ViewerProjection.jsx';
import NavigationFrameTiming from './NavigationFrameTiming.jsx';
import SceneEditPreview from './SceneEditPreview.jsx';
import {SceneOrdinarySurfaceContext} from './scene-ordinary-surface-context.js';
function RenderLoadGovernor({onTier}) {
  const {gl,get}=useThree(),load=useRef(initialRenderLoad()),sampler=useRef(null),activeUntil=useRef(performance.now()+2000);
  useLayoutEffect(()=>{
    const current=createDemandFrameSampler({readRoot:get,subscribeAfter:addAfterEffect,isHidden:()=>document.hidden});
    sampler.current=current;
    const reset=()=>current.reset();
    document.addEventListener('visibilitychange',reset);
    gl.domElement.addEventListener('webglcontextlost',reset);
    gl.domElement.addEventListener('webglcontextrestored',reset);
    return()=>{current.dispose();if(sampler.current===current)sampler.current=null;document.removeEventListener('visibilitychange',reset);gl.domElement.removeEventListener('webglcontextlost',reset);gl.domElement.removeEventListener('webglcontextrestored',reset);};
  },[get,gl]);
  useLayoutEffect(()=>{const active=()=>{activeUntil.current=performance.now()+1500;};const node=gl.domElement;for(const type of ['pointermove','pointerdown','wheel'])node.addEventListener(type,active,{passive:true});return()=>{for(const type of ['pointermove','pointerdown','wheel'])node.removeEventListener(type,active);};},[gl]);
  useFrame(()=>{const now=performance.now(),active=now<activeUntil.current,frameMs=sampler.current?.frame(now,{active,hidden:document.hidden});if(frameMs==null)return;const next=observeRenderLoad(load.current,{frameMs,now,active,hidden:document.hidden});if(next.tier!==load.current.tier)onTier(next.tier);load.current=next;});
  return null;
}
function CanonicalTranscriptSpanConsumer({preparation}){useCanonicalTranscriptSpanScene(preparation);return null;}
function CameraFraming({ navigationMeasurement, level, savedCamera, controls, gesture,contentExtent=6,dockOpen=false,dockHeight=28 }) {
  const { camera, size, gl, scene } = useThree();
  useEffect(()=>attachCameraSnapshot(gl.domElement,()=>({camera,target:controls.current?.target,renderer:gl,scene,navigationMeasurement})),[gl,camera,controls,scene,navigationMeasurement]);
  const framedLevel=useRef(level);
  const framedCamera=useRef(undefined);
  useLayoutEffect(() => {
    // Live controls own the pose until pointer release. React snapshots can lag
    // a frame and evidence arrival can change extent during the same drag.
    const levelChanged=framedLevel.current!==level;
    if(levelChanged){framedLevel.current=level;gesture.current=false;}
    if(gesture.current)return;
    const aspect=Math.max(.2,size.width/Math.max(1,size.height));
    const distance=Math.max(level==="genome"?32:19,(contentExtent+.5)/Math.tan(THREE.MathUtils.degToRad(camera.fov/2)),12.5/(Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*aspect));
    const valid=savedCamera?.position?.length===3&&savedCamera?.target?.length===3&&
      [...savedCamera.position,...savedCamera.target].every(Number.isFinite);
    const cameraKey=JSON.stringify(savedCamera||null);
    if(levelChanged||framedCamera.current!==cameraKey){
      if(valid)camera.position.fromArray(savedCamera.position);
      else camera.position.set(0, .5, distance);
      const target=valid?new THREE.Vector3().fromArray(savedCamera.target):new THREE.Vector3();
      camera.lookAt(target);
      if(controls.current){controls.current.target.copy(target);controls.current.update();}
      framedCamera.current=cameraKey;
    }
    const reserved=dockOpen?size.height*Math.min(.5,Math.max(.2,dockHeight/100)):0;
    if(reserved)camera.setViewOffset(size.width,size.height,0,reserved/2,size.width,size.height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }, [camera, level, size.width, size.height, controls,contentExtent,dockOpen,dockHeight,
    savedCamera?.position?.[0],savedCamera?.position?.[1],savedCamera?.position?.[2],
    savedCamera?.target?.[0],savedCamera?.target?.[1],savedCamera?.target?.[2]]);
  return null;
}
function StudioGrid({light=false}){
  // Static axis endpoints must not recreate StableLine geometry on scene edits.
  const axes=useMemo(()=>[[[-40,0,-4],[40,0,-4]],[[0,-40,-4],[0,40,-4]]],[]);
  const geometry=useMemo(()=>{
    const positions=[];
    for(let n=-40;n<=40;n+=2){positions.push(-40,n,-4,40,n,-4,n,-40,-4,n,40,-4);}
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));return g;
  },[]);
  useLayoutEffect(()=>()=>geometry.dispose(),[geometry]);
  return <group>
    <lineSegments geometry={geometry} userData={{diagnosticRole:'decorative-grid'}}><lineBasicMaterial color={light?"#8d9cab":"#3f474f"} transparent opacity={light?.24:.2} depthWrite={false}/></lineSegments>
    <Line points={axes[0]} userData={{diagnosticRole:'decorative-grid'}} color="#725350" transparent opacity={.35} lineWidth={1}/>
    <Line points={axes[1]} userData={{diagnosticRole:'decorative-grid'}} color="#4c6756" transparent opacity={.35} lineWidth={1}/>
  </group>;
}
export default function GenomeScene(props) {
  const phaseRender=beginPhaseRender(globalThis.window,'GenomeScene');
  useCommitDiagnostic('GenomeScene');
  const cardPlacementProps=(feature,location=props.state)=>{const key=cardPlacementKey(props.workspaceId,feature,location);return {placementOwner:key,placement:props.view.cardPositions?.[key],onPlacementChange:props.onCardPlacementChange?position=>props.onCardPlacementChange(key,position):undefined};};
  const [renderTier,setRenderTier]=useState('full');
  const [lost, setLost] = useState(false);
  const [interactiveReady,setInteractiveReady]=useState(false);
  const canvasRegistration=useRef(null),canvasLifetime=useRef(null),canvasCallbacks=useRef(null);
  const canvasIncarnation=useMemo(()=>({active:false}),[lost]);
  const retireCanvasRegistration=useCallback(registration=>{
    if(!registration)return;
    registration.active=false;
    registration.canvas.removeEventListener('biolens-interaction-ready',registration.ready);
    registration.canvas.removeEventListener('webglcontextlost',registration.lost);
    if(canvasRegistration.current===registration)canvasRegistration.current=null;
  },[]);
  // Ref-only commit authority precedes descendant layout cleanup/disposal.
  // A lost branch and an unmounted scene both retire their exact canvas; an
  // earlier cleanup can never revoke a later retry registration or ABA mount.
  useInsertionEffect(()=>{
    const lifetime=canvasIncarnation;lifetime.active=!lost;canvasLifetime.current=lifetime;
    return()=>{
      lifetime.active=false;
      if(canvasRegistration.current?.lifetime===lifetime)retireCanvasRegistration(canvasRegistration.current);
      if(canvasLifetime.current===lifetime)canvasLifetime.current=null;
    };
  },[canvasIncarnation,lost,retireCanvasRegistration]);
  useInsertionEffect(()=>{canvasCallbacks.current={onContextLost:props.onContextLost};});
  const onCanvasCreated=useCallback(({gl})=>{
    const lifetime=canvasIncarnation;
    if(canvasLifetime.current!==lifetime||!lifetime.active)return;
    retireCanvasRegistration(canvasRegistration.current);
    const registration={canvas:gl.domElement,lifetime,active:true,ready:null,lost:null};
    const owns=()=>registration.active&&lifetime.active&&canvasLifetime.current===lifetime&&canvasRegistration.current===registration;
    registration.ready=()=>{if(owns())setInteractiveReady(true);};
    registration.lost=event=>{
      if(!owns())return;
      event.preventDefault();retireCanvasRegistration(registration);
      setInteractiveReady(false);setLost(true);canvasCallbacks.current?.onContextLost?.();
    };
    canvasRegistration.current=registration;
    registration.canvas.addEventListener('biolens-interaction-ready',registration.ready,{once:true});
    registration.canvas.addEventListener('webglcontextlost',registration.lost,{once:true});
    setInteractiveReady(registration.canvas.dataset.interactionReady==='true');
  },[canvasIncarnation,retireCanvasRegistration]);
  const [record,setRecord]=useState(null);
  const [candidates,setCandidates]=useState([]);
  const [comparisons,setComparisons]=useState(()=>props.view.pinnedCards||[]);
  const recordPosition=useRef(null);
  const recordAnchorCoordinate=useRef(null);
  const recordProjectionContext=useRef(null);
  const projectionLifetime=useRef(null);
  const controls=useRef();
  const cameraGesture=useRef(false),cameraGestureOrigin=useRef(null), recentering=useRef(false);
  const htmlPortal=useRef();
  const hoverTimer=useRef();
  const hoverOwnerRef=useRef(null);
  const hoverOwnerKey=JSON.stringify([props.workspaceId,props.userId,props.state.genome,props.state.chrom,props.state.start,props.state.sequenceRevision?.id,props.isLive]);
  if(hoverOwnerRef.current?.key!==hoverOwnerKey)hoverOwnerRef.current={key:hoverOwnerKey};
  const hoverOwner=hoverOwnerRef.current;
  const delayedHover=useCallback(feature=>{if(hoverOwnerRef.current!==hoverOwner)return;clearTimeout(hoverTimer.current);hoverTimer.current=null;if(!feature)props.onHover?.(null);else{const timer=setTimeout(()=>{if(hoverOwnerRef.current!==hoverOwner||hoverTimer.current!==timer)return;hoverTimer.current=null;if(automaticGateCurrent(feature[AUTOMATIC_PRESENTATION_GATE]))props.onHover?.(feature);},300);hoverTimer.current=timer;}},[props.onHover,hoverOwner]);
  useLayoutEffect(()=>{hoverOwnerRef.current=hoverOwner;props.onHover?.(null);return()=>{clearTimeout(hoverTimer.current);hoverTimer.current=null;if(hoverOwnerRef.current===hoverOwner)hoverOwnerRef.current=null;};},[hoverOwner]);
  const evidencePinScope=JSON.stringify([props.userId,props.workspaceId]);
  const evidencePinSourceOwner=useMemo(()=>({}),[props.userId,props.workspaceId,props.historyIndex,props.isLive,props.state.genome,props.state.chrom,props.state.start,props.state.sequence,props.state.sequenceRevision?.id,props.state.browsingReference,declaredSourceVersion(props.state),props.data?.genome,props.data?.chrom,declaredSourceVersion(props.data||{}),props.strand]);
  const isCurrentEvidencePresentation=useCallback(()=>{if(!props.readSceneCardContext)return true;const current=props.readSceneCardContext();return !!current&&current.workspaceId===props.workspaceId&&current.userId===props.userId&&current.historyIndex===props.historyIndex;},[props.readSceneCardContext,props.workspaceId,props.userId,props.historyIndex]);
  const annotationTimingOwner=useMemo(()=>({}),[evidencePinSourceOwner,props.state.annotations,props.state.freeformAnnotations,props.view.center,props.view.span,props.strand]);
  const level = props.sceneLevel || (props.view.span >= 5000000 ? "genome" : "sequence");
  const broadFeaturePosition=feature=>broadSceneFeaturePosition(feature,props.state,props.chromosomes,level);
  // World points belong to a particular biological display geometry, not to
  // the card's independent screen placement or camera pose.
  const projectionGeometry=JSON.stringify([level,props.state.genome,props.state.chrom,props.state.start,props.state.sequence.length,props.state.sequenceRevision?.id,
    level==='sequence'?[!!props.geneView,(props.data?.tracks||[]).filter(track=>props.state.overlays[track.kind]!==false&&props.state.overlays[track.id]!==false).map(track=>track.id)]:sceneChromosomeLayout(props.state,props.chromosomes).displayed.map(chrom=>[chrom.name,chrom.size])]);
  if(!projectionLifetime.current)projectionLifetime.current={instance:globalThis.crypto.randomUUID(),geometry:projectionGeometry,generation:0};
  else if(projectionLifetime.current.geometry!==projectionGeometry){projectionLifetime.current.geometry=projectionGeometry;projectionLifetime.current.generation++;}
  // A return to equal geometry is a new lifetime, not permission to revive an
  // old picked point. Serialized pins from another mount also cannot match.
  const projectionContext=JSON.stringify([projectionLifetime.current.instance,projectionLifetime.current.generation]);
  const cardActionOwner=useMemo(()=>({}),[props.workspaceId,props.userId,props.historyIndex,props.annotationDocument,projectionContext]);
  const committedCardActionOwner=useRef(null);
  useLayoutEffect(()=>{committedCardActionOwner.current=cardActionOwner;return()=>{if(committedCardActionOwner.current===cardActionOwner)committedCardActionOwner.current=null;};},[cardActionOwner]);
  const ownsCardAction=()=>{
    if(committedCardActionOwner.current!==cardActionOwner)return false;
    if(!props.readSceneCardContext)return true;
    const current=props.readSceneCardContext();
    return !!current&&current.workspaceId===props.workspaceId&&current.userId===props.userId&&current.historyIndex===props.historyIndex&&current.documentState===props.annotationDocument;
  };
  useLayoutEffect(()=>{setRecord(null);setCandidates(previous=>previous.length?[]:previous);},[props.state.genome,props.state.chrom,props.state.start]);
  useLayoutEffect(()=>{setComparisons(props.view.pinnedCards||[]);},[props.view.pinnedCards]);
  useLayoutEffect(()=>{
    const feature=props.selectedFeature;
    // Native caret updates must still close a feature card, but an already
    // empty candidate list must not force another synchronous pre-paint render.
    if(!feature||feature.kind==="Selection"){setRecord(null);setCandidates(previous=>previous.length?[]:previous);return;}
    if(!Number.isFinite(feature.start)||!Number.isFinite(feature.end))return;
    setRecord(feature);
    if(feature!==record){
      const row=(props.data?.tracks||[]).filter(track=>props.state.overlays[track.kind]!==false&&props.state.overlays[track.id]!==false).findIndex(track=>track.id===feature.track);
      recordPosition.current=level!=="sequence"?broadFeaturePosition(feature):[localXAtCoordinate((feature.start+feature.end)/2,props.view),row<0?0:props.geneView?-1.65-row*.72:-3-row*.8,0];
      recordAnchorCoordinate.current=(feature.start+feature.end)/2;
      recordProjectionContext.current=projectionContext;
    }
  },[props.selectedFeature]);
  const selectFeature=(feature,anchor)=>{setRecord(feature);setCandidates(anchor?.candidates||[]);recordPosition.current=anchor?.world||(level!=="sequence"?broadFeaturePosition(feature):[localXAtCoordinate((feature.start+feature.end)/2,props.view),0,0]);recordAnchorCoordinate.current=anchor?.world&&level==='sequence'?props.view.center+anchor.world[0]*(props.strand==='-'?-1:1)*props.view.span/22:(feature.start+feature.end)/2;recordProjectionContext.current=projectionContext;props.onSelect?.(feature,{zoom:anchor?.zoom===true});};
  const changeComparisons=next=>{if(!ownsCardAction())return;setComparisons(next);props.onPinnedCardsChange?.(next);};
  const pinRecord=feature=>{
    if(!ownsCardAction())return;
    const current=props.readSceneCardContext?.();
    const saved=savedAnnotationCard(feature,{workspaceId:props.workspaceId,documentState:current?.documentState??props.annotationDocument});
    if(saved){if(!saved.presentationRecord)return;feature=saved.presentationRecord;}
    const assembly=feature.anchor?.assembly||feature.genome||props.state.genome,chrom=feature.anchor?.contig||feature.chrom||props.state.chrom;
    const key=[assembly,chrom,feature.id||feature.name,feature.track,feature.start,feature.end].join(":");
    const snapshot={key,record:feature,position:recordLocation(feature,recordPosition.current,recordAnchorCoordinate.current,recordProjectionContext.current),anchorCoordinate:recordAnchorCoordinate.current,projectionContext,assembly,chrom};
    changeComparisons([...comparisons.filter(item=>item.key!==key),snapshot].slice(-10));setRecord(null);setCandidates([]);
  };
  const recordLocation=(feature,position,anchorCoordinate,capturedProjection)=>{
    const coordinate=Number.isFinite(anchorCoordinate)?anchorCoordinate:(feature.start+feature.end)/2,compatible=capturedProjection===projectionContext;
    if(level!=='sequence')return compatible&&position?position:broadFeaturePosition({...feature,start:coordinate,end:coordinate});
    const row=(props.data?.tracks||[]).filter(track=>props.state.overlays[track.kind]!==false&&props.state.overlays[track.id]!==false).findIndex(track=>track.id===feature.track);
    return [localXAtCoordinate(coordinate,props.view)*(props.strand==='-'?-1:1),compatible?(position?.[1]||0):row<0?0:props.geneView?-1.65-row*.72:-3-row*.8,compatible?(position?.[2]||0):0];
  };
  const annotationCard=record?savedAnnotationCard(record,{workspaceId:props.workspaceId,documentState:props.annotationDocument}):null;
  return endPhaseRender(phaseRender,lost ? (
    <div className="scene-fallback">
      <p>3D context unavailable. Your working sequence and draft remain available in the conventional editor.</p>
      <GraphicsRecoveryNotice onKeep={props.onKeepConventional}/>
      <button onClick={()=>props.onContextLost?.()}>Open conventional browser</button>
      <button onClick={()=>{setLost(false);props.onContextRestored?.();}}>Retry 3D</button>
    </div>
  ) : (
    <EvidencePinProvider scope={evidencePinScope} sourceOwner={evidencePinSourceOwner} isCurrent={isCurrentEvidencePresentation}><SceneAnnotationTimingProvider owner={annotationTimingOwner} isCurrent={isCurrentEvidencePresentation}><SceneOrdinarySurfaceContext.Provider value={props.evidenceOrdinarySurface}>
    <HtmlPortalContext.Provider value={htmlPortal}>
    <PresentationBudgetContext.Provider value={presentationBudgets[renderTier]}>
    <SceneViewInformationProvider>
    {renderTier!=='full'&&<div role="status" data-render-tier={renderTier} style={{position:'absolute',left:65,bottom:22,zIndex:6,fontSize:11,pointerEvents:'none'}}>Rendering: {renderTier} detail · scheduling load adaptation; scientific data and exact targets unchanged</div>}
    <div ref={htmlPortal} data-scene-html-portal style={{position:"absolute",inset:0,pointerEvents:"none",zIndex:4,isolation:"isolate"}}/>
    {!interactiveReady&&<div role="status" style={{position:"absolute",inset:0,zIndex:7,display:"grid",placeItems:"center",background:props.view.theme==="light"?"#e8edf3":"#252a30",pointerEvents:"auto"}}>Loading interactive 3D view…</div>}
    {/* ResizeObserver also uses react-use-measure's scroll callback; avoid
        Fiber's default 50ms delay leaving layout projection stale. */}
    <Canvas
      style={{visibility:interactiveReady?"visible":"hidden"}}
      resize={{debounce:{scroll:0,resize:0}}}
      frameloop="demand"
      camera={{ position: [0, 2, 21], fov: 36 }}
      dpr={[1, presentationBudgets[renderTier].dpr]}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      onCreated={onCanvasCreated}
    >
      <CanonicalTranscriptSpanConsumer preparation={props.transcriptPreparation}/>
      <RecordedSceneConsumer publishers={props.recordedInspectionPublishers} receiver={props.recordedDisplayReceiver} displayReceipt={props.recordedDisplayReceipt} resumeReceipt={props.recordedResumeReceipt}/>
      <RenderLoadGovernor onTier={setRenderTier}/>
      <NavigationFrameTiming measurement={props.navigationMeasurement}/>
      <ViewerProjection controls={controls} register={props.registerViewerProjection} owner={props.viewerNavigationOwner} view={props.view} strand={props.strand} level={level} state={props.state} chromosomes={props.chromosomes}/>
      <color attach="background" args={[props.view.theme==="light"?"#e8edf3":"#252a30"]}/>
      <StudioGrid light={props.view.theme==="light"}/>
      <ambientLight intensity={1.1} />
      <directionalLight position={[8, 10, 12]} intensity={2.2} />
      <directionalLight position={[-10,-3,5]} color="#b0c9ed" intensity={.65}/>
      <group scale={[props.strand==="-"&&level==="sequence"?-1:1,1,1]}>
      <SequenceEvidenceLayer {...props} enabled={level==='sequence'} onSelect={selectFeature} onHover={delayedHover}>{({evidence,guides})=><WorkingMacroLayerTiming source={props.workingGeneOverviewSource} readers={props.navigationLayerReaders} measurement={props.navigationMeasurement} level={level} state={props.state}>{level === "genome" ? (
        <Chromosomes {...props} onSelect={selectFeature}/>
      ) : props.sceneLevel === "chromosome" ? (
        <ChromosomeOverview {...props} onSelect={selectFeature}/>
      ) : props.geneView ? (
        <GeneStructure {...props} stagedEvidence={evidence} onHover={delayedHover} onSelect={selectFeature}/>
      ) : (
        <Molecule {...props} stagedEvidence={evidence} guideComplexes={guides} onHover={delayedHover} onSelect={selectFeature} />
      )}
      </WorkingMacroLayerTiming>}</SequenceEvidenceLayer>
      {props.intendedEdit&&<SceneEditPreview intendedEdit={props.intendedEdit} view={props.view} state={props.state} chromosomes={props.chromosomes} level={level} strand={props.strand}/>}
      </group>
      <SceneInteraction {...props} sceneLevel={level} controls={controls} Html={Html} enabled={level==="sequence"&&!props.readOnly||props.interactionMode==='highlight'}/>
      {level==='sequence'&&<AnnotationIntervalHandles {...props} Html={Html}/>}
      {level==="sequence"&&<SceneAnnotations {...props} Html={Html} onSelect={selectFeature}/>}
      {record&&<SceneRecordCard actionOwner={cardActionOwner} isCurrentAction={ownsCardAction} {...cardPlacementProps(record)} title={annotationCard?.title} presentationRecord={annotationCard?.presentationRecord} pinAvailable={!annotationCard||!!annotationCard.presentationRecord} recordStatus={annotationCard?.status} focusAvailable={!annotationCard||!!annotationCard.focusTarget} protectSequence={level==='sequence'&&!props.geneView} record={record} position={recordLocation(record,recordPosition.current,recordAnchorCoordinate.current,recordProjectionContext.current)} Html={Html} candidates={candidates} onChoose={feature=>selectFeature(feature)} onPin={pinRecord} onClose={()=>{setRecord(null);setCandidates([]);}} onFrame={feature=>props.onFocusRecord?.(feature,{resolveSaved:true})} onInspect={props.onInspect||props.onSelect}/>}
      {comparisons.slice(0,2).map((item,index)=><SceneRecordCard actionOwner={cardActionOwner} isCurrentAction={ownsCardAction} {...cardPlacementProps(item.record,{genome:item.assembly,chrom:item.chrom})} protectSequence={level==='sequence'&&!props.geneView} key={item.key} record={item.record} position={recordLocation(item.record,item.position,item.anchorCoordinate,item.projectionContext)} Html={Html} pinned cardIndex={index+1} anchorAvailable={item.assembly===props.state.genome&&item.chrom===props.state.chrom} anchorLabel={`${item.assembly} ${item.chrom}`} onClose={()=>changeComparisons(comparisons.filter(other=>other.key!==item.key))} onFrame={feature=>props.onFocusRecord?.({...feature,genome:item.assembly,chrom:item.chrom})} onInspect={props.onInspect||props.onSelect}/>)}
      {comparisons.length>2&&<Html fullscreen style={{pointerEvents:"none"}}><details className="scene-comparison-stack" style={{position:"absolute",right:16,bottom:64,pointerEvents:"auto",background:"var(--panel-surface,#252a30)",padding:10}}><summary>{comparisons.length-2} more pinned comparisons</summary>{comparisons.slice(2).map(item=><button key={item.key} onClick={()=>changeComparisons([item,...comparisons.filter(other=>other.key!==item.key)])}>{item.record.name||item.record.kind}</button>)}</details></Html>}
      <OrbitControls
        key={level}
        ref={controls}
        onStart={()=>{cameraGesture.current=true;cameraGestureOrigin.current={pose:cameraGesturePose(controls.current),onCameraChange:props.onCameraChange};}}
        onChange={()=>{
          const control=controls.current;
          if(!cameraGesture.current||recentering.current||level!=="sequence"||!control||!props.onGenomicPan)return;
          const shift=control.target.x;
          if(Math.abs(shift)<1e-7)return;
          // Move the genomic window, not the finite DNA mesh off screen. Keep
          // the orbit direction/distance and vertical framing unchanged.
          recentering.current=true;
          control.target.x-=shift;
          control.object.position.x-=shift;
          control.update();
          props.onGenomicPan(genomicPan(shift,props.view.span,props.strand),{
            position:control.object.position.toArray(),target:control.target.toArray(),
          });
          recentering.current=false;
        }}
        onEnd={()=>{
          const completedGesture=cameraGesture.current;
          const admitted=cameraGestureOrigin.current,origin=admitted?.pose;cameraGestureOrigin.current=null;
          cameraGesture.current=false;
          if(controls.current?.[PINCH_CONTROL_CLEANUP]===true)return;
          if(!completedGesture)return;
          if(!["orbit","inspect","select",undefined].includes(props.interactionMode)||!controls.current)return;
          const pose=cameraGesturePose(controls.current);
          if(!origin||!pose||origin.control!==controls.current||sameCameraGesturePose(origin,pose))return;
          admitted.onCameraChange?.({position:[...pose.position],target:[...pose.target]});
        }}
        enabled={["orbit","inspect","select",undefined].includes(props.interactionMode)}
        enableZoom={false}
        enablePan
        enableRotate
        enableDamping={false}
        mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }}
      />
      <CameraFraming navigationMeasurement={props.navigationMeasurement} level={level} savedCamera={props.view.camera} controls={controls} gesture={cameraGesture} dockOpen={props.view.dockOpen} dockHeight={props.view.dockHeight} contentExtent={props.geneView?Math.max(6,3.2+(props.data?.tracks||[]).filter(track=>track.kind!=="genes"&&props.state.overlays[track.kind]!==false&&props.state.overlays[track.id]!==false).length*.72):6}/>
    </Canvas>
    </SceneViewInformationProvider>
    </PresentationBudgetContext.Provider>
    </HtmlPortalContext.Provider>
    </SceneOrdinarySurfaceContext.Provider></SceneAnnotationTimingProvider></EvidencePinProvider>
  ));
}
