import {secondaryPointerActivation,framingActivation} from '../shared/platform-shortcuts.js';
import React, {useRef,useMemo,useLayoutEffect} from 'react';
import * as THREE from 'three';
import {Html} from './ScenePresentationContext.jsx';
import Line from './StableLine.jsx';
import OverflowChoice from './SceneOverflowChoice.jsx';
import {useCommittedEvent} from './use-committed-event.js';
import {transcriptSpanSegments} from '../shared/transcript-presentation.js';
import {transcriptDisplaySegments} from '../shared/transcript-display.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent,guardAutomaticRaycast,bindAutomaticSceneGate} from '../shared/automatic-scene-gate.js';
import {combinedPresentationGate,sourceVisibilityGate} from '../shared/combined-presentation-gate.js';
import {useAutomaticSceneGate} from './use-automatic-scene-gate.js';
import {useAutomaticDOMGate} from './use-automatic-dom-gate.js';
import {transcriptFloatingLabels} from '../shared/transcript-floating-labels.js';

// A pending projection withholds actions, not pixels. Raycast and click guards
// keep the full gate; visibility follows only the source and scientific gates.
const alwaysVisible=Object.freeze({isCurrent:()=>true,subscribe:()=>()=>{}});
const transcriptVisibilityGate=(visualGate,scientificGate,permissionGate)=>visualGate??(permissionGate?combinedPresentationGate(scientificGate,permissionGate):sourceVisibilityGate(scientificGate))??alwaysVisible;

// Bounded visual projection from a current source-owned lease, never action data.
function visibleStructuralParts(parts,min,max){
 const visible=[];
 for(const part of parts){if(part.end>min&&part.start<max){visible.push(part);if(visible.length===128)break;}}
 return visible;
}

// Opt-in scalar observation only; never supplies source or action authority.
function observeTranscriptClick(node,detail){
 if(globalThis.__BIOLENS_TRANSCRIPT_CLICK_OBSERVER__!==true)return;
 try{node?.dispatchEvent(new CustomEvent('biolens-transcript-click-observed',{bubbles:true,detail}));}catch{}
}

const unavailableTranscriptDOMGate=Object.freeze({isCurrent:()=>false,subscribe:()=>()=>{}});
// Runs inside Html's independent ReactDOM root: action props, availability and
// the paid visual borrow commit/retire with the actual native button.
function TranscriptNameButton({gene,label,gate,visualGate,onSelect}){
 const node=useRef(null);
 const ref=useMemo(()=>{
  let cleanup=null;
  return element=>{
   cleanup?.();cleanup=null;node.current=element;if(!element)return;
   const borrow=visualGate?.captureDOM?.();
   const domGate=typeof visualGate?.captureDOM==='function'?borrow??unavailableTranscriptDOMGate:visualGate??gate;
   let unbind;try{unbind=bindAutomaticSceneGate(domGate,{elements:[element]});}catch(error){node.current=null;borrow?.release();throw error;}
   let active=true;const release=()=>{if(!active)return;active=false;if(node.current===element)node.current=null;unbind();borrow?.release();if(cleanup===release)cleanup=null;};
   cleanup=release;return release;
  };
 // The independent paid visual borrow follows its source. Scientific action
 // changes update disabled/click guards below without recycling that DOM slot.
 },[visualGate??gate]);
 // Committed DOM availability owns disabled; a precommit React disabled prop
 // would stay stale and suppress React delegated clicks after native enabling.
 useLayoutEffect(()=>{const apply=()=>{if(node.current){node.current.disabled=!automaticGateCurrent(gate);node.current.setAttribute('aria-disabled',String(node.current.disabled));}};apply();return gate?.subscribe(apply);},[gate]);
 return <button ref={ref} type="button" className="transcript-name-label" onClick={event=>{const secondary=secondaryPointerActivation(event);if(secondary){observeTranscriptClick(event.currentTarget,{stage:'secondary'});return;}const current=automaticGateCurrent(gate);observeTranscriptClick(event.currentTarget,{stage:'guard',current});if(!current)return;event.stopPropagation();onSelect(gene,{zoom:framingActivation(event)});observeTranscriptClick(event.currentTarget,{stage:'dispatched'});}} style={{whiteSpace:'nowrap',fontSize:11,color:'var(--panel-text,#ecedf0)',background:'var(--panel-surface,#292e36)',border:'1px solid #537e6c',borderRadius:3,padding:'2px 5px'}}>{label.text}</button>;
}
function TranscriptNameLabel({gene,label,gate,visualGate,center,span,onSelect}){
 return <Html position={[((label.start+label.end)/2-center)/span*22,-.7,.4]} center><TranscriptNameButton gene={gene} label={label} gate={gate} visualGate={visualGate} onSelect={onSelect}/></Html>;
}

