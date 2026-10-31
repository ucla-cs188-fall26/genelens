import {useSceneCardOverlayLayout} from './use-scene-card-overlay-layout.js';
import {SceneAnnotationTimingContext} from './scene-annotation-timing-context.js';
import {secondaryPointerActivation,framingActivation} from '../shared/platform-shortcuts.js';
import React, { useRef, useCallback, useLayoutEffect, useEffect,useMemo,useContext,useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import Line from './StableLine.jsx';
import * as THREE from "three";
import { localXAtCoordinate } from "./scene-targets.js";
import { scenePopupBounds,scenePopupObstacles } from "./scene-popup.js";
import {measuredCardHeaderBounds} from './scene-card-header-bounds.js';
import { placeContextCards, interactionEnvelope } from '../shared/adaptive-presentation.js';
import {placedCard,normalizedCardPosition} from '../shared/layout-preferences.js';
import {recordReferenceAnchor} from '../shared/record-reference-anchor.js';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';
import OverflowChoice from './SceneOverflowChoice.jsx';
import {PresentationBudgetContext} from './presentation-budget-context.js';
import {useAnnotationCaptionLayout} from './use-annotation-caption-layout.js';

export function SceneAnnotations({state,view,Html,onSelect,workspaceId,strand="+",onAnnotationPresentation,onRemoveAnnotation,readOnly,readSceneCardContext,onAnnotationDensityReport}){
  const {camera}=useThree();
  const budget=useContext(PresentationBudgetContext),root=useRef(),committedActions=useRef(null),[choice,setChoice]=useState(null);
  const actionOwner=useMemo(()=>({}),[workspaceId,state.genome,state.chrom,state.start,state.annotations,readOnly]);
  useLayoutEffect(()=>{committedActions.current=actionOwner;return()=>{if(committedActions.current===actionOwner)committedActions.current=null;};},[actionOwner]);
  const ownsAction=()=>!readOnly&&(!readSceneCardContext||!!readSceneCardContext());
  const min=view.center-view.span/2,max=view.center+view.span/2;
  const annotations=(state.annotations||[]).filter(a=>!a.hidden&&a.status!=="resolved"&&a.kind!=="highlight"&&["pin","text","locus-sketch"].includes(a.kind)).filter(a=>{
    const start=state.start+(a.boundary??a.start??a.anchor?.start??0),end=state.start+(a.end??a.boundary??a.anchor?.end??a.start??0);
    return start<=max&&end>=min;
  });
  const markerRecords=annotations.slice(0,50),ownerKey=JSON.stringify([workspaceId,state.genome,state.chrom,state.start,view.center,view.span,strand,readOnly]);
  const inputs=markerRecords.map(annotation=>({id:annotation.id,offset:annotation.boundary??((annotation.start??annotation.anchor?.start??0)+(annotation.end??annotation.anchor?.end??annotation.start??0))/2,text:annotation.label||(annotation.kind==='locus-sketch'?'Locus sketch':'Untitled pin'),changed:annotation.mappingStatus==='sequence-changed',sketch:annotation.kind==='locus-sketch',origin:annotation.plane?.origin||[0,0,0],quaternion:annotation.presentation?.quaternion||annotation.plane?.quaternion||[0,0,0,1],face:!readOnly&&!!onAnnotationPresentation,erase:!readOnly&&!!onRemoveAnnotation}));
  const descriptorKey=JSON.stringify([ownerKey,inputs]),specs=useMemo(()=>inputs.map(input=>{
    const x=localXAtCoordinate(state.start+input.offset,view)*(strand==='-'?-1:1),position=new THREE.Vector3(0,input.sketch?-.6:2.65,0);
    if(input.sketch)position.applyQuaternion(new THREE.Quaternion().fromArray(input.quaternion));
    position.add(new THREE.Vector3(x,input.sketch?input.origin[1]||0:0,input.sketch?input.origin[2]||0:2.4));
    return {...input,position:position.toArray()};
  }),[descriptorKey]);
  const captionLayout=useAnnotationCaptionLayout({ownerKey,specs,limit:budget.labelCount,root}),captionIds=new Set(captionLayout.ids),collapsed=annotations.length-captionIds.size;
  const annotationTiming=useContext(SceneAnnotationTimingContext);
  useLayoutEffect(()=>annotationTiming?.publish({ready:captionLayout.ready,isCurrent:captionLayout.isPrepared}),[annotationTiming,captionLayout.ready,captionLayout.isPrepared]);
  const reportKey=JSON.stringify([captionLayout.ready,captionLayout.panel.external,annotations.length,markerRecords.length,captionIds.size,collapsed]),lastReport=useRef(null);
  useLayoutEffect(()=>{
    if(!captionLayout.ready||!onAnnotationDensityReport)return;
    if(lastReport.current?.callback===onAnnotationDensityReport&&lastReport.current?.key===reportKey)return;
    lastReport.current={callback:onAnnotationDensityReport,key:reportKey};
    onAnnotationDensityReport(captionLayout.panel.external&&collapsed>0?{external:true,eligible:annotations.length,markers:markerRecords.length,labels:captionIds.size,collapsed}:null);
  },[reportKey,onAnnotationDensityReport]);
  useLayoutEffect(()=>()=>onAnnotationDensityReport?.(null),[onAnnotationDensityReport]);
  const selectedSketch=choice?.owner===actionOwner&&annotations.find(annotation=>annotation===choice.record&&annotation.id===choice.id&&annotation.kind==='locus-sketch'&&!captionIds.has(annotation.id));
  const ownsSaved=annotation=>committedActions.current===actionOwner&&ownsAction()&&annotations.some(current=>current===annotation&&current.id===annotation.id);
  const sketchActions=annotation=><>{onAnnotationPresentation&&!readOnly&&<button aria-label={`Face sketch to view ${annotation.id}`} onClick={()=>{if(ownsSaved(annotation))return onAnnotationPresentation(annotation.id,{...annotation.presentation,quaternion:camera.quaternion.toArray()});}}>Face sketch to view</button>}{onRemoveAnnotation&&!readOnly&&<button aria-label={`Erase sketch ${annotation.id}`} onClick={()=>{if(ownsSaved(annotation))return onRemoveAnnotation(annotation.id);}}>Erase sketch</button>}</>;
  const selectAnnotation=(annotation,event,options)=>{
    if(secondaryPointerActivation(event))return;
    if(committedActions.current!==actionOwner||!annotations.some(current=>current.id===annotation.id))return;
    const offset=annotation.boundary??((annotation.start??annotation.anchor?.start??0)+(annotation.end??annotation.anchor?.end??annotation.start??0))/2;
    return onSelect({...markAnnotationInspection(annotation,workspaceId),kind:annotation.kind==="pin"?"Boundary pin":"Locus annotation",name:annotation.label||annotation.kind,start:state.start+(annotation.start??annotation.boundary??offset),end:state.start+(annotation.end??annotation.boundary??offset)},{zoom:options?.zoom===true||framingActivation(event)});
  };
  return <group ref={root}>{markerRecords.map(annotation=>{
    const offset=annotation.boundary??((annotation.start??annotation.anchor?.start??0)+(annotation.end??annotation.anchor?.end??annotation.start??0))/2;
    const x=localXAtCoordinate(state.start+offset,view)*(strand==="-"?-1:1),color=annotation.color||annotation.style?.color||"#f6bd60";
    const select=event=>selectAnnotation(annotation,event);
    if(annotation.kind==="locus-sketch")return <group key={annotation.id} position={[x,annotation.plane?.origin?.[1]||0,annotation.plane?.origin?.[2]||0]} quaternion={annotation.presentation?.quaternion||annotation.plane?.quaternion||[0,0,0,1]}>
      {annotation.points?.length>1&&<Line points={annotation.points.map(p=>[p[0],p[1],.02])} color={color} lineWidth={annotation.style?.width||2} onClick={event=>{event.stopPropagation();select(event);}}/>}
      <Line points={[[0,0,0],[0,-.5,0]]} color={color} dashed dashSize={.1} gapSize={.07}/>
      {captionIds.has(annotation.id)&&<Html position={[0,-.6,0]} center><div className="scene-sketch-actions" style={{width:'max-content'}}><button className="scene-annotation-label" onClick={select}>{annotation.label||"Locus sketch"}</button>{sketchActions(annotation)}</div></Html>}
    </group>;
    return <group key={annotation.id} position={[x,0,2.4]}>
      <Line points={[[0,0,0],[0,2.3,0]]} color={color} lineWidth={2}/>
      <mesh position={[0,2.3,0]} onClick={event=>{event.stopPropagation();select(event);}}><sphereGeometry args={[.12,10,8]}/><meshBasicMaterial color={color}/></mesh>
      {captionIds.has(annotation.id)&&<Html position={[0,2.65,0]} center><button className="scene-annotation-label" onClick={select}>{annotation.label||"Untitled pin"}{annotation.mappingStatus==="sequence-changed"?" · sequence changed":""}</button></Html>}
    </group>;
  })}{specs.length>0&&<Html fullscreen calculatePosition={(_,__,size)=>[size.width/2,size.height/2]} style={{pointerEvents:'none'}}><div aria-hidden="true" inert style={{position:'absolute',left:0,top:0,visibility:'hidden',pointerEvents:'none',display:'flex',flexDirection:'column',alignItems:'flex-start'}}>{specs.map(spec=>spec.sketch?<div key={spec.id} ref={captionLayout.refFor(spec.id)} className="scene-sketch-actions" style={{width:'max-content'}}><button type="button" tabIndex={-1} className="scene-annotation-measure">{spec.text}</button>{spec.face&&<button type="button" tabIndex={-1}>Face sketch to view</button>}{spec.erase&&<button type="button" tabIndex={-1}>Erase sketch</button>}</div>:<button type="button" tabIndex={-1} key={spec.id} ref={captionLayout.refFor(spec.id)} className="scene-annotation-measure" style={{width:'max-content'}}>{spec.text}{spec.changed?' · sequence changed':''}</button>)}</div></Html>}
  {collapsed>0&&!captionLayout.panel.external&&<Html fullscreen calculatePosition={(_,__,size)=>[size.width/2,size.height/2]} style={{pointerEvents:'none'}}><details ref={captionLayout.panelRef} className="scene-annotation-overflow" style={{position:'absolute',left:captionLayout.panel.left,top:captionLayout.panel.top,width:captionLayout.panel.width||360,maxWidth:'calc(100% - 24px)',maxHeight:Math.min(220,captionLayout.panel.maxHeight||220),overflow:'auto',pointerEvents:'auto'}}><summary>{annotations.length} locus annotations in view · {markerRecords.length} markers · {captionIds.size} labels · {collapsed} labels collapsed</summary>
    <p>Scene labels are bounded to avoid clutter. All eligible saved records remain available for inspection; ordinary inspection does not frame the view.</p>
    <OverflowChoice records={annotations} label={`all locus annotations (${annotations.length})`} recordLabel={annotation=>annotation.label||annotation.kind||'Untitled annotation'} recordLocation={annotation=>annotation.kind==='pin'||annotation.anchor?.kind==='boundary'?`Boundary ${state.start+(annotation.boundary??annotation.start??annotation.anchor?.boundary??annotation.anchor?.start??0)}`:`${state.start+(annotation.start??annotation.anchor?.start??0)+1}–${state.start+(annotation.end??annotation.anchor?.end??annotation.start??0)}`} onSelect={(annotation,options)=>{if(committedActions.current!==actionOwner)return;const original=annotations.find(current=>current.id===annotation.id);if(!original)return;if(original.kind==='locus-sketch')setChoice({owner:actionOwner,id:original.id,record:original});else if(choice)setChoice(null);selectAnnotation(annotation,null,{zoom:options?.zoom===true});}}/>
    {selectedSketch&&<div className="scene-sketch-actions"><strong>{selectedSketch.label||'Locus sketch'}</strong>{sketchActions(selectedSketch)}</div>}
  </details></Html>}</group>;
}

/** Screen-facing record; the tether starts at the record's picked world point. */
export function SceneRecordCard({record,position,Html,onClose,onFrame,onInspect,onPin,pinned=false,cardIndex=0,candidates=[],onChoose,anchorAvailable=true,anchorLabel="",protectSequence=false,placementOwner,placement,onPlacementChange,title,recordStatus,focusAvailable=true,presentationRecord,pinAvailable=true,actionOwner,isCurrentAction}){
  const {camera,size,invalidate,gl}=useThree(),card=useRef(),leader=useRef(),outside=useRef();
  const attachCard=useCallback(node=>{card.current=node;if(node)invalidate();},[invalidate]);
  useLayoutEffect(()=>{invalidate();},[invalidate,record,title,recordStatus,presentationRecord?.start,presentationRecord?.end,presentationRecord?.referenceStart,presentationRecord?.referenceEnd,position?.[0],position?.[1],position?.[2],cardIndex,anchorAvailable]);
  const positionRef=useRef(new THREE.Vector3());
  const drag=useRef(null),draftPlacement=useRef(null);
  const reference=recordReferenceAnchor(record),identity=JSON.stringify([placementOwner??null,record?.id||record?.name||record?.kind,record?.track,record?.genome,record?.chrom,record?.start,record?.end,reference?.assembly,reference?.contig,reference?.start,reference?.end,reference?.sourceVersion,record?.sourceVersion??record?.provenance?.sourceVersion??null,placement?.x,placement?.y,!!onPlacementChange]);
  const owner=useMemo(()=>({}),[identity]),committedOwner=useRef(null),owns=()=>committedOwner.current===owner;
  const actions=useMemo(()=>({}),[owner,actionOwner]),committedActions=useRef(null);
  useLayoutEffect(()=>{committedActions.current=actions;return()=>{if(committedActions.current===actions)committedActions.current=null;};},[actions]);
  const ownsAction=()=>committedActions.current===actions&&(!isCurrentAction||isCurrentAction());
  useSceneCardOverlayLayout(gl.domElement,invalidate,actions,cardIndex,card);
  const retire=()=>{const held=drag.current;drag.current=null;draftPlacement.current=null;if(held?.target?.hasPointerCapture(held.id))held.target.releasePointerCapture(held.id);};
  useLayoutEffect(()=>{committedOwner.current=owner;return()=>{if(committedOwner.current===owner)committedOwner.current=null;retire();};},[owner]);
  useEffect(()=>{const cancel=()=>{retire();invalidate();};window.addEventListener('blur',cancel);window.addEventListener('biolens-renderer-failed',cancel);return()=>{window.removeEventListener('blur',cancel);window.removeEventListener('biolens-renderer-failed',cancel);};},[invalidate]);
  useLayoutEffect(()=>{draftPlacement.current=null;invalidate();},[placement?.x,placement?.y,invalidate]);
  function startDrag(event){if(!owns()||event.button!==0||!onPlacementChange)return;event.stopPropagation();const rect=card.current.getBoundingClientRect(),bounds=scenePopupBounds(gl.domElement);drag.current={owner,target:event.currentTarget,id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left-bounds.rect.left,top:rect.top-bounds.rect.top};event.currentTarget.setPointerCapture(event.pointerId);}
  function moveDrag(event){if(!owns()||drag.current?.owner!==owner||drag.current?.id!==event.pointerId)return;event.stopPropagation();const bounds=scenePopupBounds(gl.domElement);draftPlacement.current=normalizedCardPosition(drag.current.left+event.clientX-drag.current.x,drag.current.top+event.clientY-drag.current.y,bounds,card.current.offsetWidth,card.current.offsetHeight);invalidate();}
  function endDrag(event,cancel=false){if(!owns()||drag.current?.owner!==owner||drag.current?.id!==event.pointerId)return;event.stopPropagation();drag.current=null;const next=draftPlacement.current;if(cancel)draftPlacement.current=null;if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);if(!cancel&&next)onPlacementChange?.(next);invalidate();}
  function nudgeCard(dx,dy){
    if(!owns()||!onPlacementChange||!card.current||drag.current)return;
    const bounds=scenePopupBounds(gl.domElement),node=card.current,rect=node.getBoundingClientRect();
    const manual=draftPlacement.current||placement;
    const current=manual?placedCard(manual,bounds,node.offsetWidth,node.offsetHeight):{left:rect.left-bounds.rect.left,top:rect.top-bounds.rect.top};
    const next=normalizedCardPosition(current.left+dx,current.top+dy,bounds,node.offsetWidth,node.offsetHeight);
    draftPlacement.current=next;onPlacementChange(next);invalidate();
  }
  function keyMoveCard(event){
    if(!owns())return;
    const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(!direction||event.ctrlKey||event.metaKey||event.altKey||event.nativeEvent?.isComposing)return;
    event.preventDefault();event.stopPropagation();const step=event.shiftKey?1:10;nudgeCard(direction[0]*step,direction[1]*step);
  }
  useFrame(()=>{
    if(!card.current||!position)return;
    positionRef.current.fromArray(position).project(camera);
    const projected=positionRef.current;
    const x=(projected.x+1)*size.width/2,y=(1-projected.y)*size.height/2;
    const offscreen=!anchorAvailable||projected.z>1||projected.z< -1||x<0||x>size.width||y<0||y>size.height;
    card.current.dataset.offscreen=String(offscreen);
    if(outside.current)outside.current.hidden=!offscreen;
    const bounds=scenePopupBounds(gl.domElement);
    card.current.style.maxWidth=`${Math.max(1,bounds.right-bounds.left)}px`;
    card.current.style.maxHeight=`${Math.max(1,bounds.bottom-bounds.top)}px`;
    card.current.dataset.anchorX=String(x);card.current.dataset.anchorY=String(y);
    const previousCards=[...gl.domElement.closest('.scene').querySelectorAll('.scene-record-card')].filter(node=>node!==card.current).map(node=>{const r=node.getBoundingClientRect(),prior=Number(node.dataset.cardOrder)<cardIndex;return {left:r.left-bounds.rect.left,top:r.top-bounds.rect.top,width:prior?r.width:0,height:prior?r.height:0,protectedUI:prior,anchor:node.dataset.anchorX===undefined?null:{x:Number(node.dataset.anchorX),y:Number(node.dataset.anchorY)}};});
    if(protectSequence){
      // Molecule's editable hit surface spans x=-11..11; protect its actual
      // camera projection, including oblique views, not a fixed screen stripe.
      const points=[];
      for(const px of [-11,11])for(const py of [-1.8,1.8])for(const pz of [-1.8,1.8]){const point=new THREE.Vector3(px,py,pz).project(camera);points.push({x:(point.x+1)*size.width/2,y:(1-point.y)*size.height/2,z:point.z});}
      const envelope=interactionEnvelope(points,bounds);if(envelope)previousCards.push(envelope);
    }
    previousCards.push(...scenePopupObstacles(gl.domElement,bounds));
    const manual=draftPlacement.current||placement;
    let target;
    if(manual)target=placedCard(manual,bounds,card.current.offsetWidth,card.current.offsetHeight);
    else{
      // Reconsider the full natural content each frame, not the prior clamped
      // height: otherwise a short-scene fallback would expand/shrink forever.
      const naturalHeight=Math.max(card.current.offsetHeight,card.current.scrollHeight+card.current.offsetHeight-card.current.clientHeight);
      const full=placeContextCards([{id:String(cardIndex),anchor:{x,y},width:card.current.offsetWidth,height:naturalHeight}],bounds,previousCards).cards[0];
      const safe=measuredCardHeaderBounds(gl.domElement,bounds,full,card.current);
      card.current.style.maxHeight=`${Math.max(1,safe.bottom-safe.top)}px`;
      target=safe===bounds?full:placeContextCards([{id:String(cardIndex),anchor:{x,y},width:card.current.offsetWidth,height:card.current.offsetHeight}],safe,previousCards).cards[0];
    }
    card.current.dataset.collision=String(target.occluded);
    card.current.style.transform=`translate(${target.left}px,${target.top}px)`;
    if(leader.current){leader.current.style.display=anchorAvailable?"":"none";leader.current.setAttribute("x1",String(Math.max(0,Math.min(size.width,x))));leader.current.setAttribute("y1",String(Math.max(0,Math.min(size.height,y))));leader.current.setAttribute("x2",String(Math.max(target.left,Math.min(target.left+target.width,x))));leader.current.setAttribute("y2",String(Math.max(target.top,Math.min(target.top+target.height,y))));}
  });
  if(!record)return null;
  const displayRecord=presentationRecord??record;
  const projectAnchor=displayRecord.displayAnchor?.domain==='project'?displayRecord.displayAnchor:displayRecord.anchor?.domain==="project"?displayRecord.anchor:null;
  const referenceAnchor=recordReferenceAnchor(displayRecord);
  const displayStart=projectAnchor?.start??displayRecord.start,displayEnd=projectAnchor?.end??displayRecord.end;
  return <Html fullscreen calculatePosition={(_,__,size)=>[size.width/2,size.height/2]} zIndexRange={[20,15]} style={{pointerEvents:"none"}}>
    <svg width={size.width} height={size.height} style={{position:"absolute",inset:0,pointerEvents:"none"}}><line ref={leader} stroke="#edc16b" strokeWidth="1.5"/></svg>
    <article ref={attachCard} data-card-order={cardIndex} className="scene-record-card" aria-label={pinned?"Pinned comparison details":"Anchored feature details"} style={{position:"absolute",top:0,left:0,width:288,pointerEvents:"auto"}} onPointerDown={event=>event.stopPropagation()}>
      <header><strong>{title??(displayRecord.name||displayRecord.kind||"Genomic record")}</strong><button aria-label="Close feature card" onClick={()=>{if(ownsAction())onClose?.();}}>×</button></header>
      {onPlacementChange&&<div><button aria-label="Move feature card" title="Drag or use arrow keys to move; Shift moves one pixel. Position controls offer click alternatives." style={{touchAction:'none',cursor:'move'}} onKeyDown={keyMoveCard} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={event=>endDrag(event)} onPointerCancel={event=>endDrag(event,true)} onLostPointerCapture={event=>endDrag(event,true)}>Move card</button>{placement&&<button onClick={()=>{if(owns())onPlacementChange(null);}}>Automatic placement</button>}
        <details><summary>Position controls</summary><p>Move 10 pixels per click, or use arrow keys on Move card. Shift + arrow moves one pixel.</p>{[['left',-10,0],['right',10,0],['up',0,-10],['down',0,10]].map(([label,dx,dy])=><button key={label} aria-label={`Move card ${label}`} onClick={()=>nudgeCard(dx,dy)}>{label}</button>)}</details>
      </div>}
      <small ref={outside} hidden>{anchorAvailable?"Anchor outside the viewport. Focus to return to this record.":`Anchor belongs to ${anchorLabel}. Open that assembly and contig to focus.`}</small>
      <div>{displayRecord.kind}{displayRecord.track?` · ${displayRecord.track}`:""}</div>
      {recordStatus&&<p role="status">{recordStatus}</p>}
      {candidates.length>1&&<details className="scene-overlap-choices" open><summary>{candidates.length} overlapping records · choose target</summary>{candidates.map((candidate,index)=><button key={candidate.id||`${candidate.start}:${candidate.end}:${index}`} onClick={()=>{if(ownsAction())onChoose?.(candidate);}}>{candidate.name||candidate.kind} · {candidate.start+1}–{candidate.end}{candidate.details?.name?` · ${candidate.details.name}`:""}</button>)}</details>}
      {Number.isFinite(displayStart)&&<p>{projectAnchor?"Project: ":"Displayed coordinates: "}{displayStart===displayEnd?`Boundary ${displayStart}`:`${(displayStart+1).toLocaleString()}–${displayEnd?.toLocaleString()} bp`}</p>}
      {Number.isFinite(displayRecord.referenceStart)&&<p>Source reference: {displayRecord.referenceStart+1}–{displayRecord.referenceEnd}</p>}
      {referenceAnchor&&<p>Reference: {referenceAnchor.assembly} {referenceAnchor.contig}:{(referenceAnchor.start+1).toLocaleString()}–{referenceAnchor.end.toLocaleString()}</p>}
      {displayRecord.value!==undefined&&<p>Value: {displayRecord.value}</p>}
      {displayRecord.description&&<p>{displayRecord.description}</p>}
      <div className="scene-card-actions"><button disabled={!anchorAvailable||!focusAvailable} onClick={()=>{if(ownsAction()&&anchorAvailable&&focusAvailable)onFrame?.(record);}}>{record.kind==='Chromosome'?'Open chromosome':'Focus'}</button><button onClick={()=>{if(ownsAction())onInspect?.(displayRecord);}}>All source fields</button>{onPin&&!pinned&&<button disabled={!pinAvailable} onClick={()=>{if(ownsAction()&&pinAvailable)onPin(record);}}>Pin comparison</button>}</div>
    </article>
  </Html>;
}
