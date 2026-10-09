import React, { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import { coordinateAtLocalX, localXAtCoordinate, exactSequenceTarget, sequenceGestureRange, sketchPoints } from "./scene-targets.js";

/** A single DOM capture owner prevents OrbitControls and selection sharing a drag. */
export default function SceneInteraction({ state, view, controls, interactionMode, selectedRange, onRange, onBoundary, onEditAnchor, onPinPlace, onPinPreview, onSketchCreate, onGestureState, onRequestExact, Html, enabled = true, strand = "+", sketchShape = "pen" }) {
  const { camera, gl, size } = useThree();
  const latest = useRef(null), gesture = useRef(null), suppressClick = useRef(0);
  const [preview, setPreviewState] = useState(null), [stroke, setStroke] = useState(null);
  const previewRef=useRef(null);
  const setPreview=value=>{previewRef.current=value;setPreviewState(value);};
  latest.current = { state, view, selectedRange, interactionMode, enabled, strand, sketchShape, onRange, onBoundary, onEditAnchor, onPinPlace, onPinPreview, onSketchCreate, onGestureState, onRequestExact };
  const raycaster = useRef(new THREE.Raycaster());
  const projected = useRef("");
  const direction=()=>latest.current.strand==="-"?-1:1;
  const pixelsPerBase = () => {
    const a = new THREE.Vector3(-11, 0, 0).project(camera), b = new THREE.Vector3(11, 0, 0).project(camera);
    return Math.hypot((b.x-a.x)*size.width/2, (b.y-a.y)*size.height/2) / latest.current.view.span;
  };
  function ray(event) {
    const rect = gl.domElement.getBoundingClientRect();
    raycaster.current.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1, -(event.clientY-rect.top)/rect.height*2+1), camera);
    return raycaster.current.ray;
  }
  function target(event, captured = false) {
    const data = latest.current;
    if (!data.enabled) return null;
    const point = ray(event).intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1), 0), new THREE.Vector3());
    if (!point || (!captured && (Math.abs(point.y)>2.1 || Math.abs(point.x)>11.05))) return null;
    const rawCoordinate = coordinateAtLocalX(point.x*direction(), data.view);
    const coordinate = captured?Math.max(data.state.start,Math.min(data.state.start+data.state.sequence.length,rawCoordinate)):rawCoordinate;
    const exact = exactSequenceTarget(coordinate, data.state, pixelsPerBase(), data.interactionMode, data.strand);
    if(exact&&["pin","text"].includes(data.interactionMode)){
      const distance=Math.abs(coordinate-data.state.start-exact.offset)*pixelsPerBase();
      const threshold=previewRef.current?.offset===exact.offset?18:12;
      if(distance>threshold)return null;
    }
    return exact ? { ...exact, point: [localXAtCoordinate(data.state.start + (exact.kind === "boundary" ? exact.offset : exact.offset+.5), data.view)*direction(),0,0] } : null;
  }
  useEffect(() => {
    const canvas = gl.domElement;
    function release(event, cancel = false) {
      const active = gesture.current;
      if (!active || (event?.pointerId !== undefined && event.pointerId !== active.pointerId)) return;
      gesture.current = null;
      suppressClick.current=performance.now()+300;
      if (canvas.hasPointerCapture?.(active.pointerId)) canvas.releasePointerCapture(active.pointerId);
      if (controls.current) controls.current.enabled = true;
      latest.current.onGestureState?.(null);
      if (cancel) { setStroke(null); setPreview(null); latest.current.onPinPreview?.(null); return; }
      const data = latest.current;
      if (active.owner === "selection") {
        if (active.moved) data.onRange?.(active.range, true);
        else if (active.target.kind === "boundary") data.onBoundary?.(active.target.offset, { worldPoint: active.target.point, strand: data.strand });
        else data.onRange?.({start:active.target.start,end:active.target.end},true);
      } else if (active.owner === "pin") {
        const end = target(event);
        if (end) data.onPinPlace?.({offset:end.offset,strand:data.strand,presentation:{worldPoint:end.point}});
        setPreview(null); data.onPinPreview?.(null);
      } else if (active.owner === "draw" && active.points.length > 1) {
        data.onSketchCreate?.({ anchor:active.anchor, points:sketchPoints(active.points,active.shape), plane:active.plane, style:{color:"#f6bd60",width:2}, shape:active.shape });
        setStroke(null);
      }
    }
    function down(event) {
      const data = latest.current;
      if (!data.enabled || event.button !== 0) return;
      if (gesture.current) { release(undefined,true); return; }
      if (event.target !== canvas) return;
      if (data.interactionMode === "draw") {
        const selection=data.selectedRange;
        const offset=Math.max(0,Math.min(data.state.sequence.length-1,Math.floor(data.view.center-data.state.start)));
        const range=selection&&selection.end>selection.start&&selection.end+data.state.start>data.view.center-data.view.span/2&&selection.start+data.state.start<data.view.center+data.view.span/2?selection:{start:offset,end:offset+1};
        const origin=new THREE.Vector3(localXAtCoordinate(data.state.start+(range.start+range.end)/2,data.view)*direction(),0,0);
        const quaternion=camera.quaternion.clone(),normal=new THREE.Vector3(0,0,1).applyQuaternion(quaternion);
        const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,origin);
        const point=ray(event).intersectPlane(plane,new THREE.Vector3());
        if(!point)return;
        const local=point.sub(origin).applyQuaternion(quaternion.clone().invert());
        gesture.current={owner:"draw",pointerId:event.pointerId,anchor:{...range},plane:{origin:origin.toArray(),quaternion:quaternion.toArray()},worldPlane:plane,points:[[local.x,local.y,event.pressure||.5]],shape:data.sketchShape};
        setStroke({...gesture.current});
      } else {
        const hit=target(event);
        if(!hit){
          const point=ray(event).intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3());
          if(point&&Math.abs(point.x)<11&&Math.abs(point.y)<1.9&&pixelsPerBase()<12&&data.onRequestExact){data.onRequestExact(coordinateAtLocalX(point.x*direction(),data.view));event.stopImmediatePropagation();}
          return;
        }
        const owner=data.interactionMode==="pin"||data.interactionMode==="text"?"pin":"selection";
        gesture.current={owner,pointerId:event.pointerId,target:hit,x:event.clientX,y:event.clientY,moved:false,range:{start:hit.start,end:hit.end}};
        if(owner==="pin") {setPreview(hit);data.onPinPreview?.(hit);}
        else data.onRange?.({start:hit.start,end:hit.end},false);
      }
      if(controls.current)controls.current.enabled=false;
      canvas.setPointerCapture(event.pointerId);
      data.onGestureState?.(gesture.current.owner);
      event.preventDefault();event.stopImmediatePropagation();
    }
    function move(event) {
      const data=latest.current,active=gesture.current;
      if(!active){
        if(data.interactionMode==="pin"||data.interactionMode==="text"){
          const hit=target(event);setPreview(hit);data.onPinPreview?.(hit);
        }
        return;
      }
      if(active.pointerId!==event.pointerId)return;
      event.preventDefault();event.stopImmediatePropagation();
      if(active.owner==="draw"){
        const point=ray(event).intersectPlane(active.worldPlane,new THREE.Vector3());
        if(!point)return;
        const local=point.sub(new THREE.Vector3().fromArray(active.plane.origin)).applyQuaternion(new THREE.Quaternion().fromArray(active.plane.quaternion).invert());
        const last=active.points.at(-1);
        if(Math.hypot(last[0]-local.x,last[1]-local.y)<.025)return;
        if(active.points.length>=1024)active.points=active.points.filter((_,i)=>i%2===0);
        active.points.push([local.x,local.y,event.pressure||.5]);setStroke({...active,points:[...active.points]});
      }else{
        const hit=target(event,true);
        if(!hit)return;
        if(active.owner==="pin"){setPreview(hit);data.onPinPreview?.(hit);return;}
        if(Math.hypot(event.clientX-active.x,event.clientY-active.y)>=(event.pointerType==="touch"?8:4))active.moved=true;
        if(active.moved){active.range=sequenceGestureRange(active.target.offset,hit.offset,data.state.sequence.length);data.onRange?.(active.range,false);}
      }
    }
    const up=event=>{if(gesture.current){event.stopImmediatePropagation();release(event);}};
    const click=event=>{if(performance.now()<suppressClick.current)event.stopImmediatePropagation();};
    const dragover=event=>{if(latest.current.interactionMode==="pin"){event.preventDefault();const hit=target(event);setPreview(hit);latest.current.onPinPreview?.(hit);}};
    const drop=event=>{if(latest.current.interactionMode==="pin"&&event.dataTransfer?.getData("application/x-biolens-tool")==="pin"){event.preventDefault();const hit=target(event);if(hit)latest.current.onPinPlace?.({offset:hit.offset,strand:latest.current.strand,presentation:{worldPoint:hit.point}});setPreview(null);latest.current.onPinPreview?.(null);}};
    const cancel=()=>{release(undefined,true);setPreview(null);latest.current.onPinPreview?.(null);};
    const key=event=>{
      if(event.key==="Escape"){cancel();return;}
      if(!["pin","text"].includes(latest.current.interactionMode)||!previewRef.current||event.target.closest?.("input,textarea,select,.exact-tools"))return;
      const delta=({ArrowLeft:-1,ArrowRight:1,PageUp:-10,PageDown:10})[event.key];
      if(delta){
        event.preventDefault();
        const data=latest.current,offset=Math.max(0,Math.min(data.state.sequence.length,previewRef.current.offset+delta*direction()));
        const next={...previewRef.current,offset,start:offset,end:offset,point:[localXAtCoordinate(data.state.start+offset,data.view)*direction(),0,0]};
        setPreview(next);data.onPinPreview?.(next);
      }else if(event.key==="Enter"){
        event.preventDefault();const data=latest.current,hit=previewRef.current;data.onPinPlace?.({offset:hit.offset,strand:data.strand,presentation:{worldPoint:hit.point}});setPreview(null);data.onPinPreview?.(null);
      }
    };
    canvas.addEventListener("pointerdown",down,true);canvas.addEventListener("pointermove",move,true);canvas.addEventListener("pointerup",up,true);canvas.addEventListener("pointercancel",cancel,true);
    canvas.addEventListener("dragover",dragover);canvas.addEventListener("drop",drop);
    canvas.addEventListener("click",click,true);
    window.addEventListener("blur",cancel);window.addEventListener("keydown",key);
    return()=>{cancel();canvas.removeEventListener("pointerdown",down,true);canvas.removeEventListener("pointermove",move,true);canvas.removeEventListener("pointerup",up,true);canvas.removeEventListener("pointercancel",cancel,true);canvas.removeEventListener("dragover",dragover);canvas.removeEventListener("drop",drop);canvas.removeEventListener("click",click,true);window.removeEventListener("blur",cancel);window.removeEventListener("keydown",key);};
  },[camera,gl,controls]);
  useFrame(()=>{
    const data=latest.current;
    if(!data.selectedRange||!data.enabled){if(projected.current!=="hidden"){projected.current="hidden";data.onEditAnchor?.(null);}return;}
    const offset=(data.selectedRange.start+data.selectedRange.end)/2;
    const position=new THREE.Vector3(localXAtCoordinate(data.state.start+offset,data.view)*direction(),0,0).project(camera);
    const x=(position.x+1)*size.width/2,y=(1-position.y)*size.height/2;
    const visible=position.z>=-1&&position.z<=1&&Math.abs(position.x)<=1&&Math.abs(position.y)<=1;
    const value={x,y,visible,offset,kind:data.selectedRange.start===data.selectedRange.end?"boundary":"interval",exact:pixelsPerBase()>=12};
    const key=JSON.stringify({...value,x:Math.round(x),y:Math.round(y)});
    if(key!==projected.current){projected.current=key;data.onEditAnchor?.(value);}
  });
  const start=selectedRange?localXAtCoordinate(state.start+selectedRange.start,view)*(strand==="-"?-1:1):null;
  const end=selectedRange?localXAtCoordinate(state.start+selectedRange.end,view)*(strand==="-"?-1:1):null;
  return <group>
    {enabled&&selectedRange&&Math.min(start,end)<=11&&Math.max(start,end)>=-11&&<group>
      <Line points={[[Math.max(-11,Math.min(start,end)),-1.9,2.4],[Math.min(11,Math.max(start,end)),-1.9,2.4]]} color="#ffe58c" lineWidth={3}/>
      {[start,end].map((x,i)=><Line key={i} points={[[x,-2.1,2.4],[x,2,2.4]]} color="#ffe58c" lineWidth={2}/>)}
    </group>}
    {preview&&<group position={preview.point}>
      <Line points={[[0,-1.8,0],[0,2.2,0]]} color="#ffcf69" lineWidth={3}/>
      <Html position={[0,2.4,0]} center><div className="scene-pin-preview" role="status">{state.genome} · {state.chrom} · {strand}<br/>{preview.offset===0?"Before first base":preview.offset===state.sequence.length?"After last base":`Between ${state.start+preview.offset} and ${state.start+preview.offset+1}`}</div></Html>
    </group>}
    {stroke&&<group position={stroke.plane.origin} quaternion={stroke.plane.quaternion}>
      {stroke.points.length>1&&<Line points={sketchPoints(stroke.points,stroke.shape).map(p=>[p[0],p[1],0])} color="#f6bd60" lineWidth={2}/>}
      <mesh><planeGeometry args={[26,16]}/><meshBasicMaterial color="#e8c46c" opacity={.025} transparent depthWrite={false} side={THREE.DoubleSide}/></mesh>
    </group>}
  </group>;
}
