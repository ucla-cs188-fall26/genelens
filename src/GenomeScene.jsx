import React, { createContext, useContext, useMemo, useRef, useState, useLayoutEffect, useCallback, useEffect } from "react";
import {useCommittedEvent} from './use-committed-event.js';
import {evidenceLanePage} from '../shared/evidence-lane-pages.js';
import {useAutomaticSceneGate} from './use-automatic-scene-gate.js';
import {useAutomaticDOMGate} from './use-automatic-dom-gate.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent,guardAutomaticRaycast} from '../shared/automatic-scene-gate.js';
import {primerPresentationColor} from '../shared/primer-pair-selection.js';
import {beginPhaseRender,endPhaseRender} from '../shared/phase-diagnostic.js';
import {useCommitDiagnostic} from './use-commit-diagnostic.js';
import { Canvas, useFrame, useThree, addAfterEffect } from "@react-three/fiber";
import { Html as DreiHtml, OrbitControls } from "@react-three/drei";
import Line from './StableLine.jsx';
import {writeDirtyFloatComponent} from '../shared/dirty-float-attribute.js';
import AtlasGeneBands from './AtlasGeneBands.jsx';
import {useAtlasGenes} from './use-atlas-genes.js';
import {useReducedMotion} from './use-reduced-motion.js';
import {settleMotionTransition} from '../shared/reduced-motion-store.js';
import * as THREE from "three";
import { BASE_COLORS, complement } from "../shared/model.js";
import { genomicPan, sequenceBase } from "../shared/sequence-navigation.js";
import { sequenceRevision } from "../shared/coordinate-model.js";
import { guideReferenceMatch } from '../shared/guide-geometry.js';
import { displayedGuideComplexes } from '../shared/guide-presentation.js';
import { isSignalTrack, signalMaximum, normalizedSignal, signalScaleLabel } from "./track-projection.js";
import {createViewportEvidenceReader,createEvidenceSelectionReader,prioritizeEvidence as prioritizeSelected} from './evidence-projection-cache.js';
import { evidenceCoverageLabel } from '../shared/evidence.js';
import {independentSignalScales} from '../shared/shared-signal-scale.js';
import {geneExons,geneWindowContext} from "../shared/gene-annotation.js";
import {mergeTranscriptDisplayRecords,transcriptSpanSegments} from '../shared/transcript-presentation.js';
import {transcriptDisplayIdentity,transcriptSourceIdentity,transcriptDisplaySegments,transcriptDisplayLabel,prioritizeTranscripts} from '../shared/transcript-display.js';
import SceneInteraction from "./SceneInteraction.jsx";
import AnnotationIntervalHandles from './AnnotationIntervalHandles.jsx';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';
import {PINCH_CONTROL_CLEANUP,ATLAS_PINCH_DEPTH} from '../shared/genomic-pinch.js';
import GraphicsRecoveryNotice from './GraphicsRecoveryNotice.jsx';
import { SceneAnnotations, SceneRecordCard } from "./SceneAnnotations.jsx";
import {cardPlacementKey} from '../shared/layout-preferences.js';
import {attachCameraSnapshot} from '../shared/camera-snapshot.js';
import { localXAtCoordinate, annotationFragments, semanticDetail } from "./scene-targets.js";
import { initialRenderLoad, observeRenderLoad, presentationBudgets } from '../shared/adaptive-presentation.js';
import {createDemandFrameSampler} from '../shared/demand-frame-sampler.js';
const PresentationBudgetContext=createContext(presentationBudgets.full);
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
const colors = {
  genes: "#66dfb1",
  acetylation: "#d2a5fa",
  methylation: "#f3b776",
  conservation: "#71baf5",
  custom: "#b4bece",
};
const INSTANCE_CAPACITY = 384;
const BASE_GLYPHS="ACGTRYSWKMBDHVN";
// Three's raycaster does not exclude invisible objects automatically.
// Hidden precision targets must never occlude a visible evidence object.
function visibleInstanceRaycast(raycaster,hits){if(this.visible)THREE.InstancedMesh.prototype.raycast.call(this,raycaster,hits);}
const HtmlPortalContext=createContext(null);
function Html({style,...props}){
  const portal=useContext(HtmlPortalContext);
  return <DreiHtml zIndexRange={[8,0]} {...props} portal={portal} style={{pointerEvents:"auto",...style,fontSize:Math.max(12,typeof style?.fontSize==="number"?style.fontSize:12)}}/>;
}
function geneColor(name){
  let hash=2166136261;
  for(const letter of String(name))hash=Math.imul(hash^letter.charCodeAt(0),16777619);
  return new THREE.Color().setHSL((hash>>>0)%360/360,.58,.58);
}
function trackContextLabel(track){
  if(track.kind==="methylation"&&!isSignalTrack(track))return "Methylation sites/probes (not beta values)";
  return track.kind==="acetylation"?"Acetylation":track.kind==="genes"?"Gene annotations":track.kind;
}
function OverflowChoice({records,label,onSelect,onNavigate,recordLabel=record=>record.name||record.kind||"Record"}){
  const [page,setPage]=useState(0),pageCount=Math.max(1,Math.ceil(records.length/100)),current=Math.min(page,pageCount-1);
  return <label className="scene-user">{label}<select aria-label={`Focus ${label}`} value="" onChange={event=>{
    const record=records[Number(event.target.value)];if(!record)return;
    const feature={...record,start:record.recordStart??record.start,end:record.recordEnd??record.end};
    onSelect(feature);if(event.ctrlKey)onNavigate?.((feature.start+feature.end)/2,Math.max(24,(feature.end-feature.start)*1.2));
  }}><option value="">Choose record to focus</option>{records.slice(current*100,(current+1)*100).map((record,index)=><option key={index+current*100} value={index+current*100}>{recordLabel(record)} · {record.start+1}–{record.end}</option>)}</select>{pageCount>1&&<span><button disabled={current===0} aria-label="Previous overflow records" onClick={()=>setPage(current-1)}>Previous</button> {current+1}/{pageCount} <button disabled={current>=pageCount-1} aria-label="Next overflow records" onClick={()=>setPage(current+1)}>Next</button></span>}</label>;
}
function EvidenceLane({track,row,min,max,center,span,baseY,rowSpacing,onSelect,onHover,onNavigate}){
  const group=useRef(),gate=track[AUTOMATIC_PRESENTATION_GATE],label=useAutomaticDOMGate(gate),overflow=useAutomaticDOMGate(gate);
  useAutomaticSceneGate(gate,group);
  const select=(...args)=>{if(automaticGateCurrent(gate))onSelect?.(...args);},navigate=(...args)=>{if(automaticGateCurrent(gate))onNavigate?.(...args);};
  return <group ref={group}>
    <TrackInstances track={track} row={row} baseY={baseY} rowSpacing={rowSpacing} min={min} max={max} center={center} span={span} onSelect={onSelect} onHover={onHover}/>
    <Html position={[-11,baseY-row*rowSpacing+.38,.7]} style={{pointerEvents:"none",whiteSpace:"nowrap",color:primerPresentationColor(track,colors[track.kind]||colors.custom)}}><span ref={label}>{trackContextLabel(track)} · {track.label||track.id} · {track.visibleCount} observed records / {track.features.length} displayed records or summaries{track.signal?` · ${track.sharedScale?"shared":"independent"} scale ${signalScaleLabel(track,track.maximum)}${track.units?` ${track.units}`:" (units unspecified)"} · baseline 0; gaps unknown`:""}{evidenceCoverageLabel(track)?` · ${evidenceCoverageLabel(track)}`:""}</span></Html>
    {track.overflow?.length>0&&<Html position={[0,baseY-row*rowSpacing,.7]} center><span ref={overflow}><OverflowChoice records={track.overflow} label={`${track.visibleCount} ${track.label||track.kind} records · ${track.features.length} displayed`} onSelect={select} onNavigate={navigate}/></span></Html>}
  </group>;
}
function CollapsedEvidenceLabel({track}){const element=useAutomaticDOMGate(track[AUTOMATIC_PRESENTATION_GATE]);return <span ref={element}>{track.label||track.id}: {track.visibleCount} records; </span>;}
function CollapsedEvidenceOption({track}){const element=useAutomaticDOMGate(track[AUTOMATIC_PRESENTATION_GATE]);return <option ref={element} value={track.id}>{track.label||track.id}</option>;}
function EvidenceLanes({tracks,onSelect,onHover,onNavigate,selectedFeature,min,max,center,span,baseY=-3,rowSpacing=.8}){
  const [pinned,setPinned]=useState([]);
  const [navigation,setNavigation]=useState({page:0,selectedTrack:null});
  const {camera,gl}=useThree(),controls=useRef(),screenPanel=useRef(),direction=useMemo(()=>new THREE.Vector3(),[]);
  const placeControls=useCallback(node=>{
    if(!node)return;
    const bounds=gl.domElement.getBoundingClientRect(),toolbar=gl.domElement.closest('.studio-app')?.querySelector('.viewer-toolbar')?.getBoundingClientRect();
    const top=Math.max(8,toolbar?toolbar.bottom-bounds.top+8:8);
    const height=Math.max(44,Math.min(bounds.height*.35,bounds.height-top-24));
    node.style.top=`${top}px`;node.style.maxHeight=`${height}px`;
    const width=node.offsetWidth,panelHeight=Math.min(node.offsetHeight,height),root=gl.domElement.closest('.studio-app');
    const obstacles=[...(root?.querySelectorAll('.automation-panel,.inspector.open,.tool-drawer,.sidebar.open,.genome-context,.scene-sequence-lens,.history-panel,.editor-panel,.view-footer,.viewport-title,.scene-heading,.studio-bottom-dock')||[])].filter(panel=>!panel.hidden&&getComputedStyle(panel).display!=='none'&&getComputedStyle(panel).visibility!=='hidden').map(panel=>panel.getBoundingClientRect()).filter(rect=>rect.width>0&&rect.height>0);
    const lefts=[Math.max(60,bounds.width-width-8),60,Math.max(60,(bounds.width-width)/2)];
    const tops=[...new Set([top,...obstacles.map(rect=>Math.max(top,rect.bottom-bounds.top+8))])].sort((a,b)=>a-b);
    let position;
    for(const y of tops){
      const candidateHeight=Math.min(panelHeight,bounds.height-y-24);if(candidateHeight<44)continue;
      const x=lefts.find(x=>!obstacles.some(rect=>bounds.left+x<rect.right+8&&bounds.left+x+width>rect.left-8&&bounds.top+y<rect.bottom+8&&bounds.top+y+candidateHeight>rect.top-8));
      if(x!==undefined){position={left:x,top:y,height:Math.min(height,bounds.height-y-24)};break;}
    }
    node.style.left=`${position?.left??lefts[0]}px`;node.style.right='auto';
    if(position){node.style.top=`${position.top}px`;node.style.maxHeight=`${position.height}px`;}
  },[gl]);
  // Html still checks whether its world anchor is behind the camera. Keep only
  // this screen control's anchor in front; never move the user's camera/data.
  useFrame(()=>{placeControls(screenPanel.current);if(!controls.current)return;camera.getWorldPosition(controls.current.position);controls.current.position.add(camera.getWorldDirection(direction));controls.current.parent?.worldToLocal(controls.current.position);controls.current.updateMatrixWorld();});
  const scaled=useMemo(()=>{
    // Automatic axes are independent. Explicit comparison commands persist
    // validated scaleLock values; matching names/units do not request sharing.
    return independentSignalScales(tracks);
  },[tracks]);
  const selectedTrack=selectedFeature?.track??null;
  const page=evidenceLanePage(scaled,pinned,selectedTrack,navigation.selectedTrack===selectedTrack?navigation.page:0);
  const expanded=page.visible,collapsed=scaled.filter(track=>!expanded.includes(track));
  const go=index=>setNavigation({page:index,selectedTrack});
  return <group>
    {expanded.map((track,row)=><EvidenceLane key={track.id} track={track} row={row} baseY={baseY} rowSpacing={rowSpacing} min={min} max={max} center={center} span={span} onSelect={onSelect} onHover={onHover} onNavigate={onNavigate}/>)}
    {(collapsed.length>0||pinned.length>0)&&<group ref={controls}><Html fullscreen calculatePosition={(_object,_camera,size)=>[size.width/2,size.height/2]} style={{pointerEvents:'none'}}><div ref={node=>{screenPanel.current=node;placeControls(node);}} className="scene-user" role="group" aria-label="3D evidence layer browser" style={{position:'absolute',top:8,right:8,maxWidth:'min(340px,calc(100% - 80px))',maxHeight:'35%',overflow:'auto',pointerEvents:'auto',whiteSpace:'normal',padding:8,color:'var(--panel-text,#e4e9f0)',background:'var(--panel-surface,#303238f5)',border:'1px solid var(--panel-border,#636a77)'}} onPointerDown={event=>event.stopPropagation()} onWheel={event=>event.stopPropagation()}>
      <div role="status">{expanded.length} of {scaled.length} evidence layers shown in 3D · page {page.page+1} of {page.pageCount}</div>
      <div><button aria-label="Previous 3D evidence layers" disabled={page.page===0} onClick={()=>go(page.page-1)}>Previous</button> <button aria-label="Next 3D evidence layers" disabled={page.page===page.pageCount-1} onClick={()=>go(page.page+1)}>Next</button></div>
      {collapsed.length>0&&<><select aria-label="Expand summarized evidence layer" value="" onChange={event=>{const track=collapsed.find(track=>track.id===event.target.value);if(track&&automaticGateCurrent(track[AUTOMATIC_PRESENTATION_GATE])){setPinned(current=>[...current.filter(id=>id!==track.id),track.id]);go(0);}}}><option value="">Pin a layer on the first page</option>{collapsed.map(track=><CollapsedEvidenceOption key={track.id} track={track}/>)}</select><details><summary>{collapsed.length} additional layer summaries</summary>{collapsed.map(track=><CollapsedEvidenceLabel key={track.id} track={track}/>)}</details></>}
      {pinned.length>0&&<button onClick={()=>{setPinned([]);go(0);}}>Reset to three expanded layers</button>}
    </div></Html></group>}
  </group>;
}
function GeneStructure({state,view,data,chromosomeOverview,onSelect,onHover,onNavigate,selectedFeature,workspaceId,peers=[],strand="+"}){
  const budget=useContext(PresentationBudgetContext),binLimit=budget.evidenceBins;
  const min=view.center-view.span/2,max=view.center+view.span/2;
  const matches=chromosomeOverview?.genome===state.genome&&chromosomeOverview?.chrom===state.chrom;
  const genes=useMemo(()=>{
    const records=[...(matches?chromosomeOverview.genes||[]:[]).map(gene=>({...gene,transcriptSource:{track:chromosomeOverview.track?.id,source:chromosomeOverview.track?.source,sourceVersion:chromosomeOverview.sourceVersion}})),...(data?.tracks||[]).filter(track=>track.kind==="genes").flatMap(track=>(track.features||[]).map(gene=>({...gene,transcriptSource:{track:track.id,source:track.source,sourceVersion:track.sourceVersion}})))];
    return mergeTranscriptDisplayRecords(records).filter(gene=>transcriptSpanSegments(gene).some(segment=>segment.end>min&&segment.start<max)).sort((a,b)=>Math.abs((a.start+a.end)/2-view.center)-Math.abs((b.start+b.end)/2-view.center));
  },[matches,chromosomeOverview,data?.tracks,min,max,view.center]);
  const readProjection=useMemo(()=>createViewportEvidenceReader(),[]);
  const readSelection=useMemo(()=>createEvidenceSelectionReader(),[]);
  const projection=readProjection({tracks:data?.tracks,overlays:state.overlays,min,max,limit:binLimit,excludeGenes:true});
  const tracks=useMemo(()=>readSelection(projection,selectedFeature,binLimit,{fullOverflow:true}),[projection,selectedFeature,binLimit,readSelection]);
  const x=coord=>(coord-view.center)/view.span*22;
  return <group>
    {!genes.length&&<Html position={[0,1.5,0]} center style={{whiteSpace:"nowrap",pointerEvents:"none",color:"#b9c4cd",fontSize:13}}>No gene annotation returned for this window · reference context remains below</Html>}
    {genes.length>1&&<Html position={[0,3.1,0]} center><OverflowChoice records={genes} recordLabel={transcriptDisplayLabel} label={`${genes.length} transcripts · up to 2 displayed`} onSelect={onSelect} onNavigate={onNavigate}/></Html>}
    {prioritizeTranscripts(genes,selectedFeature,2).map((gene,index)=>{
      const y=2-index*1.6,exons=geneExons(gene),visible=exons.filter(exon=>exon.end>min&&exon.start<max).slice(0,128),color=geneColor(gene.name);
      const spans=transcriptSpanSegments(gene).filter(segment=>segment.end>min&&segment.start<max);
      const feature={...gene,kind:"Gene structure",description:`Transcript ${transcriptDisplayIdentity(gene)}. Thick CDS and thin UTR parts use declared coding bounds; outlined exons have unknown or noncoding status. Connecting line represents introns. If exon metadata is unavailable, only gene boundaries are shown.`};
      return <group key={transcriptSourceIdentity(gene)} position={[0,y,0]}>
        {spans.map((segment,i)=><Line key={i} points={[[x(Math.max(min,segment.start)),0,0],[x(Math.min(max,segment.end)),0,0]]} color={color} lineWidth={2}/>)}
        <Html position={[x(Math.max(min,gene.start)),.55,.4]} style={{whiteSpace:"nowrap"}}>
          <button onClick={()=>onSelect(feature)} style={{color:color.getStyle(),fontSize:13,fontWeight:700,background:"#242b31",border:"1px solid #52616a",padding:"4px 8px",borderRadius:3,cursor:"pointer"}}>
            {gene.name} · {transcriptDisplayIdentity(gene)} {["+","-"].includes(gene.strand)?gene.strand===strand?"→":"←":""} · {exons.length?`${exons.length} exons`:"gene boundaries only; exon metadata unavailable"}
          </button>
        </Html>
        <TranscriptParts gene={gene} min={min} max={max} center={view.center} span={view.span} color={color} onSelect={onSelect} onHover={onHover}/>
        <Html position={[x(Math.min(max,gene.end)),-.45,.4]} center style={{pointerEvents:"none",whiteSpace:"nowrap",fontSize:10,color:"#8999a6"}}>Gene span {(gene.start+1).toLocaleString()}–{gene.end.toLocaleString()} bp{visible.length>=128?" · exon detail capped at 128":""}</Html>
      </group>;
    })}
    <EvidenceLanes tracks={tracks} selectedFeature={selectedFeature} baseY={-1.65} rowSpacing={.72} min={min} max={max} center={view.center} span={view.span} onSelect={onSelect} onHover={onHover} onNavigate={onNavigate}/>
    {state.annotations.flatMap(annotation=>annotationFragments(annotation,state).map((fragment,index)=>({...annotation,...fragment,renderKey:`${annotation.id}:fragment:${index}`}))).filter(annotation=>!annotation.hidden&&annotation.status!=="resolved"&&(!annotation.kind||annotation.kind==="highlight")&&annotation.start+state.start<max&&annotation.end+state.start>min).map(annotation=>{
      const start=Math.max(min,annotation.start+state.start),end=Math.min(max,annotation.end+state.start);
      return <group key={annotation.renderKey||annotation.id} position={[(x(start)+x(end))/2,3.45,0]}>
        <mesh onClick={()=>onSelect({...markAnnotationInspection(annotation,workspaceId),start:annotation.start+state.start,end:annotation.end+state.start,kind:"Annotation"})}><boxGeometry args={[Math.max(.05,x(end)-x(start)),.14,.4]}/><meshStandardMaterial color={annotation.color||"#f3b776"}/></mesh>
        <Html position={[0,.3,.5]} center style={{pointerEvents:"none",fontSize:11,color:annotation.color||"#f3b776",whiteSpace:"nowrap"}}>{annotation.label||annotation.name||"Annotation"}</Html>
      </group>;
    })}
    {peers.filter(peer=>peer.cursor!==null&&peer.cursor+state.start>=min&&peer.cursor+state.start<=max).map(peer=><group key={peer.connectionId} position={[x(peer.cursor+state.start),4.2,0]}><Line points={[[0,-.3,0],[0,0,0]]} color={peer.user.color} lineWidth={2}/><Html center><span className="scene-user" style={{background:peer.user.color}}>{peer.user.name}</span></Html></group>)}
    <Html position={[0,Math.min(-5.3,-2.4-tracks.length*.72),0]} center style={{pointerEvents:"none",whiteSpace:"nowrap",fontSize:10,color:"#9aabb7"}}>Reference gene annotations · boxes: representative exons · color: gene identity{genes.length>2?` · 2/${genes.length} transcripts shown; choose alternatives above`:""}<br/>Thick: CDS · thin pale: UTR · outlined: coding unknown / noncoding · connectors: introns · arrows: strand<br/>Reference tracks are not recomputed by DNA edits · not physical folding</Html>
  </group>;
}
function BasePairs({ points, geometryPoints=points, detailed, skeleton, labels, radialScale, chrom, onSelect, onHover, interactionMode, onRange, selectedRange, selectedIntervals, editableStart, editableLength, displayedStrand="+", theme="dark" }) {
  const phaseRender=beginPhaseRender(globalThis.window,'BasePairs');
  const bonds=useRef(),sugars=useRef(),letters=useRef(),pickTargets=useRef();
  const {camera,size}=useThree();
  const projection=useMemo(()=>[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()],[]);
  useFrame(()=>{
    if(!letters.current||points.length<2)return;
    const [a,b,c]=projection,scale=Math.min(3,72/Math.max(1,points.length));
    a.set(points[0].x,1.8*radialScale,0).applyMatrix4(letters.current.matrixWorld).project(camera);
    b.set(points[1].x,1.8*radialScale,0).applyMatrix4(letters.current.matrixWorld).project(camera);
    c.set(points[0].x,1.8*radialScale+.29*scale,0).applyMatrix4(letters.current.matrixWorld).project(camera);
    const spacing=Math.hypot((b.x-a.x)*size.width/2,(b.y-a.y)*size.height/2),height=Math.hypot((c.x-a.x)*size.width/2,(c.y-a.y)*size.height/2);
    letters.current.visible=Boolean(labels&&spacing>=12&&height>=12);
  });
  const selectionDrag=useRef(null);
  useLayoutEffect(()=>{onHover(null);},[points,onHover]);
  const atlas=useMemo(()=>{
    const canvas=document.createElement("canvas");canvas.width=BASE_GLYPHS.length*256;canvas.height=256;
    const context=canvas.getContext("2d");context.font="bold 210px monospace";
    context.textAlign="center";context.textBaseline="middle";context.fillStyle="#ffffff";
    for(const [index,base] of [...BASE_GLYPHS].entries())context.fillText(base,index*256+128,135);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    return texture;
  },[]);
  const labelGeometry=useMemo(()=>{
    const geometry=new THREE.PlaneGeometry(.24,.29);
    geometry.setAttribute("glyph",new THREE.InstancedBufferAttribute(new Float32Array(INSTANCE_CAPACITY),1));
    geometry.setAttribute("letterColor",new THREE.InstancedBufferAttribute(new Float32Array(INSTANCE_CAPACITY*3),3));
    return geometry;
  },[]);
  const labelMaterial=useMemo(()=>new THREE.ShaderMaterial({
    uniforms:{atlas:{value:atlas}},transparent:true,depthWrite:false,
    vertexShader:`attribute float glyph; attribute vec3 letterColor; varying vec2 letterUV; varying vec3 tint;
      void main(){letterUV=vec2((uv.x+glyph)/15.0,uv.y);tint=letterColor;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);}`,
    fragmentShader:`uniform sampler2D atlas; varying vec2 letterUV; varying vec3 tint;
      void main(){vec4 ink=texture2D(atlas,letterUV);if(ink.a<0.05)discard;gl_FragColor=vec4(tint,ink.a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }),[atlas]);
  useLayoutEffect(()=>()=>{atlas.dispose();labelGeometry.dispose();labelMaterial.dispose();},[atlas,labelGeometry,labelMaterial]);
  useLayoutEffect(()=>{
    // Base substitutions change glyphs/colors, not positions or pick bounds.
    const points=geometryPoints;
    const transform=new THREE.Object3D(),a=new THREE.Vector3(),b=new THREE.Vector3(),delta=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),color=new THREE.Color();
    for(const [index,point] of points.entries())for(let strand=0;strand<2;strand++){
      const instance=index*2+strand;
      a.set(...(strand?[point.x,0,0]:point.a));b.set(...(strand?point.b:[point.x,0,0]));
      delta.copy(b).sub(a);transform.position.copy(a).add(b).multiplyScalar(.5);
      transform.quaternion.setFromUnitVectors(up,delta.clone().normalize());
      transform.scale.set((detailed?.065:.035)*radialScale,delta.length(),(detailed?.065:.035)*radialScale);transform.updateMatrix();
      bonds.current.setMatrixAt(instance,transform.matrix);
      transform.position.set(...(strand?point.b:point.a));transform.quaternion.identity();transform.scale.setScalar(radialScale);transform.updateMatrix();
      sugars.current.setMatrixAt(instance,transform.matrix);sugars.current.setColorAt(instance,color.set(strand?"#8198d4":"#81e0c2"));
      transform.position.set(point.x,(strand?-1.8:1.8)*radialScale,0);transform.scale.setScalar(Math.min(3,72/Math.max(1,points.length)));transform.updateMatrix();letters.current.setMatrixAt(instance,transform.matrix);
      if(displayedStrand==="-"){transform.scale.x*=-1;transform.updateMatrix();letters.current.setMatrixAt(instance,transform.matrix);}
      transform.position.set(point.x,0,2.2);transform.quaternion.identity();
      transform.scale.set(Math.max(.04,Math.abs(points[1]?.x-points[0]?.x)||.3),4,.02);transform.updateMatrix();
      pickTargets.current.setMatrixAt(instance,transform.matrix);
    }
    for(const ref of [bonds,sugars,letters,pickTargets]){
      ref.current.count=points.length*2;ref.current.instanceMatrix.needsUpdate=true;
      ref.current.computeBoundingSphere();
    }
    sugars.current.instanceColor&&(sugars.current.instanceColor.needsUpdate=true);
  },[geometryPoints,detailed,labelGeometry,radialScale,displayedStrand]);
  // Native caret/interval changes only recolor bonds. They must not rebuild
  // matrices, precision-pick geometry, letter glyphs or four bounding spheres.
  useLayoutEffect(()=>{
    const color=new THREE.Color(),ranges=selectedIntervals||(selectedRange?[selectedRange]:[]);let dirty=false;
    // Three allocates instance colors on first setColorAt. Subsequent writes
    // compare exact Float32 values and preserve pending upload ranges.
    if(!bonds.current.instanceColor&&points.length)bonds.current.setColorAt(0,color.set(0));
    const attribute=bonds.current.instanceColor;
    for(const [index,point] of points.entries())for(let strand=0;strand<2;strand++){
      const base=(strand^(displayedStrand==="-"?1:0))?complement(point.base):point.base;
      const offset=Math.floor(point.coord)-editableStart;
      const highlighted=ranges.some(range=>offset>=range.start&&offset<range.end);
      const baseColor=theme==="light"?({A:"#147e68",T:"#946c09",G:"#6544a0",C:"#16658a",N:"#56626d"}[base]||"#56626d"):(BASE_COLORS[base]||BASE_COLORS.N);
      color.set(highlighted?theme==="light"?"#a35a00":"#fff19c":baseColor);
      const colorOffset=(index*2+strand)*3;
      dirty=writeDirtyFloatComponent(attribute,colorOffset,color.r)||dirty;
      dirty=writeDirtyFloatComponent(attribute,colorOffset+1,color.g)||dirty;
      dirty=writeDirtyFloatComponent(attribute,colorOffset+2,color.b)||dirty;
    }
    if(dirty)attribute.needsUpdate=true;
  },[points,selectedRange,selectedIntervals,editableStart,displayedStrand,theme]);
  useLayoutEffect(()=>{
    const color=new THREE.Color(),glyph=labelGeometry.attributes.glyph,letterColor=labelGeometry.attributes.letterColor;let glyphDirty=false,colorDirty=false;
    for(const [index,point] of points.entries())for(let strand=0;strand<2;strand++){
      const instance=index*2+strand,base=(strand^(displayedStrand==="-"?1:0))?complement(point.base):point.base;
      const baseColor=theme==="light"?({A:"#147e68",T:"#946c09",G:"#6544a0",C:"#16658a",N:"#56626d"}[base]||"#56626d"):(BASE_COLORS[base]||BASE_COLORS.N);
      glyphDirty=writeDirtyFloatComponent(glyph,instance,Math.max(0,BASE_GLYPHS.indexOf(base)))||glyphDirty;
      color.set(baseColor);const offset=instance*3;
      colorDirty=writeDirtyFloatComponent(letterColor,offset,color.r)||colorDirty;
      colorDirty=writeDirtyFloatComponent(letterColor,offset+1,color.g)||colorDirty;
      colorDirty=writeDirtyFloatComponent(letterColor,offset+2,color.b)||colorDirty;
    }
    if(glyphDirty)glyph.needsUpdate=true;if(colorDirty)letterColor.needsUpdate=true;
  },[points,labelGeometry,displayedStrand,theme]);
  const feature=(event)=>{
    const point=points[Math.floor(event.instanceId/2)];
    return point?{kind:"Base pair",name:`${point.base} · ${complement(point.base)}`,start:Math.floor(point.coord),end:Math.floor(point.coord)+1,
      description:`Watson–Crick pairing · ${chrom}:${Math.floor(point.coord)+1}`}:null;
  };
  const publishRange=(offset,final=false)=>{
    const drag=selectionDrag.current;
    if(!drag||!Number.isFinite(offset))return;
    drag.end=Math.max(0,Math.min(editableLength-1,offset));
    onRange?.({start:Math.min(drag.start,drag.end),end:Math.max(drag.start,drag.end)+1},final);
  };
  const pointerOffset=event=>{
    const first=points[0],last=points.at(-1);
    if(!first||!last||last.x===first.x)return null;
    // Intersect the pointer ray with the molecule's local plane, so capture
    // keeps extending the range even after leaving the initial base mesh.
    const localRay=event.ray.clone().applyMatrix4(event.object.matrixWorld.clone().invert());
    const position=localRay.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3());
    return position?Math.floor(first.coord+(position.x-first.x)/(last.x-first.x)*(last.coord-first.coord))-editableStart:null;
  };
  const interaction={onPointerOver:(event)=>{event.stopPropagation();const selected=feature(event);if(selected)onHover(selected);},
    onPointerOut:()=>onHover(null),
    onPointerDown:event=>{
      if(interactionMode!=="select"||!detailed||event.button!==0)return;
      event.stopPropagation();
      const point=points[Math.floor(event.instanceId/2)];
      const offset=point?Math.floor(point.coord)-editableStart:-1;
      if(offset<0||offset>=editableLength)return;
      selectionDrag.current={start:offset,end:offset,x:event.clientX,y:event.clientY,moved:false};publishRange(offset);
      event.target.setPointerCapture?.(event.pointerId);
    },
    onPointerMove:event=>{
      if(!selectionDrag.current){event.stopPropagation();const hovered=feature(event);if(hovered)onHover(hovered);return;}
      event.stopPropagation();
      const drag=selectionDrag.current;
      if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>3)drag.moved=true;
      if(drag.moved)publishRange(pointerOffset(event));
    },
    onPointerUp:event=>{
      if(!selectionDrag.current)return;
      event.stopPropagation();publishRange(selectionDrag.current.moved?pointerOffset(event):selectionDrag.current.start,true);selectionDrag.current=null;
      event.target.releasePointerCapture?.(event.pointerId);
    },
    onPointerCancel:()=>{selectionDrag.current=null;},
    onClick:(event)=>{event.stopPropagation();if(interactionMode==="select")return;const selected=feature(event);if(selected)onSelect(selected);}};
  return endPhaseRender(phaseRender,<group>
    {/* Selection targets cover each base's column, not only its tiny bond.
        This makes an initial drag reliable without requiring a preparatory click. */}
    <instancedMesh ref={pickTargets} args={[undefined,undefined,INSTANCE_CAPACITY]}
      visible={interactionMode==="select"&&detailed} raycast={visibleInstanceRaycast} userData={{genomicTarget:"sequence"}} {...interaction}>
      <boxGeometry args={[1,1,1]}/><meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false}/>
    </instancedMesh>
    <instancedMesh ref={bonds} args={[undefined,undefined,INSTANCE_CAPACITY]} visible={!skeleton} raycast={visibleInstanceRaycast} userData={{genomicTarget:"sequence"}} {...interaction}>
      <cylinderGeometry args={[1,1,1,6]}/><meshStandardMaterial/>
    </instancedMesh>
    <instancedMesh ref={sugars} args={[undefined,undefined,INSTANCE_CAPACITY]} visible={detailed} raycast={visibleInstanceRaycast} userData={{genomicTarget:"sequence"}} {...interaction}>
      <sphereGeometry args={[.13,10,8]}/><meshStandardMaterial roughness={.4}/>
    </instancedMesh>
    <instancedMesh ref={letters} args={[labelGeometry,labelMaterial,INSTANCE_CAPACITY]} visible={labels} raycast={visibleInstanceRaycast} userData={{genomicTarget:"sequence"}} {...interaction}/>
  </group>);
}
function TrackInstances(props) {
  const onSelect=useCommittedEvent(props.onSelect),onHover=useCommittedEvent(props.onHover);
  return <MemoTrackInstances {...props} onSelect={onSelect} onHover={onHover}/>;
}
const MemoTrackInstances=React.memo(TrackInstancesContent);
function TrackInstancesContent({ track, row, min, max, center, span, onSelect, onHover,baseY=-3,rowSpacing=.8 }) {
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
  const gate=track[AUTOMATIC_PRESENTATION_GATE],raycast=useMemo(()=>guardAutomaticRaycast(gate,THREE.InstancedMesh.prototype.raycast),[gate]);
  useAutomaticSceneGate(gate,mesh);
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
    <instancedMesh ref={mesh} raycast={raycast} args={[undefined,undefined,160]} userData={{genomicTarget:'evidence',trackId:track.id,recordIds:track.features.map(feature=>feature.id)}}
    onPointerOver={event=>{
      if(!automaticGateCurrent(gate))return;
      event.stopPropagation();const feature=track.features[event.instanceId];
      if(feature&&automaticGateCurrent(gate))onHover({...feature,kind:feature.kind||track.kind,track:track.id,trackLabel:track.label||track.id,source:track.source,units:track.units,signal:track.signal,minimumSignalMarker:track.signal?2:undefined,description:feature.description||track.description,...(gate?{[AUTOMATIC_PRESENTATION_GATE]:gate}:{})});
    }} onPointerOut={()=>{if(automaticGateCurrent(gate))onHover(null);}}
    onClick={event=>{
      if(!automaticGateCurrent(gate))return;
      event.stopPropagation();const feature=track.features[event.instanceId];
      const eligible=[...new Set(event.intersections.filter(hit=>hit.object===event.object&&Number.isInteger(hit.instanceId)).map(hit=>hit.instanceId))].map(index=>track.features[index]).filter(Boolean).map(candidate=>({...candidate,kind:candidate.kind||track.kind,track:track.id,url:track.url,source:track.source,description:candidate.description||track.description,...(gate?{[AUTOMATIC_PRESENTATION_GATE]:gate}:{})}));
      if(feature&&automaticGateCurrent(gate))onSelect({...feature,kind:feature.kind||track.kind,track:track.id,url:track.url,source:track.source,description:feature.description||track.description,...(gate?{[AUTOMATIC_PRESENTATION_GATE]:gate}:{})},{world:event.point.toArray(),candidates:eligible});
    }}>
    <boxGeometry args={[1,track.kind==="genes"&&!track.exon ? .055 : .4,.65]}/>
    <meshStandardMaterial color={primerPresentationColor(track,colors[track.kind]||colors.custom)} transparent opacity={.88}/>
  </instancedMesh></group>;
}
function TranscriptInstances({parts,min,max,center,span,onSelect,onHover,color,appearance}){
  const mesh=useRef();
  useLayoutEffect(()=>{
    const transform=new THREE.Object3D();
    for(const [index,part] of parts.entries()){
      const left=Math.max(min,part.start),right=Math.min(max,part.end);
      transform.position.set(((left+right)/2-center)/span*22,0,.05);
      transform.scale.set(Math.max(.035,(right-left)/span*22),appearance==='coding'?.48:.2,.32);
      transform.updateMatrix();mesh.current.setMatrixAt(index,transform.matrix);
    }
    mesh.current.count=parts.length;mesh.current.instanceMatrix.needsUpdate=true;mesh.current.computeBoundingSphere();
  },[parts,min,max,center,span,appearance]);
  return <instancedMesh ref={mesh} args={[undefined,undefined,128]} userData={{genomicTarget:'evidence'}}
    onPointerOver={event=>{event.stopPropagation();const part=parts[event.instanceId];if(part)onHover(part);}} onPointerOut={()=>onHover(null)} onClick={event=>{event.stopPropagation();const part=parts[event.instanceId];if(part)onSelect(part,{world:event.point.toArray()});}}>
    <boxGeometry args={[1,1,1]}/><meshStandardMaterial color={appearance==='utr'?'#bdddd4':color} wireframe={appearance==='unknown'} roughness={.4}/>
  </instancedMesh>;
}
function TranscriptParts({gene,min,max,center,span,onSelect,onHover,color="#66dfb1"}){
  const parts=useMemo(()=>transcriptDisplaySegments(gene).filter(part=>part.end>min&&part.start<max),[gene,min,max]);
  const batches=useMemo(()=>{const groups={coding:[],utr:[],unknown:[]};for(const part of parts.slice(0,128))groups[part.segmentType==='CDS'||part.segmentType==='Stop codon'?'coding':part.segmentType.includes('UTR')?'utr':'unknown'].push(part);return Object.entries(groups).filter(([,parts])=>parts.length);},[parts]);
  return <group>{batches.map(([appearance,records])=><TranscriptInstances key={appearance} parts={records} appearance={appearance} min={min} max={max} center={center} span={span} color={color} onSelect={onSelect} onHover={onHover}/>)}{parts.length>128&&<Html position={[0,-.6,.4]} center><OverflowChoice records={parts} label={`${parts.length} transcript parts · 128 displayed`} onSelect={onSelect}/></Html>}</group>;
}
function GeneSpanMarker(props){
  const onSelect=useCommittedEvent(props.onSelect),onHover=useCommittedEvent(props.onHover);
  return <MemoGeneSpanMarker {...props} onSelect={onSelect} onHover={onHover}/>;
}
const MemoGeneSpanMarker=React.memo(GeneSpanMarkerContent);
function GeneSpanMarkerContent({gene,index,min,max,center,span,onSelect,onHover,strand="+"}){
  const start=Math.max(min,gene.start),end=Math.min(max,gene.end),x=((start+end)/2-center)/span*22,y=2.65+index*.42;
  return <group>
    {transcriptSpanSegments(gene).filter(segment=>segment.end>min&&segment.start<max).map((segment,i)=><Line key={i} points={[[((Math.max(min,segment.start)-center)/span)*22,y,0],[((Math.min(max,segment.end)-center)/span)*22,y,0]]} color="#66dfb1" lineWidth={1}/>)}
    <group position={[0,y,0]}><TranscriptParts gene={gene} min={min} max={max} center={center} span={span} onSelect={onSelect} onHover={onHover}/></group>
    <Html position={[x,y+.25,.4]} center><button onClick={()=>onSelect({...gene,kind:"genes"})} style={{fontSize:12,fontWeight:700,color:"#a5f3d4",background:"#233b33",border:"1px solid #537e6c",borderRadius:3,padding:"3px 7px",whiteSpace:"nowrap",cursor:"pointer"}}>
      {gene.name} · {transcriptDisplayIdentity(gene)} {["+","-"].includes(gene.strand)?gene.strand===strand?"→":"←":""} · CDS thick / UTR thin · {geneWindowContext(gene,min,max)}
    </button></Html>
  </group>;
}
function Molecule({ state, view, data, onSelect, onHover, peers, interactionMode, onRange, selectedRange, strand="+",selectedFeature,onNavigate,workspaceId }) {
  const phaseRender=beginPhaseRender(globalThis.window,'Molecule');
  const budget=useContext(PresentationBudgetContext),binLimit=budget.evidenceBins;
  const group = useRef();
  const invalidate=useThree(state=>state.invalidate);
  const systemReducedMotion=useReducedMotion();
  const reducedMotion=view.reducedMotion||systemReducedMotion;
  const [detail,setDetail]=useState(()=>semanticDetail(view.span));
  useLayoutEffect(()=>{setDetail(previous=>{const next=semanticDetail(view.span,previous);return Object.keys(next).every(key=>next[key]===previous[key])?previous:next;});},[view.span]);
  const shape=detail.skeleton?"coarse":detail.labels?"straight":"helix";
  const [transition,setTransition]=useState(()=>({from:shape,to:shape,t:1}));
  useLayoutEffect(()=>{setTransition(previous=>settleMotionTransition(previous,shape,reducedMotion));},[shape,reducedMotion]);
  const span = view.span,
    min = view.center - span / 2,
    max = view.center + span / 2,
    detailed = detail.detailed&&span<=180,
    skeleton = detail.skeleton,
    radialScale = Math.min(1,72 / span);
  const count = Math.min(
      detailed ? 180 : skeleton&&transition.t===1 ? 2 : Math.min(180,budget.geometrySamples),
      detailed ? Math.ceil(max)-Math.ceil(min) : Math.ceil(span),
    ),
    step = span / (count - 1);
  const geometryPoints = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const coord = detailed ? Math.ceil(min)+i+.5 : min + i * step,
          x = ((coord-view.center)/span)*22,
          angle = (coord / 10.5) * Math.PI * 2;
        const sample=mode=>mode==="coarse"?[.025,0]:mode==="straight"?[1.15,0]:[Math.cos(angle)*1.15*radialScale,Math.sin(angle)*1.15*radialScale];
        const from=sample(transition.from),to=sample(transition.to),t=transition.t*transition.t*(3-2*transition.t);
        const y=THREE.MathUtils.lerp(from[0],to[0],t),z=THREE.MathUtils.lerp(from[1],to[1],t);
        return {
          coord,
          x,
          a: [x,y,z],
          b: [x,-y,-z],
        };
      }),
    [count, step, min, span, view.center, detailed, skeleton,radialScale,transition],
  );
  const points=useMemo(()=>geometryPoints.map(point=>({...point,
    base:sequenceBase(point.coord,state,data),index:Math.floor(point.coord-state.start),
  })),[geometryPoints,data?.sequence,data?.start,state.start,state.sequence]);
  const lines = useMemo(
    () => [geometryPoints.map((p) => p.a), geometryPoints.map((p) => p.b)],
    [geometryPoints],
  );
  const trackMaxima=useMemo(()=>new Map((data?.tracks||[]).map(track=>[track.id,signalMaximum(track.features,track)])),[data?.tracks]);
  const guideComplexes=useMemo(()=>displayedGuideComplexes(state,min,max),[state.analyses,state.overlays,state.chrom,min,max]);
  const readProjection=useMemo(()=>createViewportEvidenceReader(),[]);
  const readSelection=useMemo(()=>createEvidenceSelectionReader(),[]);
  const projection=readProjection({tracks:data?.tracks,overlays:state.overlays,min,max,limit:binLimit,displayedGuides:guideComplexes.displayed,maxima:trackMaxima});
  const projectedTracks=useMemo(()=>readSelection(projection,selectedFeature,binLimit),[projection,selectedFeature,binLimit,readSelection]);
  const geneMarkers=useMemo(()=>{
    const genes=[];
    for(const track of projectedTracks.filter(track=>track.kind==="genes"))for(const feature of [...track.features,...(track.overflow||[])].filter(feature=>feature.geometry!=='summary')){
      genes.push({...feature,start:feature.recordStart??feature.start,end:feature.recordEnd??feature.end,transcriptSource:{track:track.id,source:track.source,sourceVersion:track.sourceVersion}});
    }
    return mergeTranscriptDisplayRecords(genes).filter(gene=>transcriptSpanSegments(gene).some(segment=>segment.end>min&&segment.start<max));
  },[projectedTracks,min,max]);
  useFrame((_, delta) => {
    if(transition.t<1){setTransition(current=>({...current,t:Math.min(1,current.t+delta/.3)}));invalidate();}
    if (group.current) {
      const target = view.rotation || 0;
      group.current.rotation.x = reducedMotion?target:THREE.MathUtils.damp(
        group.current.rotation.x,
        target,
        8,
        delta,
      );
      if(Math.abs(group.current.rotation.x-target)>.001)invalidate();
    }
  });
  return endPhaseRender(phaseRender,(
    <group ref={group}>
      {lines.map((line, i) => (
        <Line
          key={i}
          points={line}
          color={i ? "#607cb9" : "#64cbb7"}
          lineWidth={skeleton ? 1 : Math.max(.6,Math.min(12,5*radialScale))}
        />
      ))}
      {state.overlays.crispr !== false &&
        guideComplexes.displayed
          .map(({g,geometry}) => {
            const x = (((geometry.guide.start+geometry.guide.end)/2 - view.center) / span) * 22,
              width = Math.min(22, ((geometry.guide.end-geometry.guide.start) / span) * 22);
            const referenceMatch = guideReferenceMatch(g,geometry,data), binding=referenceMatch.description;
            return (
              <group
                key={g.id}
                position={[x, 0, 0]}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  onHover({
                    kind: g.nuclease ? `${g.nuclease} guide complex` : 'Guide candidate',
                    name: g.id,
                    start: geometry.site.start,
                    end: geometry.site.end,
                    description: `Guide ${g.sequence} · PAM ${g.pam || "unknown"} · strand ${g.strand}. ${binding}`,
                  });
                }}
                onPointerOut={() => onHover(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect({
                    kind: "CRISPR guide",
                    name: g.id,
                    start: geometry.site.start,
                    end: geometry.site.end,
                    description: binding,
                    details: g,
                  });
                }}
              >
                <mesh
                  userData={{genomicTarget:"evidence"}}
                  position={[0, 0.5, -0.3]}
                  scale={[Math.max(0.7, width / 2), 1.7, 1.3]}
                >
                  <icosahedronGeometry args={[1, 2]} />
                  <meshStandardMaterial
                    color="#d2a5fa"
                    transparent
                    opacity={0.2}
                    roughness={0.6}
                    depthWrite={false}
                  />
                </mesh>
                <Line
                  points={[
                    [-width / 2, 1.6, 0.3],
                    [width / 2, 1.6, 0.3],
                  ]}
                  color="#f3b776"
                  lineWidth={6}
                />
                <Html position={[0, 3.2, 0]} center style={{fontSize:12,color:"#d2a5fa",whiteSpace:"nowrap",pointerEvents:"none"}}>
                  {g.nuclease || 'Guide'} · {g.id}{referenceMatch.status==='matched' ? "" : " · schematic"}
                </Html>
                {geometry.pam && <mesh
                  position={[
                    (((geometry.pam.start+geometry.pam.end)/2 - view.center) / span) * 22 - x,
                    0,
                    0,
                  ]}
                >
                  <sphereGeometry args={[0.22, 12, 8]} />
                  <meshStandardMaterial
                    color="#f3b776"
                    emissive="#f3b776"
                    emissiveIntensity={0.3}
                  />
                </mesh>}
              </group>
            );
          })}
      <BasePairs points={points} geometryPoints={geometryPoints} detailed={detailed} skeleton={skeleton} radialScale={radialScale}
        displayedStrand={strand}
        theme={view.theme}
        selectedIntervals={state.selection?.kind==="interval-set"?state.selection.intervals:undefined}
        labels={detail.labels && Boolean(data?.sequence)} chrom={state.chrom}
        onSelect={onSelect} onHover={onHover} interactionMode="inspect" onRange={onRange}
        selectedRange={selectedRange} editableStart={state.start} editableLength={state.sequence.length}/>
      <Html position={[0,-2.35,0]} center style={{pointerEvents:"none",whiteSpace:"nowrap",fontSize:12,color:view.theme==="light"?"#435669":"#a5b6c3"}}>
        {Math.round(span).toLocaleString()} bp window · {skeleton?"coarse coordinate backbone; individual turns not rendered":detail.labels?`Sequence layout · ${strand} strand · 5′ → 3′ · schematic`:"idealized DNA helix, not predicted conformation"}
      </Html>
      {prioritizeTranscripts(geneMarkers,selectedFeature,6).map((gene,index)=><GeneSpanMarker key={transcriptSourceIdentity(gene)} gene={gene} index={index} min={min} max={max} center={view.center} span={span} onSelect={onSelect} onHover={onHover} strand={strand}/>)}
      {geneMarkers.length>1&&<Html position={[0,5.8,.4]} center><OverflowChoice records={geneMarkers} recordLabel={transcriptDisplayLabel} label={`${geneMarkers.length} transcripts · up to 6 displayed`} onSelect={onSelect} onNavigate={onNavigate}/></Html>}
      {guideComplexes.total>guideComplexes.displayed.length&&<Html position={[0,4.1,0]} center style={{pointerEvents:'none',fontSize:11,whiteSpace:'nowrap'}}>Guide complexes {guideComplexes.displayed.length}/{guideComplexes.total}; remaining verified sites available in tracks, all results in the analysis panel.</Html>}
      <EvidenceLanes tracks={projectedTracks} selectedFeature={selectedFeature} min={min} max={max} center={view.center} span={span} onSelect={onSelect} onHover={onHover} onNavigate={onNavigate}/>
      {state.annotations
        .flatMap(annotation=>annotationFragments(annotation,state).map((fragment,index)=>({...annotation,...fragment,renderKey:`${annotation.id}:fragment:${index}`})))
        .filter((a) => !a.hidden&&a.status!=="resolved"&&(!a.kind||a.kind==="highlight")&&a.end + state.start > min && a.start + state.start < max)
        .map((a) => (
          <mesh
            key={a.renderKey||a.id}
            position={[
              (((a.start + a.end) / 2 + state.start - view.center) / span) * 22,
              2.8,
              0,
            ]}
            onClick={() =>
              onSelect({
                ...markAnnotationInspection(a,workspaceId),
                start: a.start + state.start,
                end: a.end + state.start,
                kind: "Annotation",
              })
            }
          >
            <boxGeometry
              args={[Math.max(0.05, ((a.end - a.start) / span) * 22), 0.2, 0.5]}
            />
            <meshStandardMaterial color={a.color} transparent opacity={0.8} />
          </mesh>
        ))}
      {peers
        .filter(
          (p) =>
            p.cursor !== null &&
            p.cursor + state.start >= min &&
            p.cursor + state.start <= max,
        )
        .map((p) => (
          <group
            key={p.connectionId}
            position={[
              ((p.cursor + state.start - view.center) / span) * 22,
              3.45,
              0,
            ]}
          >
            <Line
              points={[
                [0, -1, 0],
                [0, 0, 0],
              ]}
              color={p.user.color}
              lineWidth={2}
            />
            <Html center>
              <span className="scene-user" style={{ background: p.user.color }}>
                {p.user.name}
              </span>
            </Html>
          </group>
        ))}
    </group>
  ));
}
function ReferenceHighlightMarks({state,chrom,size,length,vertical=false,position=[0,0,.85],onSelect,onFocusRecord,workspaceId}) {
  const records=state.annotations.filter(annotation=>(!annotation.kind||annotation.kind==="highlight")&&!annotation.hidden&&annotation.status!=="resolved").flatMap(annotation=>{
    if(annotation.anchor?.domain==="reference")return annotation.anchor.assembly===state.genome&&annotation.anchor.contig===chrom?[{annotation,...annotation.anchor}]:[];
    if(state.genome==="custom"||state.chrom!==chrom)return [];
    const fragments=annotationFragments(annotation,state);let cursor=0;
    return sequenceRevision(state).segments.flatMap(segment=>{
      const origin=cursor;cursor+=segment.length;
      if(segment.referenceStart==null)return [];
      return fragments.flatMap(fragment=>{const left=Math.max(origin,fragment.start),right=Math.min(cursor,fragment.end);return right>left?[{annotation,start:segment.referenceStart+left-origin,end:segment.referenceStart+right-origin}]:[];});
    });
  });
  return <group position={position}>{records.map(({annotation,start:from,end:to},index)=>{
    const start=Math.max(0,Math.min(size,from)),end=Math.max(start,Math.min(size,to));
    if(end<=start)return null;
    const center=((start+end)/2/size-.5)*length,width=Math.max(.025,(end-start)/size*length);
    return <mesh key={`${annotation.id}:${index}`} position={vertical?[0,-center,0]:[center,0,0]} onClick={event=>{event.stopPropagation();const record={...markAnnotationInspection(annotation,workspaceId),genome:state.genome,chrom,start,end,kind:"Annotation"};if(event.ctrlKey)onFocusRecord?.(record);else onSelect?.(record,{world:event.point.toArray()});}}><boxGeometry args={vertical?[.65,width,.02]:[width,.8,.02]}/><meshBasicMaterial color={annotation.color||"#f3b776"} transparent opacity={.7}/></mesh>;
  })}</group>;
}
function ReferenceHighlightSurface({genome,chrom,size,length,vertical=false,position=[0,0,.9],onReferenceHighlight}) {
  const {gl}=useThree();
  const mesh=useRef(),gesture=useRef(null),[preview,setPreview]=useState(null);
  const coordinate=event=>{
    const inverse=mesh.current.matrixWorld.clone().invert(),ray=event.ray.clone().applyMatrix4(inverse);
    const point=ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3());
    if(!point)return null;
    return Math.max(0,Math.min(size-1,Math.floor(((vertical?-point.y:point.x)/length+.5)*size)));
  };
  const clear=()=>{const current=gesture.current;gesture.current=null;setPreview(null);if(current?.target.hasPointerCapture?.(current.id))current.target.releasePointerCapture(current.id);};
  useLayoutEffect(()=>{
    const key=event=>{if(!event.isComposing&&event.keyCode!==229&&!event.defaultPrevented&&event.key==="Escape")clear();};
    const lost=event=>{if(gesture.current?.id===event.pointerId)clear();};
    window.addEventListener("keydown",key);window.addEventListener("blur",clear);
    gl.domElement.addEventListener("lostpointercapture",lost);
    return()=>{window.removeEventListener("keydown",key);window.removeEventListener("blur",clear);gl.domElement.removeEventListener("lostpointercapture",lost);clear();};
  },[gl]);
  const start=preview?Math.min(preview.anchor,preview.focus):0,end=preview?Math.max(preview.anchor,preview.focus)+1:0;
  const center=((start+end)/2/size-.5)*length,width=Math.max(.025,(end-start)/size*length);
  return <group position={position}>
    <mesh ref={mesh} onPointerDown={event=>{if(event.button!==0||event.ctrlKey)return;event.stopPropagation();const at=coordinate(event);if(at===null)return;gesture.current={anchor:at,focus:at,target:event.target,id:event.pointerId};event.target.setPointerCapture(event.pointerId);setPreview({anchor:at,focus:at});}}
      onPointerMove={event=>{if(!gesture.current)return;event.stopPropagation();const at=coordinate(event);if(at!==null){gesture.current.focus=at;setPreview({anchor:gesture.current.anchor,focus:at});}}}
      onPointerUp={event=>{if(event.button!==0||!gesture.current)return;event.stopPropagation();const {anchor,focus}=gesture.current;clear();onReferenceHighlight?.({genome,chrom,start:Math.min(anchor,focus),end:Math.max(anchor,focus)+1});}}
      onPointerCancel={clear} onClick={event=>{if(!event.ctrlKey)event.stopPropagation();}}>
      <planeGeometry args={vertical?[1,length]:[length,1.1]}/><meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} side={THREE.DoubleSide}/>
    </mesh>
    {preview&&<><mesh position={vertical?[0,-center,.03]:[center,0,.03]} raycast={()=>null}><boxGeometry args={vertical?[.65,width,.02]:[width,.8,.02]}/><meshBasicMaterial color="#ffe58a" transparent opacity={.65} depthTest={false}/></mesh><Html position={[0,vertical?-length/2-.5:1,0]} center style={{pointerEvents:"none",whiteSpace:"nowrap",color:"#ffe58a",background:"#252a30",padding:5}}>{chrom}:{(start+1).toLocaleString()}–{end.toLocaleString()} · {(end-start).toLocaleString()} bp</Html></>}
  </group>;
}
function Chromosomes({ chromosomes, state, onChromosome, onHover,onSelect,onFocusRecord,interactionMode,readOnly,onReferenceHighlight,workspaceId }) {
  const zoomInto = (event, chromosome) => {
    const native = event.nativeEvent || event;
    if (!(native.deltaY < 0) || native.biolensChromosomeZoom) return;
    native.biolensChromosomeZoom = true;
    onHover(null);
    onChromosome(chromosome);
  };
  const primary=chromosomes.filter(chromosome=>!chromosome.name.includes("_"));
  const available=primary.length?primary:chromosomes;
  const cs = [...available].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})).slice(0, 32),
    maximum = Math.max(...cs.map((c) => c.size), 1);
  const columns=8, rows=Math.ceil(cs.length/columns);
  const atlasGenes=useAtlasGenes(state.genome,cs);
  return (
    <group>
      {cs.map((c, i) => {
        const x = ((i % columns) - 3.5) * 2.8,
          y = ((rows-1)/2-Math.floor(i / columns)) * 4.5,
          height = (3 * c.size) / maximum,
          radius = Math.min(.24,height/2),
          selected = c.name === state.chrom;
        const choose=event=>{event.stopPropagation();onHover(null);if(event.ctrlKey)onChromosome(c);else onSelect?.({kind:"Chromosome",name:c.name,genome:state.genome,chrom:c.name,start:0,end:c.size},{world:event.point?.toArray()||[x,y-2.05,0]});};
        return (
          <group
            key={c.name}
            position={[x, y, 0]}
            onWheel={event => zoomInto(event, c)}
            onPointerOver={(event) => {event.stopPropagation();
              onHover({
                kind: "Chromosome",
                name: c.name,
                description: `${c.size.toLocaleString()} base pairs · ${state.genome}. One reference chromosome; length-scaled schematic, not a homologous pair or measured folding.`,
                start: 0,
                end: c.size,
              });}}
            onPointerOut={() => onHover(null)}
            onClick={choose}
          >
            <mesh position={[0,(3-height)/2,0]} userData={{pinchChromosome:{name:c.name,size:c.size,height,axisCenter:(3-height)/2,anchorDepth:ATLAS_PINCH_DEPTH}}}>
              <capsuleGeometry args={[radius,Math.max(0,height-2*radius),6,12]} />
              <meshStandardMaterial
                color={selected ? "#76e0c0" : "#8497a8"}
                roughness={0.38}
                metalness={0.15}
                emissive={selected ? "#1b5346" : "#000000"}
              />
            </mesh>
            {/* Keep tiny contigs selectable without exaggerating their rendered length. */}
            {atlasGenes[c.name]?.overview?.genes?.length>0&&<group position={[0,(3-height)/2,0]}><AtlasGeneBands overview={atlasGenes[c.name].overview} chromosome={c} height={height} radius={radius} onHover={onHover} onSelect={onSelect} onChromosome={onChromosome}/></group>}
            <mesh position={[0,0,-.8]} userData={{pinchChromosome:{name:c.name,size:c.size,height,axisCenter:(3-height)/2,anchorDepth:ATLAS_PINCH_DEPTH}}}>
              <boxGeometry args={[1.2,4.3,.1]}/>
              <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false}/>
            </mesh>
            <ReferenceHighlightMarks workspaceId={workspaceId} state={state} chrom={c.name} size={c.size} length={height} vertical position={[0,(3-height)/2,.85]} onSelect={onSelect} onFocusRecord={onFocusRecord}/>
            {interactionMode==="highlight"&&!readOnly&&<ReferenceHighlightSurface genome={state.genome} chrom={c.name} size={c.size} length={height} vertical position={[0,(3-height)/2,1]} onReferenceHighlight={onReferenceHighlight}/>}
            <Html position={[0, -2.05, 0]} center style={{ color: selected ? "#a1f5d1" : "#b7c3d2", fontSize: 12, textAlign:"center", whiteSpace:"nowrap" }}>
              <button aria-label={`Select ${c.name}`} title="Click to inspect; Ctrl-click or scroll in to open chromosome" onClick={choose} onWheelCapture={event => zoomInto(event, c)} style={{pointerEvents:"auto",background:"transparent",border:0,color:"inherit",font:"inherit",cursor:"pointer",padding:"3px 7px"}}><strong>{c.name.replace("chr", "")}</strong><br/><span style={{fontSize:12,opacity:.85}}>{c.size>=1000000?`${(c.size/1e6).toFixed(1)} Mb`:`${(c.size/1000).toFixed(1)} kb`}</span><br/><span style={{fontSize:10,opacity:.8}}>{atlasGenes[c.name]?.status==='ready'?`${atlasGenes[c.name].overview.truncated?'Partial · ':''}${atlasGenes[c.name].overview.genes.length} gene regions`:atlasGenes[c.name]?.status==='unavailable'?'Genes unavailable':state.genome==='custom'?'No reference genes':'Loading genes'}</span></button>
            </Html>
          </group>
        );
      })}
      <Html fullscreen calculatePosition={(_,__,size)=>[size.width/2,size.height/2]} style={{pointerEvents:"none"}}>
        <div style={{position:"absolute",bottom:58,left:0,width:"100%",padding:"0 10px",boxSizing:"border-box",textAlign:"center",color:"#a5b0bb",fontSize:12}}>
        Reference chromosome atlas · lengths scaled to bp · not physical folding
        <br/>Side markers: observed gene coverage summaries · exact bands: gene spans
        <br/><span style={{display:"block",textAlign:"center",marginTop:5,fontSize:12,opacity:.85}}>
          {cs.length} of {chromosomes.length} reference sequences shown{primary.length&&primary.length<chromosomes.length?" · underscore-named sequences omitted":""} · Click to inspect · Ctrl-click to open
        </span>
        </div>
      </Html>
    </group>
  );
}
function ChromosomeGeneBands({ overview,onNavigate,onHover,onSelect }){
  const mesh=useRef();
  useLayoutEffect(()=>{
    const transform=new THREE.Object3D();
    overview.genes.forEach((gene,index)=>{
      transform.position.set((gene.start+gene.end)/2/overview.size*22-11,0,.46+index*.000002);
      transform.scale.set((gene.end-gene.start)/overview.size*22,.7,.09);transform.updateMatrix();
      mesh.current.setMatrixAt(index,transform.matrix);
      mesh.current.setColorAt(index,geneColor(gene.name));
    });
    mesh.current.count=overview.genes.length;mesh.current.instanceMatrix.needsUpdate=true;
    if(mesh.current.instanceColor)mesh.current.instanceColor.needsUpdate=true;
    mesh.current.computeBoundingSphere();
  },[overview]);
  return <instancedMesh ref={mesh} args={[undefined,undefined,4000]}
    onPointerOver={event=>{event.stopPropagation();const gene=overview.genes[event.instanceId];if(gene)onHover({kind:"Gene region",name:gene.name,start:gene.start,end:gene.end,
      description:`Annotated gene span · ${overview.track?.label||overview.track?.id||"UCSC annotation"}. Color encodes gene identity, not expression/activity. Overlapping gene spans may occlude each other. ${overview.truncated?"Partial upstream annotation; missing observations are unknown.":""}`});}}
    onPointerOut={()=>onHover(null)}
    onClick={event=>{event.stopPropagation();onHover(null);const gene=overview.genes[event.instanceId];if(gene){onSelect?.({...gene,kind:"genes"},{world:event.point.toArray()});if(event.ctrlKey)onNavigate?.(Math.round((gene.start+gene.end)/2),Math.max(1000,Math.round((gene.end-gene.start)*1.2)));}}}>
    <boxGeometry args={[1,1,1]}/><meshStandardMaterial roughness={.45}/>
  </instancedMesh>;
}
function ChromosomeOverview({ chromosomes, state, view, onNavigate, onHover,onSelect,onFocusRecord, chromosomeOverview,interactionMode,readOnly,onReferenceHighlight,workspaceId }) {
  const size = chromosomes.find(c => c.name === state.chrom)?.size || Math.max(state.start + state.sequence.length, 1);
  const locus = state.sequence.length ? state.start + state.sequence.length / 2 : view.center;
  const marker = THREE.MathUtils.clamp(locus / size, 0, 1) * 22 - 11;
  const overview=chromosomeOverview?.genome===state.genome&&chromosomeOverview?.chrom===state.chrom?chromosomeOverview:null;
  return <group>
    <mesh rotation={[0,0,-Math.PI/2]} onClick={event=>{
      event.stopPropagation();
      onHover(null);
      const local=event.object.worldToLocal(event.point.clone());
      const center=THREE.MathUtils.clamp((local.y+11)/22,0,1)*size;
      if(event.ctrlKey)onNavigate?.(Math.round(center),Math.min(size,100000));
      else onSelect?.({kind:"Chromosome region",name:state.chrom,start:Math.floor(center),end:Math.min(size,Math.floor(center)+1)},{world:event.point.toArray()});
    }} onPointerOver={() => onHover({ kind: "Chromosome", name: state.chrom, start: 0, end: size,
      description: `${size.toLocaleString()} base pairs. Schematic coordinate overview, not measured chromosome conformation. Ctrl-click to explore a region.` })}
      onPointerOut={() => onHover(null)}>
      <capsuleGeometry args={[.44,21.12,8,20]} />
      <meshStandardMaterial color="#8bbeb3" roughness={.35} metalness={.18} />
    </mesh>
    <ReferenceHighlightMarks workspaceId={workspaceId} state={state} chrom={state.chrom} size={size} length={22} onSelect={onSelect} onFocusRecord={onFocusRecord}/>
    {interactionMode==="highlight"&&!readOnly&&<ReferenceHighlightSurface genome={state.genome} chrom={state.chrom} size={size} length={22} onReferenceHighlight={onReferenceHighlight}/>}
    {overview?.genes?.length>0&&<ChromosomeGeneBands overview={overview} onNavigate={onNavigate} onHover={onHover} onSelect={onSelect}/>}
    {(overview?.representativeLabels||overview?.genes||[]).filter((_,index)=>index%Math.max(1,Math.ceil((overview.representativeLabels||overview.genes).length/6))===0).slice(0,6).map(gene=>{
      const x=((gene.start+gene.end)/2)/size*22-11;
      return <group key={gene.name+gene.start} position={[x,0,0]}>
        <Line points={[[0,.5,.5],[0,1.15,.5]]} color="#8addbc" lineWidth={1}/>
        <Html position={[0,1.35,.5]} center><button onClick={event=>{onSelect?.({...gene,kind:"genes"},{world:[x,1.35,.5]});if(event.ctrlKey)onNavigate?.(Math.round((gene.start+gene.end)/2),Math.min(100000,Math.max(1000,gene.end-gene.start+2000)));}} style={{fontSize:12,color:"#b8ead4",background:"#253d33",border:"1px solid #507764",padding:"2px 5px",borderRadius:3,cursor:"pointer"}}>{gene.name}</button></Html>
      </group>;
    })}
    <mesh position={[marker, 0, .5]}>
      <boxGeometry args={[Math.max(.12, Math.min(22, state.sequence.length / size * 22)), 1.4, .16]} />
      <meshStandardMaterial color="#f3b776" emissive="#f3b776" emissiveIntensity={.35} />
    </mesh>
    <Html position={[0, 2, 0]} center style={{ whiteSpace: "nowrap", pointerEvents: "none", color: "#d7ece4" }}>
      <strong>{state.chrom}</strong> · {(size / 1e6).toFixed(2)} Mb
    </Html>
    <Html position={[-11, -1.6, 0]} center style={{ pointerEvents: "none", color: "#a9bbc8", fontSize: 12 }}>0</Html>
    <Html position={[11, -1.6, 0]} center style={{ whiteSpace: "nowrap", pointerEvents: "none", color: "#a9bbc8", fontSize: 12 }}>{size.toLocaleString()} bp</Html>
    {Array.from({length:9},(_,index)=>{
      const fraction=(index+1)/10,x=fraction*22-11;
      return <group key={index} position={[x,0,0]}>
        <Line points={[[0,-.7,.1],[0,-1,.1]]} color="#667782" lineWidth={1}/>
        <Html position={[0,-1.6,0]} center style={{pointerEvents:"none",color:"#87959f",fontSize:10,whiteSpace:"nowrap"}}>{(size*fraction/1e6).toFixed(1)} Mb</Html>
      </group>;
    })}
    <Html position={[0, -3, 0]} center style={{ whiteSpace: "nowrap", pointerEvents: "none", color: "#a9bbc8", fontSize: 12 }}>
      Ctrl-click chromosome to explore · orange marker: opened DNA locus · schematic, not physical folding
      <br/><span style={{display:"block",textAlign:"center",marginTop:8,color:"#8acfb6"}}>
        {overview?.genes?.length?`${overview.truncated?"PARTIAL · ":""}Colored regions: annotated gene spans · color = gene identity, not expression · neutral = no displayed annotation`:"Gene annotation overview loading or unavailable; neutral rod does not imply absent genes"}
      </span>
    </Html>
  </group>;
}
function CameraFraming({ level, savedCamera, controls, gesture,contentExtent=6,dockOpen=false,dockHeight=28 }) {
  const { camera, size, gl, scene } = useThree();
  useEffect(()=>attachCameraSnapshot(gl.domElement,()=>({camera,target:controls.current?.target,renderer:gl,scene})),[gl,camera,controls,scene]);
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
  const cardPlacementProps=(feature,location=props.state)=>{const key=cardPlacementKey(props.workspaceId,feature,location);return {placement:props.view.cardPositions?.[key],onPlacementChange:props.onCardPlacementChange?position=>props.onCardPlacementChange(key,position):undefined};};
  const [renderTier,setRenderTier]=useState('full');
  const [lost, setLost] = useState(false);
  const [interactiveReady,setInteractiveReady]=useState(false);
  const [record,setRecord]=useState(null);
  const [candidates,setCandidates]=useState([]);
  const [comparisons,setComparisons]=useState(()=>props.view.pinnedCards||[]);
  const recordPosition=useRef(null);
  const recordAnchorCoordinate=useRef(null);
  const controls=useRef();
  const cameraGesture=useRef(false), recentering=useRef(false);
  const htmlPortal=useRef();
  const hoverTimer=useRef();
  const delayedHover=useCallback(feature=>{clearTimeout(hoverTimer.current);if(!feature)props.onHover?.(null);else hoverTimer.current=setTimeout(()=>{if(automaticGateCurrent(feature[AUTOMATIC_PRESENTATION_GATE]))props.onHover?.(feature);},300);},[props.onHover]);
  useLayoutEffect(()=>()=>clearTimeout(hoverTimer.current),[]);
  const level = props.sceneLevel || (props.view.span >= 5000000 ? "genome" : "sequence");
  const broadFeaturePosition=feature=>{
    const chrom=feature.chrom||feature.anchor?.contig||props.state.chrom;
    if(level==="genome"){
      const primary=props.chromosomes.filter(item=>!item.name.includes("_"));
      const cs=[...(primary.length?primary:props.chromosomes)].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})).slice(0,32);
      const index=cs.findIndex(item=>item.name===chrom);
      if(index>=0)return [((index%8)-3.5)*2.8,((Math.ceil(cs.length/8)-1)/2-Math.floor(index/8))*4.5,0];
    }
    const size=props.chromosomes.find(item=>item.name===chrom)?.size;
    return [size?((feature.start+feature.end)/2/size)*22-11:0,0,.5];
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
    }
  },[props.selectedFeature]);
  const selectFeature=(feature,anchor)=>{setRecord(feature);setCandidates(anchor?.candidates||[]);recordPosition.current=anchor?.world||(level!=="sequence"?broadFeaturePosition(feature):[localXAtCoordinate((feature.start+feature.end)/2,props.view),0,0]);recordAnchorCoordinate.current=anchor?.world&&level==='sequence'?props.view.center+anchor.world[0]*(props.strand==='-'?-1:1)*props.view.span/22:(feature.start+feature.end)/2;props.onSelect?.(feature);};
  const changeComparisons=next=>{setComparisons(next);props.onPinnedCardsChange?.(next);};
  const pinRecord=feature=>{
    const assembly=feature.anchor?.assembly||feature.genome||props.state.genome,chrom=feature.anchor?.contig||feature.chrom||props.state.chrom;
    const key=[assembly,chrom,feature.id||feature.name,feature.track,feature.start,feature.end].join(":");
    const snapshot={key,record:feature,position:recordPosition.current,anchorCoordinate:recordAnchorCoordinate.current,assembly,chrom};
    changeComparisons([...comparisons.filter(item=>item.key!==key),snapshot].slice(-10));setRecord(null);setCandidates([]);
  };
  const recordLocation=(feature,position,anchorCoordinate)=>level!=="sequence"&&position?position:[localXAtCoordinate(Number.isFinite(anchorCoordinate)?anchorCoordinate:(feature.start+feature.end)/2,props.view)*(props.strand==="-"?-1:1),position?.[1]||0,position?.[2]||0];
  return endPhaseRender(phaseRender,lost ? (
    <div className="scene-fallback">
      <p>3D context unavailable. Your working sequence and draft remain available in the conventional editor.</p>
      <GraphicsRecoveryNotice onKeep={props.onKeepConventional}/>
      <button onClick={()=>props.onContextLost?.()}>Open conventional browser</button>
      <button onClick={()=>{setLost(false);props.onContextRestored?.();}}>Retry 3D</button>
    </div>
  ) : (
    <HtmlPortalContext.Provider value={htmlPortal}>
    <PresentationBudgetContext.Provider value={presentationBudgets[renderTier]}>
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
      onCreated={({ gl }) => {
        gl.domElement.addEventListener("biolens-interaction-ready",()=>setInteractiveReady(true),{once:true});
        if(gl.domElement.dataset.interactionReady==="true")setInteractiveReady(true);
        gl.domElement.addEventListener("webglcontextlost", event => {event.preventDefault();setInteractiveReady(false);setLost(true);props.onContextLost?.();},{once:true});
      }}
    >
      <RenderLoadGovernor onTier={setRenderTier}/>
      <color attach="background" args={[props.view.theme==="light"?"#e8edf3":"#252a30"]}/>
      <StudioGrid light={props.view.theme==="light"}/>
      <ambientLight intensity={1.1} />
      <directionalLight position={[8, 10, 12]} intensity={2.2} />
      <directionalLight position={[-10,-3,5]} color="#b0c9ed" intensity={.65}/>
      <group scale={[props.strand==="-"&&level==="sequence"?-1:1,1,1]}>
      {level === "genome" ? (
        <Chromosomes {...props} onSelect={selectFeature}/>
      ) : props.sceneLevel === "chromosome" ? (
        <ChromosomeOverview {...props} onSelect={selectFeature}/>
      ) : props.geneView ? (
        <GeneStructure {...props} onHover={delayedHover} onSelect={selectFeature}/>
      ) : (
        <Molecule {...props} onHover={delayedHover} onSelect={selectFeature} />
      )}
      </group>
      <SceneInteraction {...props} sceneLevel={level} controls={controls} Html={Html} enabled={level==="sequence"&&!props.readOnly}/>
      {level==='sequence'&&<AnnotationIntervalHandles {...props} Html={Html}/>}
      {level==="sequence"&&<SceneAnnotations {...props} Html={Html} onSelect={selectFeature}/>}
      {record&&<SceneRecordCard {...cardPlacementProps(record)} protectSequence={level==='sequence'&&!props.geneView} record={record} position={recordLocation(record,recordPosition.current,recordAnchorCoordinate.current)} Html={Html} candidates={candidates} onChoose={feature=>{setRecord(feature);setCandidates([]);props.onSelect?.(feature);}} onPin={pinRecord} onClose={()=>{setRecord(null);setCandidates([]);}} onFrame={props.onFocusRecord} onInspect={props.onInspect||props.onSelect}/>}
      {comparisons.slice(0,2).map((item,index)=><SceneRecordCard {...cardPlacementProps(item.record,{genome:item.assembly,chrom:item.chrom})} protectSequence={level==='sequence'&&!props.geneView} key={item.key} record={item.record} position={recordLocation(item.record,item.position,item.anchorCoordinate)} Html={Html} pinned cardIndex={index+1} anchorAvailable={item.assembly===props.state.genome&&item.chrom===props.state.chrom} anchorLabel={`${item.assembly} ${item.chrom}`} onClose={()=>changeComparisons(comparisons.filter(other=>other.key!==item.key))} onFrame={feature=>props.onFocusRecord?.({...feature,genome:item.assembly,chrom:item.chrom})} onInspect={props.onInspect||props.onSelect}/>)}
      {comparisons.length>2&&<Html fullscreen style={{pointerEvents:"none"}}><details className="scene-comparison-stack" style={{position:"absolute",right:16,bottom:64,pointerEvents:"auto",background:"var(--panel-surface,#252a30)",padding:10}}><summary>{comparisons.length-2} more pinned comparisons</summary>{comparisons.slice(2).map(item=><button key={item.key} onClick={()=>changeComparisons([item,...comparisons.filter(other=>other.key!==item.key)])}>{item.record.name||item.record.kind}</button>)}</details></Html>}
      <OrbitControls
        key={level}
        ref={controls}
        onStart={()=>{cameraGesture.current=true;}}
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
          cameraGesture.current=false;
          if(controls.current?.[PINCH_CONTROL_CLEANUP]===true)return;
          if(!["orbit","inspect",undefined].includes(props.interactionMode)||!controls.current)return;
          props.onCameraChange?.({position:controls.current.object.position.toArray(),target:controls.current.target.toArray()});
        }}
        enabled={["orbit","inspect",undefined].includes(props.interactionMode)}
        enableZoom={false}
        enablePan
        enableRotate
        enableDamping={false}
        mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }}
      />
      <CameraFraming level={level} savedCamera={props.view.camera} controls={controls} gesture={cameraGesture} dockOpen={props.view.dockOpen} dockHeight={props.view.dockHeight} contentExtent={props.geneView?Math.max(6,3.2+(props.data?.tracks||[]).filter(track=>track.kind!=="genes"&&props.state.overlays[track.kind]!==false&&props.state.overlays[track.id]!==false).length*.72):6}/>
    </Canvas>
    </PresentationBudgetContext.Provider>
    </HtmlPortalContext.Provider>
  ));
}