export function TranscriptInstances({parts,min,max,center,span,onSelect,onHover,color,appearance,scientificGate,projectionGate,visualGate}){
  const mesh=useRef();
  const gate=useMemo(()=>combinedPresentationGate(scientificGate,projectionGate),[scientificGate,projectionGate]),raycast=useMemo(()=>projectionGate?guardAutomaticRaycast(gate,THREE.InstancedMesh.prototype.raycast):THREE.InstancedMesh.prototype.raycast,[gate,projectionGate]);
  useAutomaticSceneGate(visualGate??gate,mesh);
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
  return <instancedMesh ref={mesh} raycast={raycast} args={[undefined,undefined,128]} userData={{genomicTarget:'evidence'}}
    onPointerOver={event=>{if(!automaticGateCurrent(gate))return;event.stopPropagation();const part=parts[event.instanceId];if(part)onHover(part);}} onPointerOut={()=>{if(automaticGateCurrent(gate))onHover(null);}} onClick={event=>{if(secondaryPointerActivation(event))return;if(!automaticGateCurrent(gate))return;event.stopPropagation();const part=parts[event.instanceId];if(part)onSelect(part,{world:event.point.toArray(),zoom:framingActivation(event)});}}>
    <boxGeometry args={[1,1,1]}/><meshStandardMaterial color={appearance==='utr'?'#bdddd4':color} wireframe={appearance==='unknown'} roughness={.4}/>
  </instancedMesh>;
}
export function TranscriptParts({gene,min,max,center,span,onSelect,onHover,color="#66dfb1",showControls=true,projectionGate,preparedParts,visualGate,permissionGate,structuralParts}){
  const parts=useMemo(()=>structuralParts?visibleStructuralParts(structuralParts,min,max):preparedParts===undefined?transcriptDisplaySegments(gene).filter(part=>part.end>min&&part.start<max):(preparedParts||[]).filter(part=>part.end>min&&part.start<max),[gene,min,max,preparedParts,structuralParts]);
  const batches=useMemo(()=>{const groups={coding:[],utr:[],unknown:[]};for(const part of parts.slice(0,128))groups[part.segmentType==='CDS'||part.segmentType==='Stop codon'?'coding':part.segmentType.includes('UTR')?'utr':'unknown'].push(part);return Object.entries(groups).filter(([,parts])=>parts.length);},[parts]);
  const scientificGate=projectionGate?gene[AUTOMATIC_PRESENTATION_GATE]:undefined,gate=useMemo(()=>combinedPresentationGate(scientificGate,projectionGate),[scientificGate,projectionGate]),overflowRef=useAutomaticDOMGate(gate),select=useMemo(()=>projectionGate?(...args)=>{if(automaticGateCurrent(gate))onSelect(...args);}:onSelect,[projectionGate,gate,onSelect]);
  const labels=transcriptFloatingLabels(gene,{min,max}),visibility=transcriptVisibilityGate(visualGate,scientificGate,permissionGate);
  const overflow=<OverflowChoice records={parts} label={`${parts.length} transcript parts · 128 displayed`} onSelect={select}/>;
  return <group>{!showControls&&labels.map(label=><TranscriptNameLabel key={label.text} gene={gene} label={label} gate={gate} visualGate={visibility} center={center} span={span} onSelect={onSelect}/>)}{batches.map(([appearance,records])=><TranscriptInstances key={appearance} parts={records} appearance={appearance} min={min} max={max} center={center} span={span} color={color} visualGate={visibility} projectionGate={projectionGate} scientificGate={scientificGate} onSelect={onSelect} onHover={onHover}/>)}{showControls&&parts.length>128&&<Html position={[0,-.6,.4]} center>{projectionGate?<span ref={overflowRef}>{overflow}</span>:overflow}</Html>}</group>;
}
export function GeneSpanMarker(props){
  const onSelect=useCommittedEvent(props.onSelect),onHover=useCommittedEvent(props.onHover);
  return <MemoGeneSpanMarker {...props} onSelect={onSelect} onHover={onHover}/>;
}
const MemoGeneSpanMarker=React.memo(GeneSpanMarkerContent);
function GeneSpanMarkerContent({gene,index,min,max,center,span,onSelect,onHover,strand="+",showControls=true,projectionGate,preparedParts,visualGate,structuralParts}){
  const group=useRef(),gate=useMemo(()=>combinedPresentationGate(projectionGate?gene[AUTOMATIC_PRESENTATION_GATE]:undefined,projectionGate),[gene[AUTOMATIC_PRESENTATION_GATE],projectionGate]),label=useAutomaticDOMGate(gate);useAutomaticSceneGate(visualGate??sourceVisibilityGate(projectionGate?gene[AUTOMATIC_PRESENTATION_GATE]:undefined),group);
  const caption=transcriptFloatingLabels(gene,{min,max})[0];
  const start=Math.max(min,gene.start),end=Math.min(max,gene.end),x=((start+end)/2-center)/span*22,y=2.65+index*.42;
  return <group ref={group}>
    {transcriptSpanSegments(gene).filter(segment=>segment.end>min&&segment.start<max).map((segment,i)=><Line key={i} points={[[((Math.max(min,segment.start)-center)/span)*22,y,0],[((Math.min(max,segment.end)-center)/span)*22,y,0]]} color="#66dfb1" lineWidth={1}/>)}
    <group position={[0,y,0]}><TranscriptParts gene={gene} visualGate={visualGate} structuralParts={structuralParts} projectionGate={projectionGate} preparedParts={preparedParts} min={min} max={max} center={center} span={span} onSelect={onSelect} onHover={onHover} showControls={showControls}/></group>
    {showControls&&caption&&<Html position={[x,y+.25,.4]} center><button ref={label} onClick={event=>{if(secondaryPointerActivation(event))return;if(!automaticGateCurrent(gate))return;event?.stopPropagation?.();onSelect(gene,{zoom:framingActivation(event)});}} style={{fontSize:12,fontWeight:700,color:"#a5f3d4",background:"#233b33",border:"1px solid #537e6c",borderRadius:3,padding:"3px 7px",whiteSpace:"nowrap",cursor:"pointer"}}>
      {caption.text}
    </button></Html>}
  </group>;
}
