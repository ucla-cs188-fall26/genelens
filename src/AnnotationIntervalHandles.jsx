import React,{useRef,useState,useEffect,useLayoutEffect} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {annotationIntervalBounds,annotationIntervalUpdate,draggedAnnotationInterval,annotationBoundaryDisplay,annotationCoordinateAtDisplay} from '../shared/annotation-interval-edit.js';
import {localXAtCoordinate,coordinateAtLocalX,sequenceDragPlaneNormal} from './scene-targets.js';
import AnnotationIntervalFields from './AnnotationIntervalFields.jsx';
import {annotationInspectionId} from '../shared/annotation-inspection.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';

export default function AnnotationIntervalHandles({state,view,chromosomes,selectedFeature,readOnly,workspaceId,userId,isLive=true,strand='+',onUpdateAnnotation,onAnnotationError,Html}){
 const camera=useThree(three=>three.camera),gl=useThree(three=>three.gl),drag=useRef(null),[preview,setPreview]=useState(null),[message,setMessage]=useState('');
 const selectedAnnotationId=annotationInspectionId(selectedFeature,workspaceId);
 const annotation=state.annotations.find(item=>item.id===selectedAnnotationId&&['highlight','text'].includes(item.kind)&&item.end>item.start&&item.anchor?.kind!=='boundary'&&!item.hidden&&item.status!=='resolved');
 const owner=useRef(null),mounted=useRef(false),gestureGeneration=useRef(0);
 const identity=[userId,workspaceId,isLive,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,declaredSourceVersion(state),readOnly,strand,annotation?.id,annotation?.start,annotation?.end,JSON.stringify(annotation?.anchor)];
 if(!owner.current||identity.some((value,index)=>!Object.is(value,owner.current.identity[index])))owner.current={identity};
 const token=owner.current,owns=()=>mounted.current&&owner.current===token;
 const retire=event=>{if(event?.pointerId!==undefined&&drag.current?.id!==event.pointerId)return;const active=drag.current;drag.current=null;setPreview(null);if(active?.target.hasPointerCapture(active.id))active.target.releasePointerCapture(active.id);};
 const cancel=event=>{if(owns()&&(!drag.current||drag.current.owner===token))retire(event);};
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;const active=drag.current;drag.current=null;if(active?.target.hasPointerCapture(active.id))active.target.releasePointerCapture(active.id);};},[]);
 useEffect(()=>{const clear=()=>{if(mounted.current)retire();},escape=event=>{if(mounted.current&&event.key==='Escape'&&drag.current){event.preventDefault();event.stopPropagation();retire();}};window.addEventListener('blur',clear);window.addEventListener('biolens-renderer-failed',clear);window.addEventListener('keydown',escape);return()=>{window.removeEventListener('blur',clear);window.removeEventListener('biolens-renderer-failed',clear);window.removeEventListener('keydown',escape);};},[]);
 useLayoutEffect(()=>{if(drag.current&&drag.current.owner!==token)retire();setMessage('');},[token]);
 if(!annotation||readOnly||!isLive||!onUpdateAnnotation||annotation.anchor?.domain==='reference'&&annotation.anchor.contig!==state.chrom)return null;
 let bounds;try{bounds=annotationIntervalBounds(annotation,state,chromosomes);}catch{return null;}
 const shown=preview?{...annotation,...preview}:annotation;
 const direction=strand==='-'?-1:1;
 const down=(event,endpoint)=>{
  if(!owns()||event.button!==0)return;event.preventDefault();event.stopPropagation();
  if(drag.current)return;
  const normal=sequenceDragPlaneNormal(camera.getWorldDirection(new THREE.Vector3()).toArray());if(!normal)return;
  const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...normal),new THREE.Vector3(0,2.8,.3));
  const rect=gl.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),camera);
  const point=ray.ray.intersectPlane(plane,new THREE.Vector3()),boundary=annotationBoundaryDisplay(annotation,state,endpoint);if(!point||boundary===null)return;
  const offset=coordinateAtLocalX(point.x*direction,view)-boundary;
  event.currentTarget.setPointerCapture(event.pointerId);drag.current={id:event.pointerId,target:event.currentTarget,endpoint,plane,annotation,bounds,offset,range:null,owner:token,generation:++gestureGeneration.current};setMessage('');
 };
 const move=event=>{
  const active=drag.current;if(!active||active.id!==event.pointerId)return;event.preventDefault();event.stopPropagation();
  if(!owns()||active.owner!==token)return;
  if(!(event.buttons&1)){cancel();return;}
  const rect=gl.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),camera);
  const point=ray.ray.intersectPlane(active.plane,new THREE.Vector3());if(!point)return;
  const coordinate=annotationCoordinateAtDisplay(active.annotation,state,coordinateAtLocalX(point.x*direction,view)-active.offset);
  if(coordinate===null){active.range=null;setPreview(null);setMessage('This boundary has no unique reference mapping. Use numeric reference endpoints.');return;}
  active.range=draggedAnnotationInterval(active.annotation,active.endpoint,coordinate,active.bounds);setPreview(active.range);
 };
 const up=async event=>{
  const active=drag.current;if(!owns()||!active||active.owner!==token||active.id!==event.pointerId)return;event.preventDefault();event.stopPropagation();drag.current=null;
  if(active.target.hasPointerCapture(active.id))active.target.releasePointerCapture(active.id);setPreview(null);
  if(!active.range||active.range.start===annotation.start&&active.range.end===annotation.end)return;
  try{await onUpdateAnnotation(annotationIntervalUpdate(active.annotation,state,chromosomes,active.range.start,active.range.end));}catch(error){if(owns()&&gestureGeneration.current===active.generation){setMessage(error.message);onAnnotationError?.(error.message);}}
 };
 return <group>{['start','end'].map(endpoint=>{const coordinate=annotationBoundaryDisplay(shown,state,endpoint);if(coordinate===null||coordinate<view.center-view.span/2||coordinate>view.center+view.span/2)return null;return <Html key={endpoint} position={[localXAtCoordinate(coordinate,view)*direction,2.8,.3]} center><button aria-label={`Drag ${endpoint} boundary of annotation ${annotation.id}`} title="Drag to edit interval; numeric endpoints are below" style={{touchAction:'none',cursor:'ew-resize',minWidth:24,minHeight:24,background:annotation.color||'#66dfb1',color:'#18252a',border:'2px solid #fff'}} onClick={event=>event.stopPropagation()} onPointerDown={event=>down(event,endpoint)} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={cancel}>{endpoint==='start'?'[':']'}</button></Html>;})}
 <Html position={[0,4.2,.3]} center><div className="scene-user" style={{maxWidth:340,background:'var(--panel-surface,#252a30)',padding:8}}><strong>{annotation.label||'Interval highlight'}</strong>
 {userId&&workspaceId&&<AnnotationIntervalFields key={JSON.stringify([userId,workspaceId,annotation.id])} workspaceId={workspaceId} userId={userId} isLive={isLive} readOnly={readOnly} annotation={annotation} state={state} chromosomes={chromosomes} onSave={onUpdateAnnotation} onError={onAnnotationError}/>}
 {message&&<small role="status">{message}</small>}{preview&&<output>{preview.start+1}–{preview.end}</output>}</div></Html>
 </group>;
}
