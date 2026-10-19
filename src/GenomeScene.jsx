import React, { useContext, useMemo, useRef, useState, useLayoutEffect, useCallback, useEffect } from "react";
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from '../shared/automatic-scene-gate.js';
import {beginPhaseRender,endPhaseRender} from '../shared/phase-diagnostic.js';
import {useCommitDiagnostic} from './use-commit-diagnostic.js';
import { Canvas, useFrame, useThree, addAfterEffect } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import {Html,HtmlPortalContext,PresentationBudgetContext} from './ScenePresentationContext.jsx';
import {TranscriptParts,GeneSpanMarker} from './SceneTranscriptRenderers.jsx';
import {EvidenceLanes} from './SceneEvidenceRenderers.jsx';
import {Chromosomes,ChromosomeOverview} from './SceneChromosomeRenderers.jsx';
import {geneColor} from './scene-gene-color.js';
import OverflowChoice from './SceneOverflowChoice.jsx';
import Line from './StableLine.jsx';
import {writeDirtyFloatComponent} from '../shared/dirty-float-attribute.js';
import {useReducedMotion} from './use-reduced-motion.js';
import {settleMotionTransition} from '../shared/reduced-motion-store.js';
import * as THREE from "three";
import { BASE_COLORS, complement } from "../shared/model.js";
import { genomicPan, sequenceBase } from "../shared/sequence-navigation.js";
import { guideReferenceMatch } from '../shared/guide-geometry.js';
import { displayedGuideComplexes } from '../shared/guide-presentation.js';
import {signalMaximum} from "./track-projection.js";
import {createViewportEvidenceReader,createEvidenceSelectionReader,prioritizeEvidence as prioritizeSelected} from './evidence-projection-cache.js';
import {geneExons} from "../shared/gene-annotation.js";
import {mergeTranscriptDisplayRecords,transcriptSpanSegments} from '../shared/transcript-presentation.js';
import {transcriptDisplayIdentity,transcriptSourceIdentity,transcriptDisplayLabel,prioritizeTranscripts} from '../shared/transcript-display.js';
import SceneInteraction from "./SceneInteraction.jsx";
import AnnotationIntervalHandles from './AnnotationIntervalHandles.jsx';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';
import {PINCH_CONTROL_CLEANUP} from '../shared/genomic-pinch.js';
import GraphicsRecoveryNotice from './GraphicsRecoveryNotice.jsx';
import { SceneAnnotations, SceneRecordCard } from "./SceneAnnotations.jsx";
import {cardPlacementKey} from '../shared/layout-preferences.js';
import {attachCameraSnapshot} from '../shared/camera-snapshot.js';
import { localXAtCoordinate, annotationFragments, semanticDetail } from "./scene-targets.js";
import { initialRenderLoad, observeRenderLoad, presentationBudgets } from '../shared/adaptive-presentation.js';
import {createDemandFrameSampler} from '../shared/demand-frame-sampler.js';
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
const INSTANCE_CAPACITY = 384;
const BASE_GLYPHS="ACGTRYSWKMBDHVN";
// Three's raycaster does not exclude invisible objects automatically.
// Hidden precision targets must never occlude a visible evidence object.
function visibleInstanceRaycast(raycaster,hits){if(this.visible)THREE.InstancedMesh.prototype.raycast.call(this,raycaster,hits);}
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
