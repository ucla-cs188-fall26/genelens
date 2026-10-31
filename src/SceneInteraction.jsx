import {observePinToolDrag,readPinToolDrag,endPinToolDrag} from './pin-tool-drag.js';
import {secondaryPointerActivation,framingActivation} from '../shared/platform-shortcuts.js';
import {selectionEdgeVector,boundedSelectionPan} from '../shared/selection-edge-pan.js';
import {readScenePan} from '../shared/viewer-navigation.js';
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import Line from './StableLine.jsx';
import * as THREE from "three";
import { coordinateAtLocalX, localXAtCoordinate, sequenceInteractionTarget, sequenceDragPlaneNormal, sequenceGestureRange, sketchPoints } from "./scene-targets.js";
import {refreshLensProjectionRecipient} from '../shared/lens-anchor-store.js';
import {pinchContacts,genomicPinchView,chromosomePinchRayCoordinate,withPinchControlCleanup} from '../shared/genomic-pinch.js';
import {keyboardControlOwnsEvent} from '../shared/keyboard-ownership.js';
import {sequenceHighlightContext} from '../shared/broad-highlight.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {workingHighlightContext,highlightInterval,highlightOwnerStatus,highlightFocusFromReference,highlightReferenceCoordinate,HIGHLIGHT_NAVIGATION_CONFIRMATION_MS} from '../shared/highlight-gesture.js';

// Scalar projected endpoints keep unchanged selection geometry stable across
// acknowledgments and scientific-result publications without delaying movement.
function SelectionLine({start,end,bottom=-1.9,top=bottom,lineWidth=3}){
  const points=useMemo(()=>[[start,bottom,.03],[end,top,.03]],[start,end,bottom,top]);
  return <Line points={points} color="#ffe58c" lineWidth={lineWidth}/>;
}

