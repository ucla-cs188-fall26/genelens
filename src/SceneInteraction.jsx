import React, { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import Line from './StableLine.jsx';
import * as THREE from "three";
import { coordinateAtLocalX, localXAtCoordinate, sequenceInteractionTarget, sequenceDragPlaneNormal, sequenceGestureRange, sketchPoints } from "./scene-targets.js";
import {refreshLensProjectionRecipient} from '../shared/lens-anchor-store.js';

/** A single DOM capture owner prevents OrbitControls and selection sharing a drag. */
export default function SceneInteraction({ state, view, controls, interactionMode, selectedRange, onRange, onBoundary, onEditAnchor, onPinPlace, onPinPreview, onSketchCreate, onGestureState, onRequestExact, onGenomicPan, onReferenceHighlight, onReferenceRange, chromosomes=[], previewBoundary=null, Html, enabled = true, strand = "+", sketchShape = "pen" }) {
  const { camera, gl, size, scene } = useThree();
  const latest = useRef(null), gesture = useRef(null), suppressClick = useRef(0), cancelGesture = useRef(()=>{});
  const [preview, setPreviewState] = useState(null), [stroke, setStroke] = useState(null);
  const [dragRange,setDragRange]=useState(null);
  const [referenceRange,setReferenceRange]=useState(null);
  const refreshSelection=useRef(()=>{});
  const previewRef=useRef(null);
  const setPreview=value=>{previewRef.current=value;setPreviewState(value);};
  latest.current = { state, view, selectedRange, referenceRange, interactionMode, enabled, strand, sketchShape, onRange, onBoundary, onEditAnchor, onPinPlace, onPinPreview, onSketchCreate, onGestureState, onRequestExact, onGenomicPan, onReferenceHighlight, onReferenceRange, chromosomes };
  const raycaster = useRef(new THREE.Raycaster());
  const projected = useRef("");
  const projectedPublisher = useRef(null);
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
    ray(event);
    const geometryHit = !captured && raycaster.current.intersectObjects(scene.children,true).find(hit => {
      if(hit.object.userData.genomicTarget !== 'sequence') return false;
      for(let node=hit.object;node;node=node.parent) if(!node.visible) return false;
      return true;
    });
    const normalComponents=sequenceDragPlaneNormal(camera.getWorldDirection(new THREE.Vector3()).toArray());
    if(!normalComponents)return null;
    const normal = new THREE.Vector3(...normalComponents);
    const plane = gesture.current?.pickPlane || new THREE.Plane(normal,0);
    const point = geometryHit?.point || raycaster.current.ray.intersectPlane(plane,new THREE.Vector3());
    if (!point || (!captured && !geometryHit && (Math.hypot(point.y,point.z)>2.1 || Math.abs(point.x)>11.05))) return null;
    const rawCoordinate = coordinateAtLocalX(point.x*direction(), data.view);
    const referenceLimit=data.state.genome!=='custom' ? data.chromosomes.find(c=>c.name===data.state.chrom)?.size??1e12 : null;
    const coordinate = captured&&!gesture.current?.target?.reference&&data.interactionMode!=='highlight' ? Math.max(data.state.start,Math.min(data.state.start+data.state.sequence.length-(gesture.current?.owner==='selection'?1e-6:0),rawCoordinate)) : rawCoordinate;
    const exact=sequenceInteractionTarget(coordinate,data.state,pixelsPerBase(),data.interactionMode,data.strand,referenceLimit,gesture.current?.target?.reference);
    if(exact&&["pin","text"].includes(data.interactionMode)){
      const distance=Math.abs(coordinate-data.state.start-exact.offset)*pixelsPerBase();
      const threshold=previewRef.current?.offset===exact.offset?18:12;
      if(distance>threshold)return null;
    }
    return exact ? { ...exact, pickPlane:new THREE.Plane().setFromNormalAndCoplanarPoint(normal,point), point: [localXAtCoordinate(data.state.start + (exact.kind === "boundary" ? exact.offset : exact.offset+.5), data.view)*direction(),0,0] } : null;
  }
  function endpointAt(event){
    const data=latest.current,range=data.selectedRange;
    if(data.referenceRange)return null;
    if(data.state.selection?.kind==="interval-set")return null;
    if(!range||range.start===range.end)return null;
    const rect=gl.domElement.getBoundingClientRect();
    for(const edge of ["start","end"]){
      const point=new THREE.Vector3(localXAtCoordinate(data.state.start+range[edge],data.view)*direction(),-1.9,0).project(camera);
      const x=rect.left+(point.x+1)*rect.width/2,y=rect.top+(1-point.y)*rect.height/2;
      if(Math.hypot(x-event.clientX,y-event.clientY)<=12)return {edge,fixed:range[edge==="start"?"end":"start"]};
    }
    return null;
  }
  useEffect(() => {
    const canvas = gl.domElement;
    function release(event, cancel = false) {
      const active = gesture.current;
      if (!active || (event?.pointerId !== undefined && event.pointerId !== active.pointerId)) return;
      gesture.current = null;
      setDragRange(null);
      suppressClick.current=performance.now()+300;
      if (canvas.hasPointerCapture?.(active.pointerId)) canvas.releasePointerCapture(active.pointerId);
      if (controls.current) controls.current.enabled = ["orbit","inspect",undefined].includes(latest.current.interactionMode);
      latest.current.onGestureState?.(null);
      if (cancel) {
        if(!active.target?.reference&&active.initialRange&&active.revision===latest.current.state.sequenceRevision?.id&&["selection","handle"].includes(active.owner))latest.current.onRange?.(active.initialRange,false);
        setStroke(null); setPreview(null); latest.current.onPinPreview?.(null); return;
      }
      const data = latest.current;
      if(active.owner==='selection'&&(active.target.reference||(data.interactionMode==='highlight'&&(active.range.start<0||active.range.end>data.state.sequence.length)))){
        const callback=data.interactionMode==='highlight'?data.onReferenceHighlight:data.onReferenceRange;
        setReferenceRange(active.range);
        callback?.({genome:data.state.genome,chrom:data.state.chrom,start:data.state.start+active.range.start,end:data.state.start+active.range.end});
        return;
      }
      if (active.owner === "handle")data.onRange?.(active.range,true);
      else if (active.owner === "selection") {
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
      setReferenceRange(null);
      if(event.ctrlKey){
        const point=ray(event).intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3());
        if(point&&Math.abs(point.x)<=11&&Math.abs(point.y)<=2.1){
          data.onRequestExact?.(coordinateAtLocalX(point.x*direction(),data.view));
          suppressClick.current=performance.now()+300;
          event.preventDefault();event.stopImmediatePropagation();return;
        }
      }
      // Visible evidence owns its hit before the broad mathematical sequence
      // plane. Real base geometry still wins when it is the nearer target.
      if(["orbit","inspect",undefined].includes(data.interactionMode)){
        ray(event);
        const hit=raycaster.current.intersectObjects(scene.children,true).find(item=>{
          if(!item.object.userData.genomicTarget)return false;
          for(let node=item.object;node;node=node.parent)if(!node.visible)return false;
          return true;
        });
        if(hit?.object.userData.genomicTarget==="evidence")return;
      }
      const handle=["orbit","inspect","select","highlight"].includes(data.interactionMode)?endpointAt(event):null;
      if(handle){
        gesture.current={owner:"handle",pointerId:event.pointerId,fixed:handle.fixed,range:{...data.selectedRange},initialRange:{...data.selectedRange},revision:data.state.sequenceRevision?.id};
      }else if (data.interactionMode === "draw") {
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
        if(!hit)return;
        const owner=data.interactionMode==="pin"||data.interactionMode==="text"?"pin":"selection";
        gesture.current={owner,pointerId:event.pointerId,target:hit,pickPlane:hit.pickPlane,x:event.clientX,y:event.clientY,moved:false,range:{start:hit.start,end:hit.end},initialRange:data.selectedRange?{...data.selectedRange}:null,revision:data.state.sequenceRevision?.id};
        if(owner==="pin") {setPreview(hit);data.onPinPreview?.(hit);}
        else {setDragRange({start:hit.start,end:hit.end});if(!hit.reference&&hit.start>=0&&hit.end<=data.state.sequence.length)data.onRange?.({start:hit.start,end:hit.end},false);}
      }
      if(controls.current)controls.current.enabled=false;
      gesture.current.lastPointer={clientX:event.clientX,clientY:event.clientY,pointerId:event.pointerId,buttons:event.buttons,pointerType:event.pointerType};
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
      if(['selection','handle'].includes(active.owner)){
        if(!(event.buttons&1)){release(event);return;}
        if((event.buttons&2)&&active.lastPointer){
          const previous=ray(active.lastPointer).intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3());
          const current=ray(event).intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3());
          if(previous&&current)data.onGenomicPan?.((previous.x-current.x)*data.view.span/22*direction(),{position:camera.position.toArray(),target:controls.current?.target.toArray()||[0,0,0]});
          active.moved=true;
        }
        active.lastPointer={clientX:event.clientX,clientY:event.clientY,pointerId:event.pointerId,buttons:event.buttons,pointerType:event.pointerType};
      }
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
        if(active.owner==="handle"){
          const point=ray(event).intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3());
          const boundary=Math.max(0,Math.min(data.state.sequence.length,Math.round(coordinateAtLocalX(point.x*direction(),data.view)-data.state.start)));
          active.range={start:Math.min(active.fixed,boundary),end:Math.max(active.fixed,boundary)};data.onRange?.(active.range,false);return;
        }
        if(active.owner==="pin"){setPreview(hit);data.onPinPreview?.(hit);return;}
        if(Math.hypot(event.clientX-active.x,event.clientY-active.y)>=(event.pointerType==="touch"?8:4))active.moved=true;
        if(active.moved){active.range=active.target.reference||data.interactionMode==='highlight'?{start:Math.min(active.target.offset,hit.offset),end:Math.max(active.target.offset,hit.offset)+1}:sequenceGestureRange(active.target.offset,hit.offset,data.state.sequence.length);setDragRange(active.range);if(!active.target.reference&&active.range.start>=0&&active.range.end<=data.state.sequence.length)data.onRange?.(active.range,false);}
      }
    }
    const up=event=>{if(gesture.current){event.stopImmediatePropagation();if(!(event.buttons&1))release(event);}};
    const mouseup=event=>{if(event.button===0&&gesture.current){event.stopImmediatePropagation();release();}};
    const lostCapture=event=>{
      const active=gesture.current;
      if(!active||event.pointerId!==active.pointerId)return;
      // Some browser/control combinations release capture when the secondary
      // button is released, even though the primary selection drag continues.
      if(active.lastPointer?.buttons&1){
        try{canvas.setPointerCapture(active.pointerId);return;}catch{}
      }
      release(undefined,true);
    };
    const click=event=>{if(performance.now()<suppressClick.current)event.stopImmediatePropagation();};
    const dragover=event=>{if(latest.current.interactionMode==="pin"){event.preventDefault();const hit=target(event);setPreview(hit);latest.current.onPinPreview?.(hit);}};
    const drop=event=>{if(latest.current.interactionMode==="pin"&&event.dataTransfer?.getData("application/x-biolens-tool")==="pin"){event.preventDefault();const hit=target(event);if(hit)latest.current.onPinPlace?.({offset:hit.offset,strand:latest.current.strand,presentation:{worldPoint:hit.point}});setPreview(null);latest.current.onPinPreview?.(null);}};
    const cancel=()=>{release(undefined,true);setReferenceRange(null);setPreview(null);latest.current.onPinPreview?.(null);};
    cancelGesture.current=cancel;
    refreshSelection.current=()=>{
      const active=gesture.current;
      if(!active?.lastPointer||!['selection','handle'].includes(active.owner))return;
      active.moved=true;
      // Reproject the endpoint after zoom/pan, retaining the original anchor.
      move({...active.lastPointer,buttons:1,preventDefault(){},stopImmediatePropagation(){}});
    };
    const wheel=event=>{
      if(gesture.current&&!['selection','handle'].includes(gesture.current.owner)){event.preventDefault();event.stopImmediatePropagation();return;}
      if(!latest.current.enabled)return;
      const normal=sequenceDragPlaneNormal(camera.getWorldDirection(new THREE.Vector3()).toArray());
      const point=normal&&ray(event).intersectPlane(new THREE.Plane(new THREE.Vector3(...normal),0),new THREE.Vector3());
      if(point)event.biolensZoomCoordinate=coordinateAtLocalX(point.x*direction(),latest.current.view);
    };
    const key=event=>{
      if(event.isComposing||event.keyCode===229||event.defaultPrevented)return;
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
    canvas.addEventListener("mouseup",mouseup,true);
    canvas.addEventListener("lostpointercapture",lostCapture,true);
    canvas.addEventListener("wheel",wheel,{capture:true,passive:false});
    window.addEventListener("blur",cancel);window.addEventListener("keydown",key);
    canvas.dataset.interactionReady='true';
    canvas.dispatchEvent(new Event('biolens-interaction-ready'));
    return()=>{delete canvas.dataset.interactionReady;cancel();refreshSelection.current=()=>{};canvas.removeEventListener("lostpointercapture",lostCapture,true);canvas.removeEventListener("mouseup",mouseup,true);canvas.removeEventListener("pointerdown",down,true);canvas.removeEventListener("pointermove",move,true);canvas.removeEventListener("pointerup",up,true);canvas.removeEventListener("pointercancel",cancel,true);canvas.removeEventListener("dragover",dragover);canvas.removeEventListener("drop",drop);canvas.removeEventListener("click",click,true);canvas.removeEventListener("wheel",wheel,true);window.removeEventListener("blur",cancel);window.removeEventListener("keydown",key);};
  },[camera,gl,controls]);
  useEffect(()=>{refreshSelection.current();},[view.center,view.span]);
  useEffect(()=>{cancelGesture.current();setReferenceRange(null);},[interactionMode,enabled,state.genome,state.chrom,state.start,state.sequenceRevision?.id]);
  useEffect(()=>{
    if(!["pin","text"].includes(interactionMode))return;
    if(!Number.isInteger(previewBoundary)||previewBoundary<0||previewBoundary>state.sequence.length){if(previewRef.current?.source==="numeric")setPreview(null);return;}
    setPreview({kind:"boundary",offset:previewBoundary,start:previewBoundary,end:previewBoundary,strand,source:"numeric",point:[localXAtCoordinate(state.start+previewBoundary,view)*(strand==="-"?-1:1),0,0]});
  },[previewBoundary,interactionMode,state.start,state.sequence.length,view.center,view.span,strand]);
  useFrame(()=>{
    const data=latest.current;
    refreshLensProjectionRecipient(projected,projectedPublisher,data.onEditAnchor);
    if(!data.selectedRange||!data.enabled||data.referenceRange||gesture.current?.target?.reference){if(projected.current!=="hidden"){projected.current="hidden";data.onEditAnchor?.(null);}return;}
    const offset=(data.selectedRange.start+data.selectedRange.end)/2;
    const position=new THREE.Vector3(localXAtCoordinate(data.state.start+offset,data.view)*direction(),0,0).project(camera);
    const x=(position.x+1)*size.width/2,y=(1-position.y)*size.height/2;
    const visible=position.z>=-1&&position.z<=1&&Math.abs(position.x)<=1&&Math.abs(position.y)<=1;
    const disjoint=data.state.selection?.kind==="interval-set";
    const value={x,y,visible,offset,kind:disjoint?"interval-set":data.selectedRange.start===data.selectedRange.end?"boundary":"interval",exact:!disjoint&&pixelsPerBase()>=12};
    const key=JSON.stringify({...value,x:Math.round(x),y:Math.round(y)});
    if(key!==projected.current){projected.current=key;data.onEditAnchor?.(value);}
  });
  const visibleRange=dragRange||referenceRange||selectedRange;
  const start=visibleRange?localXAtCoordinate(state.start+visibleRange.start,view)*(strand==="-"?-1:1):null;
  const end=visibleRange?localXAtCoordinate(state.start+visibleRange.end,view)*(strand==="-"?-1:1):null;
  return <group>
    {enabled&&state.selection?.kind==="interval-set"&&state.selection.intervals.map((range,index)=>{
      const left=localXAtCoordinate(state.start+range.start,view)*(strand==="-"?-1:1),right=localXAtCoordinate(state.start+range.end,view)*(strand==="-"?-1:1);
      return Math.min(left,right)<=11&&Math.max(left,right)>=-11?<Line key={index} points={[[Math.max(-11,Math.min(left,right)),-1.9,.03],[Math.min(11,Math.max(left,right)),-1.9,.03]]} color="#ffe58c" lineWidth={4}/>:null;
    })}
    {enabled&&state.selection?.kind!=="interval-set"&&visibleRange&&Math.min(start,end)<=11&&Math.max(start,end)>=-11&&<group>
      {dragRange&&<Html position={[0,-2.5,0]} center><div className="scene-user" role="status">Region: {state.chrom}:{(state.start+dragRange.start+1).toLocaleString()}–{(state.start+dragRange.end).toLocaleString()} · Wheel zoom · Hold right button to pan</div></Html>}
      <Line points={[[Math.max(-11,Math.min(start,end)),-1.9,.03],[Math.min(11,Math.max(start,end)),-1.9,.03]]} color="#ffe58c" lineWidth={3}/>
      {[start,end].map((x,i)=><Line key={i} points={[[x,-2.1,.03],[x,2,.03]]} color="#ffe58c" lineWidth={2}/>)}
      {!referenceRange&&!gesture.current?.target?.reference&&[start,end].map((x,i)=><mesh key={`handle-${i}`} position={[x,-1.9,0]}><sphereGeometry args={[.095,12,8]}/><meshBasicMaterial color="#fff2bd" depthTest={false}/></mesh>)}
    </group>}
    {preview&&<group position={preview.point}>
      <Line points={[[0,-1.8,0],[0,2.2,0]]} color="#ffcf69" lineWidth={3}/>
      <Html position={[0,2.4,0]} center><div className="scene-pin-preview" role="status">{state.genome} · {state.chrom} · {strand}<br/>Project: {preview.offset===0?"Before first base":preview.offset===state.sequence.length?"After last base":`Between ${preview.offset} and ${preview.offset+1}`}</div></Html>
    </group>}
    {stroke&&<group position={stroke.plane.origin} quaternion={stroke.plane.quaternion}>
      {stroke.points.length>1&&<Line points={sketchPoints(stroke.points,stroke.shape).map(p=>[p[0],p[1],0])} color="#f6bd60" lineWidth={2}/>}
      <mesh><planeGeometry args={[26,16]}/><meshBasicMaterial color="#e8c46c" opacity={.025} transparent depthWrite={false} side={THREE.DoubleSide}/></mesh>
    </group>}
  </group>;
}
