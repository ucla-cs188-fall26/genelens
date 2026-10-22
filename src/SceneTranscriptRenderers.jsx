import React, {useRef,useMemo,useLayoutEffect} from 'react';
import * as THREE from 'three';
import {Html} from './ScenePresentationContext.jsx';
import Line from './StableLine.jsx';
import OverflowChoice from './SceneOverflowChoice.jsx';
import {useCommittedEvent} from './use-committed-event.js';
import {transcriptSpanSegments} from '../shared/transcript-presentation.js';
import {transcriptDisplaySegments,transcriptDisplayIdentity} from '../shared/transcript-display.js';
import {geneWindowContext} from '../shared/gene-annotation.js';

export function TranscriptInstances({parts,min,max,center,span,onSelect,onHover,color,appearance}){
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
    onPointerOver={event=>{event.stopPropagation();const part=parts[event.instanceId];if(part)onHover(part);}} onPointerOut={()=>onHover(null)} onClick={event=>{event.stopPropagation();const part=parts[event.instanceId];if(part)onSelect(part,{world:event.point.toArray(),zoom:event.ctrlKey===true});}}>
    <boxGeometry args={[1,1,1]}/><meshStandardMaterial color={appearance==='utr'?'#bdddd4':color} wireframe={appearance==='unknown'} roughness={.4}/>
  </instancedMesh>;
}
export function TranscriptParts({gene,min,max,center,span,onSelect,onHover,color="#66dfb1",showControls=true}){
  const parts=useMemo(()=>transcriptDisplaySegments(gene).filter(part=>part.end>min&&part.start<max),[gene,min,max]);
  const batches=useMemo(()=>{const groups={coding:[],utr:[],unknown:[]};for(const part of parts.slice(0,128))groups[part.segmentType==='CDS'||part.segmentType==='Stop codon'?'coding':part.segmentType.includes('UTR')?'utr':'unknown'].push(part);return Object.entries(groups).filter(([,parts])=>parts.length);},[parts]);
  return <group>{batches.map(([appearance,records])=><TranscriptInstances key={appearance} parts={records} appearance={appearance} min={min} max={max} center={center} span={span} color={color} onSelect={onSelect} onHover={onHover}/>)}{showControls&&parts.length>128&&<Html position={[0,-.6,.4]} center><OverflowChoice records={parts} label={`${parts.length} transcript parts · 128 displayed`} onSelect={onSelect}/></Html>}</group>;
}
export function GeneSpanMarker(props){
  const onSelect=useCommittedEvent(props.onSelect),onHover=useCommittedEvent(props.onHover);
  return <MemoGeneSpanMarker {...props} onSelect={onSelect} onHover={onHover}/>;
}
const MemoGeneSpanMarker=React.memo(GeneSpanMarkerContent);
function GeneSpanMarkerContent({gene,index,min,max,center,span,onSelect,onHover,strand="+",showControls=true}){
  const start=Math.max(min,gene.start),end=Math.min(max,gene.end),x=((start+end)/2-center)/span*22,y=2.65+index*.42;
  return <group>
    {transcriptSpanSegments(gene).filter(segment=>segment.end>min&&segment.start<max).map((segment,i)=><Line key={i} points={[[((Math.max(min,segment.start)-center)/span)*22,y,0],[((Math.min(max,segment.end)-center)/span)*22,y,0]]} color="#66dfb1" lineWidth={1}/>)}
    <group position={[0,y,0]}><TranscriptParts gene={gene} min={min} max={max} center={center} span={span} onSelect={onSelect} onHover={onHover} showControls={showControls}/></group>
    {showControls&&<Html position={[x,y+.25,.4]} center><button onClick={event=>{event?.stopPropagation?.();onSelect({...gene,kind:"genes"},{zoom:event?.ctrlKey===true});}} style={{fontSize:12,fontWeight:700,color:"#a5f3d4",background:"#233b33",border:"1px solid #537e6c",borderRadius:3,padding:"3px 7px",whiteSpace:"nowrap",cursor:"pointer"}}>
      {gene.name} · {transcriptDisplayIdentity(gene)} {["+","-"].includes(gene.strand)?gene.strand===strand?"→":"←":""} · CDS thick / UTR thin · {geneWindowContext(gene,min,max)}
    </button></Html>}
  </group>;
}