/** A single DOM capture owner prevents OrbitControls and selection sharing a drag. */
export default function SceneInteraction({ state, view, controls, interactionMode, highlightPlacement='drag', selectedRange, onRange, onBoundary, onEditAnchor, onPinPlace, onPinPreview, onSketchCreate, onGestureState, onRequestExact, onGenomicPan, onPinchView, onPinchChromosome,wheelNavigation,graphicalSelection, sceneLevel='sequence', readOnly=false, workspaceId, userId, layout, onReferenceHighlight, onReferenceRange, readHighlightOwner,pinToolDragOwner,onCommitHighlight,onHighlightNavigate,onCameraChange,chromosomes=[],highlightChromosomeAssembly=state.genome, previewBoundary=null, Html, highlightStatusPortal, enabled = true, strand = "+", sketchShape = "pen", annotationColor = "#66dfb1" }) {
  const { camera, gl, size, scene } = useThree();
  const latest = useRef(null), gesture = useRef(null), suppressClick = useRef(0), cancelGesture = useRef(()=>{});
  const [preview, setPreviewState] = useState(null), [stroke, setStroke] = useState(null);
  const [dragRange,setDragRange]=useState(null);
  const [referenceRange,setReferenceRange]=useState(null);
  const pendingHighlight=useRef(null),highlightVisualKey=useRef(''),highlightProjectionKey=useRef('');
  const [highlightUI,setHighlightUI]=useState(null),[highlightVisual,setHighlightVisual]=useState(null);
  const updateHighlight=useRef(()=>{}),retireHighlight=useRef(()=>{}),commitPendingHighlight=useRef(()=>{}),highlightPreviewKey=useRef(()=>{}),pinPreviewKey=useRef(()=>{});
  const refreshSelection=useRef(()=>{}),advanceSelectionEdge=useRef(()=>{});
  const previewRef=useRef(null);
  const numericPreviewOrigin=useRef(null);
  const setPreview=value=>{const next=value?{...value,origin:value.origin??gestureOrigin()}:null;previewRef.current=next;setPreviewState(next);};
  latest.current = { state, view, selectedRange, referenceRange, interactionMode, highlightPlacement, enabled, strand, sketchShape, annotationColor, onRange, onBoundary, onEditAnchor, onPinPlace, onPinPreview, onSketchCreate, onGestureState, onRequestExact, onGenomicPan, onPinchView,onPinchChromosome,wheelNavigation,graphicalSelection,sceneLevel,readOnly,workspaceId,userId,onReferenceHighlight, onReferenceRange,readHighlightOwner,onCommitHighlight,onHighlightNavigate,onCameraChange, chromosomes,highlightChromosomeAssembly };
  const raycaster = useRef(new THREE.Raycaster());
  const projected = useRef("");
  const projectedPublisher = useRef(null);
  const direction=()=>latest.current.strand==="-"?-1:1;
  // Canvas aspect and dock view offsets describe layout, not a request to move
  // a biological endpoint. Camera pose and optical zoom remain navigation.
  function highlightNavigationKey(){
    const data=latest.current;
    return JSON.stringify([data.sceneLevel,data.view.center,data.view.span,data.state.genome,data.state.chrom,data.state.start,data.state.sequenceRevision?.id,camera.matrixWorld.elements,camera.zoom,camera.fov,camera.filmOffset,camera.filmGauge]);
  }
  const pixelsPerBase = () => {
    const a = new THREE.Vector3(-11, 0, 0).project(camera), b = new THREE.Vector3(11, 0, 0).project(camera);
    return Math.hypot((b.x-a.x)*size.width/2, (b.y-a.y)*size.height/2) / latest.current.view.span;
  };
  function ray(event) {
    const rect = gl.domElement.getBoundingClientRect();
    raycaster.current.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1, -(event.clientY-rect.top)/rect.height*2+1), camera);
    return raycaster.current.ray;
  }
  function highlightOwner(){
    const data=latest.current;
    if(data.readHighlightOwner)return data.readHighlightOwner();
    return {workspaceId:data.workspaceId,userId:data.userId,isLive:true,canEdit:!data.readOnly,state:data.state,generation:0,location:data.state,navigation:null};
  }
  // One active gesture retains immutable biological primitives, not new state.
  // Camera center/span/matrices are intentionally excluded: navigation may move
  // the endpoint while its original biological anchor stays fixed.
  function gestureOrigin(){
    const data=latest.current,owner=highlightOwner();
    if(!owner?.isLive||!owner.canEdit||data.readOnly||!data.enabled||owner.workspaceId!==data.workspaceId||owner.userId!==data.userId)return null;
    const source=value=>value&&[value.genome,value.chrom,value.start,value.sequence,value.sequenceRevision?.id,declaredSourceVersion(value)];
    return {workspaceId:owner.workspaceId,userId:owner.userId,generation:owner.generation,lifetime:owner.interactionLifetime,revision:Number.isInteger(owner.revision)?owner.revision:null,headId:owner.events?.[owner.revision-1]?.id??null,working:source(owner.state),display:source(data.state),strand:data.strand,mode:data.interactionMode};
  }
  function ownsGesture(origin){
    const current=gestureOrigin(),same=(left,right)=>!!left&&!!right&&left.length===right.length&&left.every((value,index)=>Object.is(value,right[index]));
    if(!origin||!current||!['workspaceId','userId','generation','lifetime','strand','mode'].every(key=>Object.is(origin[key],current[key]))||!same(origin.working,current.working)||!same(origin.display,current.display))return false;
    if(origin.revision!==null){
      const owner=highlightOwner(),events=owner.events;
      if(!Array.isArray(events)||!Number.isInteger(owner.revision)||owner.revision<origin.revision||(events[origin.revision-1]?.id??null)!==origin.headId)return false;
      for(let index=origin.revision;index<events.length;index++)if(['edit','batch','load','restore'].includes(events[index].type))return false;
    }
    return true;
  }
  function surfacePick(event,snapshot=null){
    ray(event);
    const data=latest.current,objects=[];
    scene.traverse(object=>{const descriptor=object.userData.highlightSurface;if(!descriptor)return;for(let parent=object;parent;parent=parent.parent)if(!parent.visible)return;if(snapshot&&(descriptor.context.genome!==snapshot.context.genome||descriptor.context.chrom!==snapshot.context.chrom))return;objects.push(object);});
    // While captured, project onto the matching rod plane even outside its face.
    const hit=snapshot?objects[0]:raycaster.current.intersectObjects(objects,false)[0]?.object;
    if(!hit)return null;
    const descriptor=hit.userData.highlightSurface,localRay=raycaster.current.ray.clone().applyMatrix4(new THREE.Matrix4().copy(hit.matrixWorld).invert()),point=localRay.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3());
    if(!point)return null;
    const base=Math.max(0,Math.min(descriptor.size-1,Math.floor(((descriptor.vertical?-point.y:point.x)/descriptor.length+.5)*descriptor.size)));
    return {context:descriptor.context,base,object:hit};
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
    // Idle navigation must not turn nearby empty space into DNA. Only an
    // already captured range (or an explicit annotation placement tool) may
    // project onto the extensible drag plane without visible sequence geometry.
    if(!captured&&["orbit","inspect","select",undefined].includes(data.interactionMode)&&!geometryHit)return null;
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
    const touches=new Map(),cancelledContacts=new Set(),ignoredContacts=new Set();let pinch=null,draining=false,cleaning=false,delegatedControl=null;
    const rememberCancelled=id=>{cancelledContacts.delete(id);cancelledContacts.add(id);while(cancelledContacts.size>32)cancelledContacts.delete(cancelledContacts.values().next().value);};
    const cleanupControl=id=>{const event=new PointerEvent('pointercancel',{pointerId:id,pointerType:'touch',bubbles:true});event.biolensControlCleanup=true;withPinchControlCleanup(controls.current,()=>canvas.dispatchEvent(event));};
    // Only a transient contact identity is retained here. OrbitControls receives
    // the original down/moves/up and owns all navigation mathematics.
    const delegateControl=event=>{if(event.pointerType!=='touch'&&latest.current.interactionMode==='select'&&controls.current?.enabled)delegatedControl={pointerId:event.pointerId};};
    const cancelDelegatedControl=()=>{const contact=delegatedControl;if(!contact)return;delegatedControl=null;const wasCleaning=cleaning;cleaning=true;try{cleanupControl(contact.pointerId);}finally{cleaning=wasCleaning;}if(controls.current)controls.current.enabled=["orbit","inspect","select",undefined].includes(latest.current.interactionMode);};
    const delegatedUp=event=>{if(delegatedControl?.pointerId===event.pointerId&&event.buttons===0)delegatedControl=null;};
    const delegatedMove=event=>{if(delegatedControl?.pointerId===event.pointerId&&event.buttons===0)cancelDelegatedControl();};
    const ownerKey=()=>{const d=latest.current;return JSON.stringify([d.workspaceId,d.userId,d.state.genome,d.state.chrom,d.state.start,d.state.sequenceRevision?.id,d.strand]);};
    const block=event=>{event.preventDefault();event.stopImmediatePropagation();};
    function finishPinch(){
      if(!pinch&&!draining)return;
      pinch=null;draining=false;suppressClick.current=performance.now()+500;
      if(controls.current)controls.current.enabled=["orbit","inspect","select",undefined].includes(latest.current.interactionMode);
      latest.current.onGestureState?.(null);
    }
    function cancelTouches(){
      if(cleaning)return;cleaning=true;
      const ids=[...new Set([...touches.keys(),...ignoredContacts])];touches.clear();ignoredContacts.clear();
      // OrbitControls owns private first-touch state. Its public DOM cancel
      // listener removes that state even when controls are disabled. Our own
      // cancellation listener is guarded, so this cannot recurse or annotate.
      for(const id of ids){rememberCancelled(id);cleanupControl(id);if(canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);}
      finishPinch();cleaning=false;
    }
    function beginPinch(){
      const pair=pinchContacts([...touches.values()]);if(!pair)return;
      release(undefined,true);setReferenceRange(null);setStroke(null);setPreview(null);latest.current.onPinPreview?.(null);
      const data=latest.current,normal=sequenceDragPlaneNormal(camera.getWorldDirection(new THREE.Vector3()).toArray());
      const plane=normal&&new THREE.Plane(new THREE.Vector3(...normal),0),point=plane&&ray(pair).intersectPlane(plane,new THREE.Vector3());
      draining=true;
      if(controls.current)controls.current.enabled=false;
      data.onGestureState?.('pinch');
      for(const id of touches.keys())try{canvas.setPointerCapture(id);}catch{}
      if(!point)return;
      if(data.sceneLevel==='genome'){
        ray(pair);const hit=raycaster.current.intersectObjects(scene.children,true).find(hit=>hit.object.userData.pinchChromosome&&hit.object.visible);
        if(hit){const chromosome=hit.object.userData.pinchChromosome,localRay=raycaster.current.ray.clone().applyMatrix4(new THREE.Matrix4().copy(hit.object.parent.matrixWorld).invert()),anchor=chromosomePinchRayCoordinate(chromosome,localRay.origin.toArray(),localRay.direction.toArray());if(anchor!==null)pinch={...pair,plane,chromosome,anchor,opened:false};}
      }else{
        const project=data.state.genome==='custom';
        const size=project?data.state.sequence.length:data.chromosomes.find(c=>c.name===data.state.chrom)?.size||Math.max(data.state.start+data.state.sequence.length,1);
        const capture=data.sceneLevel==='chromosome'?{center:(project?data.state.start:0)+size/2,span:size}:data.view;
        const strand=data.sceneLevel==='chromosome'?'+':data.strand;
        pinch={...pair,plane,span:capture.span,anchor:coordinateAtLocalX(point.x*(strand==='-'?-1:1),capture),strand};
      }
    }
    function touchDown(event){
      if(event.pointerType!=='touch'||event.target!==canvas||!latest.current.onPinchView)return false;
      // A fresh down (including browser reuse of an ID) begins a new lifetime.
      cancelledContacts.delete(event.pointerId);
      ignoredContacts.delete(event.pointerId);
      if(gesture.current&&['draw','pin'].includes(gesture.current.owner)){
        ignoredContacts.add(event.pointerId);try{canvas.setPointerCapture(event.pointerId);}catch{}block(event);return true;
      }
      touches.set(event.pointerId,{clientX:event.clientX,clientY:event.clientY});
      if(touches.size===2&&!draining)beginPinch();
      if(draining){try{canvas.setPointerCapture(event.pointerId);}catch{}block(event);return true;}return false;
    }
    function touchMove(event){
      if(ignoredContacts.has(event.pointerId)){block(event);return true;}
      if(!touches.has(event.pointerId))return false;
      touches.set(event.pointerId,{clientX:event.clientX,clientY:event.clientY});
      if(!draining)return false;
      block(event);const pair=pinchContacts([...touches.values()]);if(!pinch||!pair)return true;
      if(pinch.chromosome){if(!pinch.opened&&pair.distance>pinch.distance*1.02){pinch.opened=true;latest.current.onPinchChromosome?.(pinch.chromosome,pinch.anchor);}return true;}
      const point=ray(pair).intersectPlane(pinch.plane,new THREE.Vector3());
      const next=point&&genomicPinchView(pinch,pair.distance,point.x);if(next)latest.current.onPinchView?.(next);
      return true;
    }
    function touchUp(event){
      if(ignoredContacts.delete(event.pointerId)){rememberCancelled(event.pointerId);cleaning=true;if(canvas.hasPointerCapture?.(event.pointerId))canvas.releasePointerCapture(event.pointerId);cleaning=false;block(event);return true;}
      if(!touches.has(event.pointerId))return false;
      touches.delete(event.pointerId);if(!draining)return false;
      // Cleanup controls before stopping propagation to mesh event handlers.
      rememberCancelled(event.pointerId);cleaning=true;cleanupControl(event.pointerId);
      if(canvas.hasPointerCapture?.(event.pointerId))canvas.releasePointerCapture(event.pointerId);
      cleaning=false;
      block(event);if(!touches.size)finishPinch();return true;
    }
    function showHighlight(snapshot,status){
      const interval=highlightInterval(snapshot);
      setHighlightUI(previous=>previous?.snapshot===snapshot&&previous.status===status.status&&previous.reason===status.reason&&previous.start===interval.start&&previous.end===interval.end?previous:{snapshot,...status,start:interval.start,end:interval.end});
    }
    function placementStatus(snapshot,status){return snapshot.awaitingEnd&&status.status==='ready'?{status:'choosing-end',reason:'Start base set. Click an end base, then review and Save highlight. Nothing saved yet.'}:status;}
    function clearHighlight(reason){
      if(reason&&(pendingHighlight.current?.saving||pendingHighlight.current?.submissionUnconfirmed))reason='Preview dismissed; the submitted request may still complete or be retained locally. Check recovery controls.';
      clearTimeout(pendingHighlight.current?.navigationTimer);
      pendingHighlight.current=null;setHighlightVisual(null);highlightVisualKey.current='';
      setHighlightUI(reason?{status:'cancelled',reason}:null);
    }
    function beginHighlight(event){
      const data=latest.current;if(data.interactionMode!=='highlight'||framingActivation(event)||secondaryPointerActivation(event)||event.button!==0||event.target!==canvas)return false;
      if(data.readOnly)return true;
      const owner=highlightOwner();if(!owner?.isLive||!owner.canEdit)return true;
      let pick=surfacePick(event),referenceFallback=null,sourceStart=data.state.start;
      if(!pick&&data.sceneLevel==='sequence'){
        const hit=target(event);if(!hit)return false;
        const size=data.state.genome==='custom'?data.state.sequence.length:data.highlightChromosomeAssembly===data.state.genome?data.chromosomes.find(c=>c.name===data.state.chrom)?.size:undefined;
        referenceFallback=sequenceHighlightContext(data.state,size,data.workspaceId,false);
        const inside=hit.offset>=0&&hit.offset<data.state.sequence.length;
        const context=inside?workingHighlightContext(data.state,data.workspaceId):sequenceHighlightContext(data.state,size,data.workspaceId,true);
        if(!context){setHighlightUI({status:'failed',reason:'A verified source extent is unavailable. Highlight not saved.'});block(event);return true;}
        pick={context,base:context.domain==='project'?hit.offset:data.state.start+hit.offset};
      }
      if(!pick)return false;
      const pending=pendingHighlight.current;
      if(data.highlightPlacement==='clicks'&&pending?.placement==='clicks'&&pending.awaitingEnd&&!pending.saving&&!pending.submissionUnconfirmed){
        const status=highlightOwnerStatus(pending,owner);if(status.status==='invalid'){clearHighlight(status.reason);block(event);return true;}
        if(pick.context.genome!==pending.context.genome||pick.context.chrom!==pending.context.chrom){showHighlight(pending,{status:'choosing-end',reason:'Choose an end base on the same chromosome as the start. Nothing saved yet.'});block(event);return true;}
        if(gesture.current)release(undefined,true);pendingHighlight.current=null;pending.secondClick=true;pending.pointerId=event.pointerId;pending.lastPointer={clientX:event.clientX,clientY:event.clientY,pointerId:event.pointerId,buttons:event.buttons,pointerType:event.pointerType};pending.focusPointer=null;gesture.current=pending;
        if(controls.current)controls.current.enabled=false;canvas.setPointerCapture(event.pointerId);data.onGestureState?.('highlight');focusHighlight(pending,event);block(event);return true;
      }
      if(gesture.current)release(undefined,true);
      clearHighlight();
      const snapshot={owner:'highlight',placement:data.highlightPlacement==='clicks'?'clicks':'drag',awaitingEnd:data.highlightPlacement==='clicks',context:pick.context,anchor:pick.base,focus:pick.base,sourceStart,referenceFallback,workspaceId:owner.workspaceId,userId:owner.userId,generation:owner.generation,strand:data.strand,color:data.annotationColor,pointerId:event.pointerId,lastPointer:{clientX:event.clientX,clientY:event.clientY,pointerId:event.pointerId,buttons:event.buttons,pointerType:event.pointerType},navigationPending:false};
      gesture.current=snapshot;
      snapshot.focusPointer={clientX:event.clientX,clientY:event.clientY};snapshot.focusNavigationKey=highlightNavigationKey();
      if(controls.current)controls.current.enabled=false;
      canvas.setPointerCapture(event.pointerId);data.onGestureState?.('highlight');
      showHighlight(snapshot,{status:'dragging',reason:'Highlighting — hold right button to pan; wheel to zoom. Not saved yet.'});block(event);return true;
    }
    function focusHighlight(snapshot,event){
      if(snapshot.placement==='clicks'&&snapshot.awaitingEnd&&!snapshot.secondClick)return;
      const navigationKey=highlightNavigationKey(),pointer=snapshot.focusPointer;
      if(pointer?.clientX===event.clientX&&pointer?.clientY===event.clientY&&snapshot.focusNavigationKey===navigationKey)return;
      snapshot.focusPointer={clientX:event.clientX,clientY:event.clientY};snapshot.focusNavigationKey=navigationKey;
      const data=latest.current,owner=highlightOwner(),status=highlightOwnerStatus(snapshot,owner);
      if(status.status==='invalid'){release(undefined,true);clearHighlight(status.reason);return;}
      let focus=null;
      if(data.sceneLevel==='sequence'&&data.state.genome===snapshot.context.genome&&data.state.chrom===snapshot.context.chrom){
        const normal=sequenceDragPlaneNormal(camera.getWorldDirection(new THREE.Vector3()).toArray()),point=normal&&ray(event).intersectPlane(new THREE.Plane(new THREE.Vector3(...normal),0),new THREE.Vector3());
        if(point){const absolute=Math.floor(coordinateAtLocalX(point.x*direction(),data.view));
          if(snapshot.context.domain==='reference')focus=Math.max(0,Math.min(snapshot.context.size-1,absolute));
          else if(snapshot.context.genome==='custom')focus=Math.max(0,Math.min(snapshot.context.size-1,absolute-snapshot.context.start));
          else if(absolute>=snapshot.context.start&&absolute<snapshot.context.start+snapshot.context.size)focus=absolute-snapshot.context.start;
          else if(snapshot.referenceFallback){snapshot.context=snapshot.referenceFallback;snapshot.anchor+=snapshot.sourceStart;focus=Math.max(0,Math.min(snapshot.context.size-1,absolute));}
        }
      }else{
        const pick=surfacePick(event,snapshot);
        if(pick){if(pick.context.domain==='project'&&snapshot.context.domain==='project')focus=pick.base;
          else if(snapshot.context.domain==='project')focus=highlightFocusFromReference(snapshot,pick.base,owner.state);
          else focus=pick.base;}
      }
      if(Number.isSafeInteger(focus)){snapshot.focus=focus;snapshot.endpointUnavailable=false;}
      else snapshot.endpointUnavailable=true;
      showHighlight(snapshot,{status:'dragging',reason:snapshot.endpointUnavailable?'This endpoint has no exact working-base mapping. Move back to a mapped base. Highlight not saved.':'Highlighting — hold right button to pan; wheel to zoom. Not saved yet.'});
    }
    async function submitHighlight(snapshot){
      if(snapshot.awaitingEnd)return;
      if(snapshot.saving||snapshot.submissionUnconfirmed)return;
      const status=highlightOwnerStatus(snapshot,highlightOwner());
      if(status.status!=='ready'||snapshot.endpointUnavailable){showHighlight(snapshot,snapshot.endpointUnavailable?{status:'failed',reason:'The endpoint is not mapped to exact bases. Highlight not saved.'}:status);return;}
      snapshot.saveError=null;snapshot.saving=true;showHighlight(snapshot,{status:'saving',reason:'Saving highlight…'});
      const owns=()=>pendingHighlight.current===snapshot&&highlightOwnerStatus(snapshot,highlightOwner()).status==='ready'&&latest.current.interactionMode==='highlight';
      try{
        const commit=latest.current.onCommitHighlight||latest.current.onReferenceHighlight;
        if(!commit)throw Error('Highlight saving is unavailable.');
        await commit({...highlightInterval(snapshot),strand:snapshot.strand,color:snapshot.color});
        if(owns()){pendingHighlight.current=null;setHighlightVisual(null);setHighlightUI({status:'saved',reason:'Highlight saved.'});}
      }catch(error){if(owns()){
        if(error.highlightNotSubmitted===true){snapshot.saveError=error.message;showHighlight(snapshot,{status:'failed',reason:`Highlight was not submitted: ${error.message}. Review and retry explicitly.`});}
        else{snapshot.submissionUnconfirmed=true;snapshot.saveError=null;showHighlight(snapshot,{status:'unconfirmed',reason:'Highlight save unconfirmed; it may be saved or retained locally. Check recovery controls / Resume syncing before submitting again.'});}
      }}
      finally{snapshot.saving=false;}
    }
    retireHighlight.current=(reason,expected)=>{if(expected&&gesture.current!==expected&&pendingHighlight.current!==expected)return;if(gesture.current?.owner==='highlight')release(undefined,true);clearHighlight(reason);};
    updateHighlight.current=(reproject=false)=>{
      const snapshot=gesture.current?.owner==='highlight'?gesture.current:pendingHighlight.current;if(!snapshot)return;
      const status=highlightOwnerStatus(snapshot,highlightOwner());
      if(status.status==='invalid'){if(gesture.current===snapshot)release(undefined,true);clearHighlight(status.reason);return;}
      if(snapshot.submissionUnconfirmed){showHighlight(snapshot,{status:'unconfirmed',reason:'Highlight save unconfirmed; it may be saved or retained locally. Check recovery controls / Resume syncing before submitting again.'});return;}
      if(gesture.current===snapshot){if(reproject&&snapshot.lastPointer)focusHighlight(snapshot,snapshot.lastPointer);}
      else if(!snapshot.saving&&!snapshot.saveError)showHighlight(snapshot,snapshot.endpointUnavailable?{status:'failed',reason:'The endpoint is not mapped to exact bases. Highlight not saved.'}:placementStatus(snapshot,status));
    };
    const saveHighlight=expected=>{const snapshot=pendingHighlight.current;return snapshot&&snapshot===expected?submitHighlight(snapshot):undefined;};
    commitPendingHighlight.current=saveHighlight;
    highlightPreviewKey.current=(event,expected)=>{
      if(event.target!==event.currentTarget||typeof document==='undefined'||document.activeElement!==event.currentTarget||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||event.isComposing||event.keyCode===229||event.nativeEvent?.isComposing||event.nativeEvent?.keyCode===229)return;
      const snapshot=pendingHighlight.current;if(!snapshot||snapshot!==expected)return;
      const delta=({ArrowLeft:-1,ArrowRight:1,PageUp:-10,PageDown:10})[event.key];if(!delta&&!['Enter','Escape'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();if(snapshot.saving||snapshot.submissionUnconfirmed)return;
      if(event.key==='Escape'){retireHighlight.current('Highlight cancelled - nothing saved.',snapshot);return;}
      const status=highlightOwnerStatus(snapshot,highlightOwner());if(status.status!=='ready'){showHighlight(snapshot,placementStatus(snapshot,status));return;}
      if(delta){const next=Math.max(0,Math.min(snapshot.context.size-1,(snapshot.awaitingEnd?snapshot.anchor:snapshot.focus)+delta*direction()));if(snapshot.awaitingEnd){snapshot.anchor=next;snapshot.focus=next;}else{snapshot.focus=next;snapshot.frozenTarget=null;snapshot.frozenTarget=Object.freeze({...highlightInterval(snapshot),context:Object.freeze({...snapshot.context})});}showHighlight(snapshot,placementStatus(snapshot,status));}
      else if(event.key==='Enter'&&!snapshot.awaitingEnd)saveHighlight(snapshot);
    };
    function release(event, cancel = false) {
      const active = gesture.current;
      if (!active || (event?.pointerId !== undefined && event.pointerId !== active.pointerId)) return;
      gesture.current = null;
      setDragRange(null);
      suppressClick.current=performance.now()+300;
      if (canvas.hasPointerCapture?.(active.pointerId)) canvas.releasePointerCapture(active.pointerId);
      if (controls.current) controls.current.enabled = ["orbit","inspect","select",undefined].includes(latest.current.interactionMode);
      latest.current.onGestureState?.(null);
      if(active.owner==='highlight'){
        if(cancel){clearTimeout(active.navigationTimer);clearHighlight('Highlight cancelled — nothing saved.');return;}
        // Release freezes the exact endpoint; later readiness NEVER dispatches.
        const snapshot=active;snapshot.lastPointer=null;
        if(snapshot.placement==='clicks'&&(!snapshot.secondClick||snapshot.endpointUnavailable)){snapshot.secondClick=false;pendingHighlight.current=snapshot;showHighlight(snapshot,placementStatus(snapshot,highlightOwnerStatus(snapshot,highlightOwner())));return;}
        snapshot.awaitingEnd=false;snapshot.secondClick=false;
        snapshot.frozenTarget=Object.freeze({...highlightInterval(snapshot),context:Object.freeze({...snapshot.context})});
        pendingHighlight.current=snapshot;
        const status=highlightOwnerStatus(snapshot,highlightOwner());
        if(status.status==='ready'&&!snapshot.endpointUnavailable&&snapshot.placement!=='clicks')submitHighlight(snapshot);
        else showHighlight(snapshot,snapshot.endpointUnavailable?{status:'failed',reason:'The endpoint is not mapped to exact bases. Highlight not saved.'}:status);
        return;
      }
      if (cancel) {
        if(active.selectionTicket)latest.current.graphicalSelection?.cancel();
        if(!active.selectionTicket&&ownsGesture(active.origin)&&!active.target?.reference&&active.initialRange&&active.ownerKey===ownerKey()&&active.revision===latest.current.state.sequenceRevision?.id&&["selection","handle"].includes(active.owner))latest.current.onRange?.(active.initialRange,false);
        setStroke(null); setPreview(null); latest.current.onPinPreview?.(null); return;
      }
      const data = latest.current;
      if(!ownsGesture(active.origin)){setStroke(null);setPreview(null);data.onPinPreview?.(null);return;}
      if(active.selectionTicket){const hit=event?target(event,true):active.target;if(!hit){data.graphicalSelection?.cancel();return;}data.graphicalSelection?.finish(active.selectionTicket,{coordinate:hit.offset,clientX:event?.clientX??active.lastPointer?.clientX,clientY:event?.clientY??active.lastPointer?.clientY});return;}
      if(active.owner==='selection'&&(active.target.reference||(data.interactionMode==='highlight'&&(active.range.start<0||active.range.end>data.state.sequence.length)))){
        if(active.ownerKey!==ownerKey())return;
        setReferenceRange(active.range);
        if(data.interactionMode==='highlight'){
          const context=active.highlightContext;
          const origin=context?.domain==='project'?0:active.sourceStart;
          data.onReferenceHighlight?.({context,start:origin+active.range.start,end:origin+active.range.end});
        }else data.onReferenceRange?.({genome:data.state.genome,chrom:data.state.chrom,start:data.state.start+active.range.start,end:data.state.start+active.range.end});
        return;
      }
      if (active.owner === "handle")data.onRange?.(active.range,true);
      else if (active.owner === "selection") {
        if (active.moved) data.onRange?.(active.range, true);
        else if (active.target.kind === "boundary") data.onBoundary?.(active.target.offset, { worldPoint: active.target.point, strand: data.strand });
        else data.onRange?.({start:active.target.start,end:active.target.end},true);
      } else if (active.owner === "pin") {
        const end = target(event);
        if (end) data.onPinPlace?.({offset:end.offset,strand:data.strand,color:active.style.color,presentation:{worldPoint:end.point}});
        setPreview(null); data.onPinPreview?.(null);
      } else if (active.owner === "draw" && active.points.length > 1) {
        data.onSketchCreate?.({ anchor:active.anchor, points:sketchPoints(active.points,active.shape), plane:active.plane, style:active.style, shape:active.shape });
        setStroke(null);
      }
    }
    function down(event) {
      if(secondaryPointerActivation(event)&&event.button!==2)return;
      if(touchDown(event))return;
      const data = latest.current;
      if(beginHighlight(event))return;
      if(data.interactionMode==='highlight'&&!framingActivation(event))return;
      // Broad Ctrl picks belong to the actual chromosome/evidence renderer.
      // Highlight is enabled at every LOD, but sequence-plane mathematics is not.
      if(framingActivation(event)&&data.sceneLevel!=='sequence')return;
      if(event.target!==canvas)return;
      if(event.button!==0){if(!gesture.current)delegateControl(event);return;}
      if (gesture.current) { release(undefined,true); return; }
      if(framingActivation(event)){
        // Exact framing is navigation, including readonly/history inspection.
        // The production sequence layer disables authoring in those contexts.
        if(!data.enabled&&!data.readOnly)return;
        const point=ray(event).intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3());
        if(point&&Math.abs(point.x)<=11&&Math.abs(point.y)<=2.1){
          setReferenceRange(null);
          data.onRequestExact?.(coordinateAtLocalX(point.x*direction(),data.view));
          suppressClick.current=performance.now()+300;
          event.preventDefault();event.stopImmediatePropagation();
        }
        // A missed navigation pick must never become an authoring gesture.
        return;
      }
      if(!data.enabled){delegateControl(event);return;}
      const origin=gestureOrigin();if(!origin)return;
      setReferenceRange(null);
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
        gesture.current={owner:"draw",pointerId:event.pointerId,anchor:{...range},plane:{origin:origin.toArray(),quaternion:quaternion.toArray()},worldPlane:plane,points:[[local.x,local.y,event.pressure||.5]],shape:data.sketchShape,style:{color:data.annotationColor,width:2}};
        setStroke({...gesture.current});
      } else {
        const hit=target(event);
        if(!hit){delegateControl(event);return;}
        const owner=data.interactionMode==="pin"||data.interactionMode==="text"?"pin":"selection";
        const selectionTicket=owner==='selection'&&!hit.reference&&hit.kind==='base'&&data.graphicalSelection?data.graphicalSelection.begin({coordinate:hit.offset,clientX:event.clientX,clientY:event.clientY,shiftKey:event.shiftKey,additive:event.altKey&&!event.ctrlKey&&!event.metaKey,surface:{owner:origin,current:expected=>ownsGesture(expected)}}):null;
        if(owner==='selection'&&!hit.reference&&hit.kind==='base'&&data.graphicalSelection&&!selectionTicket){event.preventDefault();event.stopImmediatePropagation();return;}
        gesture.current={owner,selectionTicket,pointerId:event.pointerId,target:hit,pickPlane:hit.pickPlane,x:event.clientX,y:event.clientY,moved:false,range:{start:hit.start,end:hit.end},initialRange:data.selectedRange?{...data.selectedRange}:null,revision:data.state.sequenceRevision?.id,style:{color:data.annotationColor,width:2},sourceStart:data.state.start,highlightContext:data.interactionMode==='highlight'?sequenceHighlightContext(data.state,data.state.genome==='custom'?data.state.sequence.length:data.chromosomes.find(chromosome=>chromosome.name===data.state.chrom)?.size,data.workspaceId,hit.reference):null};
        if(owner==="pin") {setPreview(hit);data.onPinPreview?.(hit);}
        else {setDragRange(selectionTicket?data.graphicalSelection.getSnapshot().range:{start:hit.start,end:hit.end});if(!selectionTicket&&!hit.reference&&hit.start>=0&&hit.end<=data.state.sequence.length)data.onRange?.({start:hit.start,end:hit.end},false);}
      }
      if(controls.current)controls.current.enabled=false;
      gesture.current.ownerKey=ownerKey();
      gesture.current.origin=origin;
      gesture.current.lastPointer={clientX:event.clientX,clientY:event.clientY,pointerId:event.pointerId,buttons:event.buttons,pointerType:event.pointerType};
      canvas.setPointerCapture(event.pointerId);
      data.onGestureState?.(gesture.current.owner);
      event.preventDefault();event.stopImmediatePropagation();
    }
    function panCapturedPointer(from,to,data){
      const pan=readScenePan(camera,canvas.getBoundingClientRect(),{x:from.clientX,y:from.clientY},{x:to.clientX,y:to.clientY},{view:data.view,strand:data.strand,level:data.sceneLevel,target:controls.current?.target.toArray()||[0,0,0]});
      if(!pan)return;
      if(pan.camera){camera.position.fromArray(pan.camera.position);controls.current?.target.fromArray(pan.camera.target);controls.current?.update?.();camera.updateMatrixWorld();}
      if(data.sceneLevel==='sequence'&&Math.abs(pan.genomicDelta)>1e-9)data.onGenomicPan?.(pan.genomicDelta,pan.camera);else if(pan.camera)data.onCameraChange?.(pan.camera);
    }
    function move(event) {
      if(touchMove(event))return;
      const data=latest.current,active=gesture.current;
      if(!active){
        if(data.interactionMode==="pin"||data.interactionMode==="text"){
          const hit=target(event);setPreview(hit);data.onPinPreview?.(hit);
        }
        return;
      }
      if(active.pointerId!==event.pointerId)return;
      if(active.owner!=='highlight'&&!ownsGesture(active.origin)){release(undefined,true);return;}
      event.preventDefault();event.stopImmediatePropagation();
      if(active.owner==='highlight'){
        if(!(event.buttons&1)){focusHighlight(active,event);release(event);return;}
        if((event.buttons&2)&&active.lastPointer){
          panCapturedPointer(active.lastPointer,event,data);
        }
        active.lastPointer={clientX:event.clientX,clientY:event.clientY,pointerId:event.pointerId,buttons:event.buttons,pointerType:event.pointerType};
        focusHighlight(active,event);return;
      }
      if(['selection','handle'].includes(active.owner)){
        if(!(event.buttons&1)){release(event);return;}
        if((event.buttons&2)&&active.lastPointer){
          panCapturedPointer(active.lastPointer,event,data);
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
        if(active.selectionTicket){const preview=data.graphicalSelection.move(active.selectionTicket,{coordinate:hit.offset,clientX:event.clientX,clientY:event.clientY});if(preview){active.range=preview.range;setDragRange(preview.range);}return;}
        if(active.moved){active.range=active.target.reference||data.interactionMode==='highlight'?{start:Math.min(active.target.offset,hit.offset),end:Math.max(active.target.offset,hit.offset)+1}:sequenceGestureRange(active.target.offset,hit.offset,data.state.sequence.length);setDragRange(active.range);if(!active.target.reference&&active.range.start>=0&&active.range.end<=data.state.sequence.length)data.onRange?.(active.range,false);}
      }
    }
    const up=event=>{if(touchUp(event))return;if(gesture.current){event.stopImmediatePropagation();if(!(event.buttons&1)){if(gesture.current.owner==='highlight')focusHighlight(gesture.current,event);release(event);}}};
    const mouseup=event=>{if(event.button===0&&gesture.current){event.stopImmediatePropagation();release();}};
    const lostCapture=event=>{
      if(cleaning)return;
      if(delegatedControl?.pointerId===event.pointerId){cancelDelegatedControl();return;}
      if(draining){cancel();return;}
      const active=gesture.current;
      if(!active||event.pointerId!==active.pointerId)return;
      // Some browser/control combinations release capture when the secondary
      // button is released, even though the primary selection drag continues.
      if(active.lastPointer?.buttons&1){
        try{canvas.setPointerCapture(active.pointerId);return;}catch{}
      }
      release(undefined,true);
    };
    const click=event=>{if(draining||cancelledContacts.has(event.pointerId)||performance.now()<suppressClick.current)event.stopImmediatePropagation();};
    const captureToolDrag=()=>{const origin=gestureOrigin();return origin?{...origin,mode:"pin"}:null;};
    const stopToolDrag=observePinToolDrag(pinToolDragOwner,captureToolDrag);
    const dragover=event=>{const origin=readPinToolDrag(pinToolDragOwner,captureToolDrag);if(latest.current.interactionMode==="pin"&&ownsGesture(origin)){event.preventDefault();const hit=target(event);setPreview(hit?{...hit,origin}:null);latest.current.onPinPreview?.(hit);}else{setPreview(null);latest.current.onPinPreview?.(null);}};
    const drop=event=>{const origin=event.dataTransfer?readPinToolDrag(pinToolDragOwner,captureToolDrag,event.dataTransfer):null;endPinToolDrag();if(latest.current.interactionMode==="pin"&&ownsGesture(origin)){event.preventDefault();const hit=target(event);if(hit&&ownsGesture(origin))latest.current.onPinPlace?.({offset:hit.offset,strand:origin.strand,presentation:{worldPoint:hit.point}});}setPreview(null);latest.current.onPinPreview?.(null);};
    const cancel=()=>{if(cleaning)return;cancelDelegatedControl();const highlighted=gesture.current?.owner==='highlight'||pendingHighlight.current;release(undefined,true);if(highlighted)clearHighlight('Highlight cancelled — nothing saved.');cancelTouches();setReferenceRange(null);setPreview(null);latest.current.onPinPreview?.(null);};
    const cancelledContactEvent=event=>{
      if(event.biolensControlCleanup===true||!cancelledContacts.has(event.pointerId))return;
      // Stop old contacts reaching a new scene owner, but let other window
      // capture listeners observe real releases (the layout barrier needs them).
      event.preventDefault();event.stopPropagation();
    };
    const freshContact=event=>{cancelledContacts.delete(event.pointerId);ignoredContacts.delete(event.pointerId);};
    cancelGesture.current=cancel;
    refreshSelection.current=()=>{
      const active=gesture.current;
      if(!active?.lastPointer||!['selection','handle'].includes(active.owner))return;
      active.moved=true;
      // Reproject the endpoint after zoom/pan, retaining the original anchor.
      move({...active.lastPointer,buttons:1,preventDefault(){},stopImmediatePropagation(){}});
    };
    advanceSelectionEdge.current=elapsed=>{
      const active=gesture.current,data=latest.current;
      if(!active?.selectionTicket||!active.moved||!active.lastPointer||!ownsGesture(active.origin)||!data.graphicalSelection?.isCurrent(active.selectionTicket)||typeof data.onPinchView!=='function')return;
      if(active.edgePending){if(data.view.center===active.edgePending.center&&data.view.span===active.edgePending.span)return;active.edgePending=null;refreshSelection.current();}
      const point=active.lastPointer,rectangle=canvas.getBoundingClientRect(),vector=selectionEdgeVector({rectangle,pointer:{x:point.clientX,y:point.clientY},elapsed,axes:'both'});
      if(!vector)return;
      const pan=readScenePan(camera,rectangle,{x:point.clientX,y:point.clientY},{x:point.clientX-vector.x,y:point.clientY-vector.y},{view:data.view,strand:data.strand,level:data.sceneLevel,target:controls.current?.target.toArray()||[0,0,0]});
      const next=pan&&boundedSelectionPan(data.view,pan.genomicDelta,{start:data.state.start,end:data.state.start+data.state.sequence.length});
      if(!next)return;
      active.edgePending={center:data.view.center,span:data.view.span};data.onPinchView(next,{preserveSceneLevel:true});
    };
    const wheel=event=>{
      const highlight=gesture.current?.owner==='highlight'?gesture.current:pendingHighlight.current?.placement==='clicks'&&pendingHighlight.current.awaitingEnd?pendingHighlight.current:null;
      if(highlight){
        const data=latest.current,intent=data.wheelNavigation?.classify(event,{atlas:true});
        if(!intent)return;
        if(highlight.navigationUnconfirmed){event.biolensChromosomeZoom=true;event.preventDefault();return;}
        if(intent.kind==='zoom'&&(data.sceneLevel==='genome'||data.state.chrom!==highlight.context.chrom)){
          event.biolensChromosomeZoom=true;event.preventDefault();
          if(intent.factor<1&&!highlight.navigationPending&&data.onHighlightNavigate){
            highlight.navigationRequested=true;highlight.navigationPending=true;highlight.navigationError=null;
            try{let activated=false;const onActivated=generation=>{
              if(activated||!Number.isSafeInteger(generation)||generation!==highlight.generation+1||(gesture.current!==highlight&&pendingHighlight.current!==highlight))return;
              const owner=highlightOwner();if(owner.generation!==generation)return;
              const prior=highlight.generation;highlight.generation=generation;
              if(highlightOwnerStatus(highlight,owner).status==='invalid'){highlight.generation=prior;return;}
              activated=true;
            };
              const request=data.onHighlightNavigate({context:highlight.context,anchor:highlight.anchor,onActivated});
              highlight.navigationTimer=setTimeout(()=>{if((gesture.current===highlight||pendingHighlight.current===highlight)&&highlightOwnerStatus(highlight,highlightOwner()).status!=='invalid'){highlight.navigationUnconfirmed=true;updateHighlight.current();}},HIGHLIGHT_NAVIGATION_CONFIRMATION_MS);
              Promise.resolve(request).then(()=>{clearTimeout(highlight.navigationTimer);highlight.navigationPending=false;updateHighlight.current();},error=>{clearTimeout(highlight.navigationTimer);highlight.navigationPending=false;highlight.navigationError=error.message;updateHighlight.current();});
            }catch(error){highlight.navigationPending=false;highlight.navigationError=error.message;updateHighlight.current();}
          }
        }else if(intent.kind==='zoom')event.biolensZoomCoordinate=highlight.context.domain==='project'?highlight.context.start+highlight.focus:highlight.focus;
        return;
      }
      if(gesture.current&&!['selection','handle'].includes(gesture.current.owner)){event.preventDefault();event.stopImmediatePropagation();return;}
      if(!latest.current.enabled)return;
      const normal=sequenceDragPlaneNormal(camera.getWorldDirection(new THREE.Vector3()).toArray());
      const point=normal&&ray(event).intersectPlane(new THREE.Plane(new THREE.Vector3(...normal),0),new THREE.Vector3());
      if(point)event.biolensZoomCoordinate=coordinateAtLocalX(point.x*direction(),latest.current.view);
    };
    pinPreviewKey.current=(event,expected)=>{
      if(event.target!==event.currentTarget||typeof document==='undefined'||document.activeElement!==event.currentTarget||event.isComposing||event.nativeEvent?.isComposing||event.keyCode===229||event.nativeEvent?.keyCode===229||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
      if(!["pin","text"].includes(latest.current.interactionMode)||!previewRef.current)return;
      if(previewRef.current!==expected)return;
      if(!ownsGesture(previewRef.current.origin)){setPreview(null);latest.current.onPinPreview?.(null);return;}
      const delta=({ArrowLeft:-1,ArrowRight:1,PageUp:-10,PageDown:10})[event.key];
      if(delta){
        event.preventDefault();
        const data=latest.current,offset=Math.max(0,Math.min(data.state.sequence.length,previewRef.current.offset+delta*direction()));
        const next={...previewRef.current,offset,start:offset,end:offset,point:[localXAtCoordinate(data.state.start+offset,data.view)*direction(),0,0]};
        setPreview(next);data.onPinPreview?.(next);
      }else if(event.key==="Enter"){
        event.preventDefault();const data=latest.current,hit=previewRef.current;data.onPinPlace?.({offset:hit.offset,strand:data.strand,presentation:{worldPoint:hit.point}});setPreview(null);data.onPinPreview?.(null);
      }

      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();cancel();}
    };
    const key=event=>{
      if(event.isComposing||event.keyCode===229||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||keyboardControlOwnsEvent(event.target)||event.target?.closest?.('[data-annotation-preview]'))return;
      if(event.key==='Escape'){endPinToolDrag();cancel();}
    };
    canvas.addEventListener("pointerdown",down,true);canvas.addEventListener("pointermove",move,true);canvas.addEventListener("pointerup",up,true);canvas.addEventListener("pointercancel",cancel,true);
    window.addEventListener("dragend",endPinToolDrag);window.addEventListener("blur",endPinToolDrag);
    canvas.addEventListener("dragover",dragover);canvas.addEventListener("drop",drop);
    canvas.addEventListener("click",click,true);
    canvas.addEventListener("mouseup",mouseup,true);
    canvas.addEventListener("lostpointercapture",lostCapture,true);
    canvas.addEventListener("wheel",wheel,{capture:true,passive:false});
    window.addEventListener("blur",cancel);window.addEventListener("keydown",key);
    for(const type of ['pointermove','pointerup','pointercancel','click'])window.addEventListener(type,cancelledContactEvent,{capture:true,passive:false});
    window.addEventListener('pointerdown',freshContact,true);
    window.addEventListener('pointerup',delegatedUp,true);window.addEventListener('pointermove',delegatedMove,true);
    canvas.dataset.interactionReady='true';
    canvas.dispatchEvent(new Event('biolens-interaction-ready'));
    return()=>{window.removeEventListener("dragend",endPinToolDrag);window.removeEventListener("blur",endPinToolDrag);stopToolDrag();delete canvas.dataset.interactionReady;cancel();refreshSelection.current=()=>{};advanceSelectionEdge.current=()=>{};updateHighlight.current=()=>{};commitPendingHighlight.current=()=>{};highlightPreviewKey.current=()=>{};pinPreviewKey.current=()=>{};window.removeEventListener('pointerup',delegatedUp,true);window.removeEventListener('pointermove',delegatedMove,true);window.removeEventListener('pointerdown',freshContact,true);for(const type of ['pointermove','pointerup','pointercancel','click'])window.removeEventListener(type,cancelledContactEvent,true);canvas.removeEventListener("lostpointercapture",lostCapture,true);canvas.removeEventListener("mouseup",mouseup,true);canvas.removeEventListener("pointerdown",down,true);canvas.removeEventListener("pointermove",move,true);canvas.removeEventListener("pointerup",up,true);canvas.removeEventListener("pointercancel",cancel,true);canvas.removeEventListener("dragover",dragover);canvas.removeEventListener("drop",drop);canvas.removeEventListener("click",click,true);canvas.removeEventListener("wheel",wheel,true);window.removeEventListener("blur",cancel);window.removeEventListener("keydown",key);};
  },[camera,gl,controls,pinToolDragOwner]);
  useEffect(()=>{refreshSelection.current();},[view.center,view.span]);
  useEffect(()=>{const highlight=gesture.current?.owner==='highlight'?gesture.current:pendingHighlight.current;if(highlight){if(interactionMode!=='highlight'||strand!==highlight.strand||(highlight.placement??'drag')!==highlightPlacement)retireHighlight.current('Tool or strand changed — highlight not saved.');else updateHighlight.current();return;}cancelGesture.current();setReferenceRange(null);},[interactionMode,highlightPlacement,enabled,sceneLevel,readOnly,workspaceId,userId,layout,strand,state.genome,state.chrom,state.start,state.sequenceRevision?.id]);
  useEffect(()=>{
    if(!["pin","text"].includes(interactionMode))return;
    if(!Number.isInteger(previewBoundary)||previewBoundary<0||previewBoundary>state.sequence.length){numericPreviewOrigin.current=null;if(previewRef.current?.source==="numeric")setPreview(null);return;}
    if(!numericPreviewOrigin.current||numericPreviewOrigin.current.boundary!==previewBoundary)numericPreviewOrigin.current={boundary:previewBoundary,origin:gestureOrigin()};
    const origin=numericPreviewOrigin.current.origin;
    if(!ownsGesture(origin)){if(previewRef.current?.source==="numeric")setPreview(null);return;}
    setPreview({kind:"boundary",offset:previewBoundary,start:previewBoundary,end:previewBoundary,strand,source:"numeric",origin,point:[localXAtCoordinate(state.start+previewBoundary,view)*(strand==="-"?-1:1),0,0]});
  },[previewBoundary,interactionMode,state.start,state.sequence.length,view.center,view.span,strand]);
  useFrame((_,delta)=>{
    advanceSelectionEdge.current(Math.min(32,Math.max(0,delta*1000)));
    const data=latest.current;
    const projectionKey=highlightNavigationKey();
    const reproject=projectionKey!==highlightProjectionKey.current;highlightProjectionKey.current=projectionKey;
    updateHighlight.current(reproject);
    const highlighted=gesture.current?.owner==='highlight'?gesture.current:pendingHighlight.current;
    if(highlighted){
      let points=null;
      if(data.sceneLevel==='sequence'&&data.state.genome===highlighted.context.genome&&data.state.chrom===highlighted.context.chrom){
        const origin=highlighted.context.domain==='project'?highlighted.context.start:0;
        points=[highlighted.anchor,highlighted.focus].map(base=>[localXAtCoordinate(origin+base+.5,data.view)*direction(),-1.9,.03]);
      }else{
        let surface;scene.traverse(object=>{const pick=object.userData.highlightSurface;if(!surface&&pick?.context.genome===highlighted.context.genome&&pick.context.chrom===highlighted.context.chrom&&object.visible)surface=object;});
        if(surface){const descriptor=surface.userData.highlightSurface,owner=highlightOwner(),bases=[highlighted.anchor,highlighted.focus].map(base=>highlighted.context.domain==='project'&&descriptor.context.domain==='reference'?highlightReferenceCoordinate(owner.state,base):base);
          if(bases.every(Number.isSafeInteger))points=bases.map(base=>{const at=((base+.5)/descriptor.size-.5)*descriptor.length;return new THREE.Vector3(descriptor.vertical?0:at,descriptor.vertical?-at:0,.04).applyMatrix4(surface.matrixWorld).toArray();});}
      }
      const key=JSON.stringify(points);if(key!==highlightVisualKey.current){highlightVisualKey.current=key;setHighlightVisual(points);}
    }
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
    {highlightVisual&&<Line points={highlightVisual} color="#ffe58a" lineWidth={5} depthTest={false} raycast={()=>null}/>}
    {highlightUI&&<Html portal={highlightStatusPortal} wrapperClass="highlight-status-portal" style={{position:'static',pointerEvents:'none',width:'100%'}}><section aria-label="Highlight status" className="highlight-status-tray" data-annotation-preview="" tabIndex={0} onKeyDown={event=>highlightPreviewKey.current(event,highlightUI.snapshot)}>
      <div className="highlight-status-body">
      <div role="status">{highlightUI.reason}</div>
      {pendingHighlight.current&&!highlightUI.snapshot?.submissionUnconfirmed&&!highlightUI.snapshot?.saving&&<small>Focus this preview to nudge with arrow keys. Enter saves after both endpoints are set; Escape cancels an unsaved preview.</small>}
      {highlightUI.snapshot&&<div aria-label="Drag origin" data-highlight-anchor={(highlightUI.snapshot.context.domain==='project'?highlightUI.snapshot.context.start:0)+highlightUI.snapshot.anchor} data-highlight-domain={highlightUI.snapshot.context.domain} data-highlight-assembly={highlightUI.snapshot.context.genome} data-highlight-contig={highlightUI.snapshot.context.chrom}>Drag origin: {highlightUI.snapshot.context.domain} · {highlightUI.snapshot.context.genome} · {highlightUI.snapshot.context.chrom}:{((highlightUI.snapshot.context.domain==='project'?highlightUI.snapshot.context.start:0)+highlightUI.snapshot.anchor+1).toLocaleString()}</div>}
      {highlightUI.snapshot&&<div>{highlightUI.snapshot.context.genome} · {highlightUI.snapshot.context.chrom}:{((highlightUI.snapshot.context.domain==='project'?highlightUI.snapshot.context.start:0)+highlightUI.start+1).toLocaleString()}–{((highlightUI.snapshot.context.domain==='project'?highlightUI.snapshot.context.start:0)+highlightUI.end).toLocaleString()} · {highlightUI.end-highlightUI.start} bp · {highlightUI.snapshot.context.domain==='project'?'Working construct':'Reference interval'}</div>}
      </div>
      <div className="highlight-status-actions">
      {pendingHighlight.current&&!highlightUI.snapshot?.awaitingEnd&&!highlightUI.snapshot?.submissionUnconfirmed&&(highlightUI.status==='ready'||highlightUI.snapshot?.saveError)&&<button disabled={highlightUI.status==='saving'} onClick={()=>commitPendingHighlight.current(highlightUI.snapshot)}>Save highlight</button>}
      {pendingHighlight.current&&<button disabled={highlightUI.status==='saving'} onClick={()=>retireHighlight.current('Highlight cancelled — nothing saved.',highlightUI.snapshot)}>{highlightUI.snapshot?.submissionUnconfirmed?'Dismiss highlight preview':'Cancel highlight'}</button>}
      {!pendingHighlight.current&&['saved','cancelled','failed'].includes(highlightUI.status)&&<button onClick={()=>setHighlightUI(previous=>previous===highlightUI?null:previous)}>Dismiss highlight status</button>}
      </div>
    </section></Html>}
    {enabled&&state.selection?.kind==="interval-set"&&state.selection.intervals.map((range,index)=>{
      const left=localXAtCoordinate(state.start+range.start,view)*(strand==="-"?-1:1),right=localXAtCoordinate(state.start+range.end,view)*(strand==="-"?-1:1);
      return Math.min(left,right)<=11&&Math.max(left,right)>=-11?<SelectionLine key={index} start={Math.max(-11,Math.min(left,right))} end={Math.min(11,Math.max(left,right))} lineWidth={4}/>:null;
    })}
    {enabled&&state.selection?.kind!=="interval-set"&&visibleRange&&Math.min(start,end)<=11&&Math.max(start,end)>=-11&&<group>
      {dragRange&&<Html position={[0,-2.5,0]} center><div className="scene-user" role="status">Region: {state.chrom}:{(state.start+dragRange.start+1).toLocaleString()}–{(state.start+dragRange.end).toLocaleString()} · Wheel zoom · Hold right button to pan</div></Html>}
      <SelectionLine start={Math.max(-11,Math.min(start,end))} end={Math.min(11,Math.max(start,end))}/>
      {[start,end].map((x,i)=><SelectionLine key={i} start={x} end={x} bottom={-2.1} top={2} lineWidth={2}/>)}
      {!referenceRange&&!gesture.current?.target?.reference&&[start,end].map((x,i)=><mesh key={`handle-${i}`} position={[x,-1.9,0]}><sphereGeometry args={[.095,12,8]}/><meshBasicMaterial color="#fff2bd" depthTest={false}/></mesh>)}
    </group>}
    {preview&&<group position={preview.point}>
      <Line points={[[0,-1.8,0],[0,2.2,0]]} color={gesture.current?.style?.color||annotationColor} lineWidth={3}/>
      <Html position={[0,2.4,0]} center><div className="scene-pin-preview" role="status" aria-label="Pin boundary preview" aria-description="Arrow keys adjust this pin; Enter places it; Escape cancels." data-annotation-preview="" data-genome-input-owner="" tabIndex={0} onKeyDown={event=>pinPreviewKey.current(event,preview)}>{state.genome} · {state.chrom} · {strand}<br/>Project: {preview.offset===0?"Before first base":preview.offset===state.sequence.length?"After last base":`Between ${preview.offset} and ${preview.offset+1}`}</div></Html>
    </group>}
    {stroke&&<group position={stroke.plane.origin} quaternion={stroke.plane.quaternion}>
      {stroke.points.length>1&&<Line points={sketchPoints(stroke.points,stroke.shape).map(p=>[p[0],p[1],0])} color={stroke.style.color} lineWidth={stroke.style.width}/>}
      <mesh><planeGeometry args={[26,16]}/><meshBasicMaterial color="#e8c46c" opacity={.025} transparent depthWrite={false} side={THREE.DoubleSide}/></mesh>
    </group>}
  </group>;
}
