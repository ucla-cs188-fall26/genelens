import React, { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import { localXAtCoordinate } from "./scene-targets.js";

export function SceneAnnotations({state,view,Html,onSelect,strand="+"}){
  const min=view.center-view.span/2,max=view.center+view.span/2;
  return <group>{(state.annotations||[]).filter(a=>!a.hidden&&a.status!=="resolved"&&a.kind!=="highlight"&&["pin","text","locus-sketch"].includes(a.kind)).filter(a=>{
    const start=state.start+(a.boundary??a.start??a.anchor?.start??0),end=state.start+(a.end??a.boundary??a.anchor?.end??a.start??0);
    return start<=max&&end>=min;
  }).slice(0,50).map(annotation=>{
    const offset=annotation.boundary??((annotation.start??annotation.anchor?.start??0)+(annotation.end??annotation.anchor?.end??annotation.start??0))/2;
    const x=localXAtCoordinate(state.start+offset,view)*(strand==="-"?-1:1),color=annotation.color||annotation.style?.color||"#f6bd60";
    const select=()=>onSelect({...annotation,kind:annotation.kind==="pin"?"Boundary pin":"Locus annotation",name:annotation.label||annotation.kind,start:state.start+(annotation.start??annotation.boundary??offset),end:state.start+(annotation.end??annotation.boundary??offset)});
    if(annotation.kind==="locus-sketch")return <group key={annotation.id} position={[x,annotation.plane?.origin?.[1]||0,annotation.plane?.origin?.[2]||0]} quaternion={annotation.plane?.quaternion||[0,0,0,1]}>
      {annotation.points?.length>1&&<Line points={annotation.points.map(p=>[p[0],p[1],.02])} color={color} lineWidth={annotation.style?.width||2} onClick={event=>{event.stopPropagation();select();}}/>}
      <Line points={[[0,0,0],[0,-.5,0]]} color={color} dashed dashSize={.1} gapSize={.07}/>
      <Html position={[0,-.6,0]} center><button className="scene-annotation-label" onClick={select}>{annotation.label||"Locus sketch"}</button></Html>
    </group>;
    return <group key={annotation.id} position={[x,0,2.4]}>
      <Line points={[[0,0,0],[0,2.3,0]]} color={color} lineWidth={2}/>
      <mesh position={[0,2.3,0]} onClick={event=>{event.stopPropagation();select();}}><sphereGeometry args={[.12,10,8]}/><meshBasicMaterial color={color}/></mesh>
      <Html position={[0,2.65,0]} center><button className="scene-annotation-label" onClick={select}>{annotation.label||"Untitled pin"}{annotation.mappingStatus==="sequence-changed"?" · sequence changed":""}</button></Html>
    </group>;
  })}</group>;
}

/** Screen-facing record; the tether starts at the record's picked world point. */
export function SceneRecordCard({record,position,Html,onClose,onFrame,onInspect}){
  const {camera,size}=useThree(),card=useRef(),leader=useRef();
  const positionRef=useRef(new THREE.Vector3());
  useFrame(()=>{
    if(!card.current||!position)return;
    positionRef.current.fromArray(position).project(camera);
    const projected=positionRef.current;
    const x=(projected.x+1)*size.width/2,y=(1-projected.y)*size.height/2;
    const offscreen=projected.z>1||projected.z< -1||x<0||x>size.width||y<0||y>size.height;
    card.current.dataset.offscreen=String(offscreen);
    card.current.style.transform=`translate(${Math.max(12,Math.min(size.width-310,x+24))}px,${Math.max(72,Math.min(size.height-240,y-100))}px)`;
    const targetX=Math.max(12,Math.min(size.width-310,x+24)),targetY=Math.max(72,Math.min(size.height-240,y-100))+36;
    if(leader.current){leader.current.setAttribute("x1",String(Math.max(0,Math.min(size.width,x))));leader.current.setAttribute("y1",String(Math.max(0,Math.min(size.height,y))));leader.current.setAttribute("x2",String(targetX));leader.current.setAttribute("y2",String(targetY));}
  });
  if(!record)return null;
  return <Html fullscreen style={{pointerEvents:"none"}}>
    <svg width={size.width} height={size.height} style={{position:"absolute",inset:0,pointerEvents:"none"}}><line ref={leader} stroke="#edc16b" strokeWidth="1.5"/></svg>
    <article ref={card} className="scene-record-card" aria-label="Anchored feature details" style={{position:"absolute",top:0,left:0,width:288,pointerEvents:"auto"}} onPointerDown={event=>event.stopPropagation()}>
      <header><strong>{record.name||record.kind||"Genomic record"}</strong><button aria-label="Close feature card" onClick={onClose}>×</button></header>
      <div>{record.kind}{record.track?` · ${record.track}`:""}</div>
      {Number.isFinite(record.start)&&<p>{record.start===record.end?`Boundary ${record.start}`:`${(record.start+1).toLocaleString()}–${record.end?.toLocaleString()} bp`}</p>}
      {record.value!==undefined&&<p>Value: {record.value}</p>}
      {record.description&&<p>{record.description}</p>}
      <div className="scene-card-actions"><button onClick={()=>onFrame?.(record)}>Focus</button><button onClick={()=>onInspect?.(record)}>All source fields</button></div>
    </article>
  </Html>;
}
