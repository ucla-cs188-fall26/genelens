import {acknowledgeDetachedObservation} from './scene-observation-ref-ack.js';
import {automaticMotifPresentationColor,isGeneratedAutomaticMotifTrack,AUTOMATIC_MOTIF_SWATCH_STYLE} from '../shared/automatic-motif-presentation.js';
import {secondaryPointerActivation,framingActivation} from '../shared/platform-shortcuts.js';
import {useEvidencePins} from './evidence-pin-context.js';
import React,{useRef,useState,useMemo,useCallback,useLayoutEffect,useContext} from 'react';
import {SceneOrdinarySurfaceContext} from './scene-ordinary-surface-context.js';
import {useThree,useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {Html} from './ScenePresentationContext.jsx';
import Line from './StableLine.jsx';
import OverflowChoice from './SceneOverflowChoice.jsx';
import {useCommittedEvent} from './use-committed-event.js';
import {useAutomaticSceneGate} from './use-automatic-scene-gate.js';
import {useAutomaticDOMGate} from './use-automatic-dom-gate.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent,guardAutomaticRaycast,bindAutomaticSceneGate} from '../shared/automatic-scene-gate.js';
import {primerPresentationColor} from '../shared/primer-pair-selection.js';
import {normalizedSignal} from './track-projection.js';
import {evidenceLegend,evidenceSpatialTitle} from './evidence-legend.js';
import {independentSignalScales} from '../shared/shared-signal-scale.js';
import {evidenceLanePage} from '../shared/evidence-lane-pages.js';
import {combinedPresentationGate,sourceVisibilityGate} from '../shared/combined-presentation-gate.js';
import {bindSelectedEvidenceRecord} from '../shared/evidence-selected-source.js';

const colors = {
  genes: "#66dfb1",
  acetylation: "#d2a5fa",
  methylation: "#f3b776",
  conservation: "#71baf5",
  custom: "#b4bece",
};
const unavailableObservedDOMGate=Object.freeze({isCurrent:()=>false,subscribe:()=>()=>{}});
// Caption binding commits in the actual Html DOM root, separately from Canvas.
function EvidenceSpatialTitle({track,visualGate}){
 // The caption follows the lane's own visibility (as the lane group does), not the
 // per-window viewport gate, so it stays put while a new zoom/pan window prepares.
 // Scientific controls keep their separate viewport-bound gate.
 const domGate=visualGate??sourceVisibilityGate(track[AUTOMATIC_PRESENTATION_GATE]);
 const ref=useMemo(()=>{let cleanup=null;return node=>{
  cleanup?.();cleanup=null;if(!node)return;
  const borrow=visualGate?.captureDOM?.(),bound=typeof visualGate?.captureDOM==='function'?borrow??unavailableObservedDOMGate:domGate;
  let unbind;try{unbind=bindAutomaticSceneGate(bound,{elements:[node]});}catch(error){borrow?.release();throw error;}
  let active=true;const release=()=>{if(!active)return;active=false;unbind();borrow?.release();if(cleanup===release)cleanup=null;};cleanup=release;return release;
 };},[domGate]);
 return <span ref={ref} className="scene-evidence-spatial-title">{isGeneratedAutomaticMotifTrack(track)&&<span aria-hidden="true" data-generated-motif-swatch="" style={AUTOMATIC_MOTIF_SWATCH_STYLE}/>}{evidenceSpatialTitle(track)}{track.observation==='observed-updating'&&<span> (observed / updating)</span>}</span>;
}
function EvidenceLane({track,projectionGate,visualGate,observationToken,requestObservation,acknowledgeObservation,row,min,max,center,span,baseY,rowSpacing,onSelect,onHover,onNavigate}){
  const group=useRef(),gate=useMemo(()=>combinedPresentationGate(track[AUTOMATIC_PRESENTATION_GATE],projectionGate),[track[AUTOMATIC_PRESENTATION_GATE],projectionGate]),overflow=useAutomaticDOMGate(gate);
  const committedHost=useRef(null);
  const attachGroup=useMemo(()=>{let cleanup=null;return object=>{
   cleanup?.();cleanup=null;if(!object)return;
   const entry={object,token:observationToken};committedHost.current=entry;group.current=object;
   let active=true;const release=()=>{if(!active)return;active=false;if(committedHost.current===entry)committedHost.current=null;if(group.current===object)group.current=null;acknowledgeDetachedObservation(object,entry.token,()=>committedHost.current,acknowledgeObservation);};
   cleanup=release;return release;
  };},[observationToken,acknowledgeObservation]);
  useAutomaticSceneGate(visualGate??sourceVisibilityGate(track[AUTOMATIC_PRESENTATION_GATE]),group);
  useLayoutEffect(()=>observationToken&&requestObservation?requestObservation(observationToken):undefined,[observationToken,requestObservation]);
  const select=(record,...args)=>{if(automaticGateCurrent(gate))onSelect?.(bindSelectedEvidenceRecord(record,track),...args);},navigate=(...args)=>{if(automaticGateCurrent(gate))onNavigate?.(...args);};
  return <group ref={attachGroup}>
    <TrackInstances track={track} projectionGate={projectionGate} visualGate={visualGate} row={row} baseY={baseY} rowSpacing={rowSpacing} min={min} max={max} center={center} span={span} onSelect={onSelect} onHover={onHover}/>
    <Html position={[-11,baseY-row*rowSpacing+.38,.7]} style={{pointerEvents:"none",color:primerPresentationColor(track,colors[track.kind]||colors.custom)}}><EvidenceSpatialTitle track={track} visualGate={visualGate}/></Html>
    {track.overflow?.length>0&&<Html position={[0,baseY-row*rowSpacing,.7]} center><span ref={overflow}><OverflowChoice records={track.overflow} label={`${track.visibleCount} ${track.label||track.kind} records · ${track.features.length} displayed`} onSelect={select} onNavigate={navigate}/></span></Html>}
  </group>;
}
function CollapsedEvidenceLabel({track}){const element=useAutomaticDOMGate(track[AUTOMATIC_PRESENTATION_GATE]);return <span ref={element}>{track.label||track.id}: {track.visibleCount} records; </span>;}
function CollapsedEvidenceOption({track}){const element=useAutomaticDOMGate(track[AUTOMATIC_PRESENTATION_GATE]);return <option ref={element} value={track.id}>{track.label||track.id}</option>;}
function EvidenceLegendDetails({track}){const element=useAutomaticDOMGate(track[AUTOMATIC_PRESENTATION_GATE]);return <section ref={element} className="scene-evidence-legend" aria-label={`Evidence legend ${track.id}`}><strong>{isGeneratedAutomaticMotifTrack(track)&&<span aria-hidden="true" data-generated-motif-swatch="" style={AUTOMATIC_MOTIF_SWATCH_STYLE}/>}{track.label||track.id}</strong><p>{evidenceLegend(track)}</p></section>;}
export function EvidenceLanes({tracks,projectionGateFor,isProjectionCurrent,observationOwnerFor,requestObservation,acknowledgeObservation,visualGateFor,onSelect,onHover,onNavigate,selectedFeature,min,max,center,span,baseY=-3,rowSpacing=.8}){
  const ordinarySurface=useContext(SceneOrdinarySurfaceContext);
  const {pinned,setPinned}=useEvidencePins();
  const [navigation,setNavigation]=useState({page:0,selectedTrack:null});
  const {camera,gl}=useThree(),controls=useRef(),screenPanel=useRef(),direction=useMemo(()=>new THREE.Vector3(),[]);
  const placeControls=useCallback(node=>{
    if(!node)return;
    const bounds=gl.domElement.getBoundingClientRect(),toolbar=gl.domElement.closest('.studio-app')?.querySelector('.viewer-toolbar')?.getBoundingClientRect();
    const top=Math.max(8,toolbar?toolbar.bottom-bounds.top+8:8);
    const height=Math.max(44,Math.min(bounds.height*.35,bounds.height-top-24));
    node.style.top=`${top}px`;node.style.maxHeight=`${height}px`;
    const width=node.offsetWidth,panelHeight=Math.min(node.offsetHeight,height),root=gl.domElement.closest('.studio-app');
    if(!Number.isFinite(width)||width<=0||!Number.isFinite(node.offsetHeight)||!Number.isFinite(panelHeight)||panelHeight<=0||!Number.isFinite(bounds.width)||bounds.width<=0||!Number.isFinite(bounds.height)||bounds.height<=0){node.style.visibility='hidden';return;}
    node.style.visibility='';
    const requiredHeight=Math.min(44,panelHeight);
    const obstacles=[...(root?.querySelectorAll('.automation-panel,.inspector.open,.tool-drawer,.sidebar.open,.genome-context,.scene-sequence-lens,.history-panel,.editor-panel,.view-footer,.viewport-title,.scene-heading,.first-use-hints,.studio-bottom-dock')||[])].filter(panel=>!panel.hidden&&getComputedStyle(panel).display!=='none'&&getComputedStyle(panel).visibility!=='hidden').map(panel=>panel.getBoundingClientRect()).filter(rect=>rect.width>0&&rect.height>0);
    const lefts=[Math.max(60,bounds.width-width-8),60,Math.max(60,(bounds.width-width)/2)];
    const tops=[...new Set([top,...obstacles.map(rect=>Math.max(top,rect.bottom-bounds.top+8))])].sort((a,b)=>a-b);
    let position;
    for(const y of tops){
      const candidateHeight=Math.min(panelHeight,bounds.height-y-24);if(!Number.isFinite(candidateHeight)||candidateHeight<=0||candidateHeight<requiredHeight)continue;
      const x=lefts.find(x=>!obstacles.some(rect=>bounds.left+x<rect.right+8&&bounds.left+x+width>rect.left-8&&bounds.top+y<rect.bottom+8&&bounds.top+y+candidateHeight>rect.top-8));
      if(x!==undefined){position={left:x,top:y,height:Math.min(height,bounds.height-y-24)};break;}
    }
    node.style.left=`${position?.left??lefts[0]}px`;node.style.right='auto';
    if(position){node.style.top=`${position.top}px`;node.style.maxHeight=`${position.height}px`;}
  },[gl]);
  const attachControls=useCallback(node=>{
    screenPanel.current=node;placeControls(node);
    const release=ordinarySurface?.ref?.(node);
    return ()=>{if(screenPanel.current===node)screenPanel.current=null;release?.();};
  },[placeControls,ordinarySurface?.ref]);
  // Html still checks whether its world anchor is behind the camera. Keep only
  // this screen control's anchor in front; never move the user's camera/data.
  useFrame(()=>{placeControls(screenPanel.current);if(!controls.current)return;camera.getWorldPosition(controls.current.position);controls.current.position.add(camera.getWorldDirection(direction));controls.current.parent?.worldToLocal(controls.current.position);controls.current.updateMatrixWorld();});
  const scaled=useMemo(()=>{
    // Automatic axes are independent. Explicit comparison commands persist
    // validated scaleLock values; matching names/units do not request sharing.
    return independentSignalScales(tracks);
  },[tracks]);
  const scaledSources=useMemo(()=>new Map(scaled.map((track,index)=>[track,tracks[index]])),[scaled,tracks]);
  const projectionGate=track=>projectionGateFor?.(scaledSources.get(track)||track);
  const currentTrack=track=>(!isProjectionCurrent||isProjectionCurrent())&&automaticGateCurrent(track[AUTOMATIC_PRESENTATION_GATE])&&automaticGateCurrent(projectionGate(track));
  const selectedTrack=selectedFeature?.track??null;
  const page=evidenceLanePage(scaled,pinned,selectedTrack,navigation.selectedTrack===selectedTrack?navigation.page:0);
  const expanded=page.visible,collapsed=scaled.filter(track=>!expanded.includes(track));
  const go=index=>{if(!isProjectionCurrent||isProjectionCurrent())setNavigation({page:index,selectedTrack});};
  return <group>
    {expanded.map((track,row)=><EvidenceLane key={track.id} track={track} projectionGate={projectionGate(track)} visualGate={visualGateFor?.(scaledSources.get(track)||track)} observationToken={observationOwnerFor?.(scaledSources.get(track)||track)} requestObservation={requestObservation} acknowledgeObservation={acknowledgeObservation} row={row} baseY={baseY} rowSpacing={rowSpacing} min={min} max={max} center={center} span={span} onSelect={onSelect} onHover={onHover} onNavigate={onNavigate}/>)}
    {(scaled.length>0||pinned.length>0)&&<group ref={controls}><Html fullscreen calculatePosition={(_object,_camera,size)=>[size.width/2,size.height/2]} style={{pointerEvents:'none'}}><div ref={attachControls} hidden={ordinarySurface?.visible===false} data-ordinary-surface="evidence" className="scene-user scene-evidence-browser" role="group" aria-label="3D evidence layer browser" style={{position:'absolute',top:8,right:8,maxWidth:'min(340px,calc(100% - 80px))',maxHeight:'35%',overflow:'auto',pointerEvents:'auto',whiteSpace:'normal',padding:8,color:'var(--panel-text,#e4e9f0)',background:'var(--panel-surface,#303238f5)',border:'1px solid var(--panel-border,#636a77)'}} onPointerDown={event=>event.stopPropagation()} onWheel={event=>event.stopPropagation()}>
      {(collapsed.length>0||pinned.length>0)&&<><div role="status">{expanded.length} of {scaled.length} evidence layers shown in 3D · page {page.page+1} of {page.pageCount}</div>
      <div><button aria-label="Previous 3D evidence layers" disabled={page.page===0} onClick={()=>go(page.page-1)}>Previous</button> <button aria-label="Next 3D evidence layers" disabled={page.page===page.pageCount-1} onClick={()=>go(page.page+1)}>Next</button></div></>}
      <details className="scene-evidence-details"><summary>Evidence legend details ({expanded.length} layers)</summary>{expanded.map(track=><EvidenceLegendDetails key={track.id} track={track}/>)}</details>
      {collapsed.length>0&&<><select aria-label="Expand summarized evidence layer" value="" onChange={event=>{const track=collapsed.find(track=>track.id===event.target.value);if(track&&currentTrack(track)&&(!isProjectionCurrent||isProjectionCurrent())){setPinned(current=>[...current.filter(id=>id!==track.id),track.id]);go(0);}}}><option value="">Pin a layer on the first page</option>{collapsed.map(track=><CollapsedEvidenceOption key={track.id} track={track}/>)}</select><details><summary>{collapsed.length} additional layer summaries</summary>{collapsed.map(track=><CollapsedEvidenceLabel key={track.id} track={track}/>)}</details></>}
      {selectedTrack&&<p role="status">Selected evidence layer {scaled.find(track=>track.id===selectedTrack)?.label||selectedTrack}: {(()=>{const track=scaled.find(track=>track.id===selectedTrack);return !track?'Unavailable in the current enabled layers or source':!currentTrack(track)?'Source or projection is no longer current':expanded.includes(track)?'Visible in 3D':'Temporarily hidden on another evidence page';})()}{scaled.some(track=>track.id===selectedTrack&&currentTrack(track))&&!expanded.some(track=>track.id===selectedTrack)&&<button onClick={()=>go(0)}>Reveal selected layer</button>}</p>}
      {page.pins.length>0&&<section aria-label="Pinned evidence visibility"><strong>Pinned layers</strong><ul>{page.pins.map(pin=>{const track=scaled.find(track=>track.id===pin.id),current=track&&currentTrack(track),reason=!track?'Unavailable in the current enabled layers or source':!current?'Source or projection is no longer current':pin.visible?'Visible in 3D':`Temporarily hidden on page ${pin.page+1}; three lanes per page keep the sequence stable`;return <li key={pin.id}><span>{track?.label||pin.id}: {reason}</span>{current&&!pin.visible&&<button onClick={()=>go(pin.page)} aria-label={`Reveal pinned layer ${track.label||pin.id}`}>Reveal</button>}<button aria-label={`Unpin layer ${track?.label||pin.id}`} onClick={()=>setPinned(previous=>previous.filter(id=>id!==pin.id))}>Unpin</button></li>;})}</ul></section>}
      {pinned.length>0&&<button onClick={()=>{if(setPinned([])!==false)setNavigation({page:0,selectedTrack});}}>Reset to three expanded layers</button>}
    </div></Html></group>}
  </group>;
}
export function TrackInstances(props) {
  const onSelect=useCommittedEvent(props.onSelect),onHover=useCommittedEvent(props.onHover);
  return <MemoTrackInstances {...props} onSelect={onSelect} onHover={onHover}/>;
}
const MemoTrackInstances=React.memo(TrackInstancesContent);
function TrackInstancesContent({ track,projectionGate,visualGate, row, min, max, center, span, onSelect, onHover,baseY=-3,rowSpacing=.8 }) {
  const mesh=useRef(),minimumScale=useRef(null);
  const camera=useThree(state=>state.camera),size=useThree(state=>state.size);
  const pixelScale=useCallback(()=>{
    if(!track.signal||!mesh.current?.parent)return .018;
    const a=new THREE.Vector3(0,baseY-row*rowSpacing,0),b=a.clone().add(new THREE.Vector3(0,1,0));
    mesh.current.parent.updateWorldMatrix(true,false);
    camera.updateMatrixWorld();
    a.applyMatrix4(mesh.current.parent.matrixWorld).project(camera);b.applyMatrix4(mesh.current.parent.matrixWorld).project(camera);
    const pixels=Math.hypot((b.x-a.x)*size.width/2,(b.y-a.y)*size.height/2);
    return Number.isFinite(pixels)&&pixels>0?Math.max(.018,2/(pixels*.4)):.018;
  },[track.signal,camera,size.width,size.height,baseY,row,rowSpacing]);
  const scientificGate=track[AUTOMATIC_PRESENTATION_GATE],gate=useMemo(()=>combinedPresentationGate(scientificGate,projectionGate),[scientificGate,projectionGate]),raycast=useMemo(()=>guardAutomaticRaycast(gate,THREE.InstancedMesh.prototype.raycast),[gate]);
  useAutomaticSceneGate(visualGate??sourceVisibilityGate(scientificGate),mesh);
  const updateInstances=useCallback(()=>{
    const minimum=pixelScale();minimumScale.current=minimum;
    const transform=new THREE.Object3D();
    for(const [index,feature] of track.features.entries()){
      const start=Math.max(min,feature.start),end=Math.min(max,feature.end);
      const normalized=track.signal?normalizedSignal(feature.value,track.maximum,track):1;
      const missing=normalized===null||!Number.isFinite(normalized);
      const height=track.signal?Math.max(minimum,Math.abs(normalized)):0;
      transform.position.set((((start+end)/2-center)/span)*22,baseY-row*rowSpacing+(track.signal&&!missing?Math.sign(normalized)*height*.2:0),0);
      transform.scale.set(Math.max(.04,((end-start)/span)*22),missing?0:track.signal?height:1,missing?0:1);
      transform.updateMatrix();mesh.current.setMatrixAt(index,transform.matrix);
    }
    mesh.current.count=track.features.length;
    mesh.current.instanceMatrix.needsUpdate=true;
    mesh.current.computeBoundingSphere();
  },[track.features,track.signal,track.maximum,track.scaleLock,row,min,max,center,span,baseY,rowSpacing,pixelScale]);
  useLayoutEffect(updateInstances,[updateInstances]);
  useFrame(()=>{if(track.signal&&Math.abs(pixelScale()-(minimumScale.current??0))>1e-6)updateInstances();});
  return <group>
    {track.signal&&<Line points={[[-11,baseY-row*rowSpacing,0],[11,baseY-row*rowSpacing,0]]} color="#72828c" lineWidth={1}/>}
    <instancedMesh ref={mesh} raycast={raycast} args={[undefined,undefined,160]} userData={{genomicTarget:'evidence',trackId:track.id,observation:track.observation??null,recordIds:track.features.map(feature=>feature.id)}}
    onPointerOver={event=>{
      if(!automaticGateCurrent(gate))return;
      event.stopPropagation();const feature=track.features[event.instanceId];
      if(feature&&automaticGateCurrent(gate))onHover({...feature,kind:feature.kind||track.kind,track:track.id,trackLabel:track.label||track.id,source:track.source,units:track.units,signal:track.signal,minimumSignalMarker:track.signal?2:undefined,description:feature.description||track.description,...(scientificGate?{[AUTOMATIC_PRESENTATION_GATE]:scientificGate}:{})});
    }} onPointerOut={()=>{if(automaticGateCurrent(gate))onHover(null);}}
    onClick={event=>{if(secondaryPointerActivation(event))return;
      if(!automaticGateCurrent(gate))return;
      event.stopPropagation();const feature=track.features[event.instanceId];
      const eligible=[...new Set(event.intersections.filter(hit=>hit.object===event.object&&Number.isInteger(hit.instanceId)).map(hit=>hit.instanceId))].map(index=>track.features[index]).filter(Boolean).map(candidate=>bindSelectedEvidenceRecord({...candidate,kind:candidate.kind||track.kind,track:track.id,url:track.url,source:track.source,description:candidate.description||track.description,...(scientificGate?{[AUTOMATIC_PRESENTATION_GATE]:scientificGate}:{})},track));
      if(feature&&automaticGateCurrent(gate))onSelect(bindSelectedEvidenceRecord({...feature,kind:feature.kind||track.kind,track:track.id,url:track.url,source:track.source,description:feature.description||track.description,...(scientificGate?{[AUTOMATIC_PRESENTATION_GATE]:scientificGate}:{})},track),{world:event.point.toArray(),candidates:eligible,zoom:framingActivation(event)});
    }}>
    <boxGeometry args={[1,track.kind==="genes"&&!track.exon ? .055 : .4,.65]}/>
    <meshStandardMaterial color={automaticMotifPresentationColor(track,primerPresentationColor(track,colors[track.kind]||colors.custom))} transparent opacity={.88}/>
  </instancedMesh></group>;
}
