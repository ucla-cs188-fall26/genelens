import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import {Vector3} from 'three';
import {planAnnotationCaptions} from '../shared/annotation-caption-density.js';
import {interactionEnvelope,placeContextCards} from '../shared/adaptive-presentation.js';
import {scenePopupBounds,scenePopupObstacles} from './scene-popup.js';

// Dimensions/obstacles are read on actual layout invalidation, never per frame.
export function useAnnotationCaptionLayout({ownerKey,specs,limit,root}){
 const {camera,size,gl,invalidate}=useThree(),[plan,setPlan]=useState({owner:null,ids:[],panel:{left:60,top:40}});
 const committedPlan=useRef(null),measurementPending=useRef(false);
 const authority=useRef(null),cache=useRef(null),scheduler=useRef(null),panelSize=useRef(null);
 const owner=useMemo(()=>({}),[ownerKey,specs,limit]);
 const nodes=useMemo(()=>new Map(),[owner]),callbacks=useMemo(()=>new Map(),[owner]),panelNode=useMemo(()=>({current:null}),[owner]);
 const dimensions=useRef(new Map()),frame=useRef(new Float64Array(48)),frameValid=useRef(false),version=useRef(0),plannedVersion=useRef(-1),last=useRef(null);
 const point=useMemo(()=>new Vector3(),[]);
 function refFor(id){if(!callbacks.has(id))callbacks.set(id,node=>{const before=nodes.get(id);if(node)nodes.set(id,node);else nodes.delete(id);if(before!==node&&authority.current===owner&&scheduler.current?.owner===owner)scheduler.current.schedule(false);});return callbacks.get(id);}
 const panelRef=useMemo(()=>node=>{panelNode.current=node;if(authority.current===owner&&scheduler.current?.owner===owner)scheduler.current.schedule(false);},[owner]);
 function update(){
  if(authority.current!==owner||!cache.current||!root.current)return;
  root.current.updateWorldMatrix(true,false);
  const matrices=[camera.matrixWorld.elements,camera.projectionMatrix.elements,root.current.matrixWorld.elements];let changed=!frameValid.current||plannedVersion.current!==version.current,index=0;
  for(const matrix of matrices)for(const value of matrix){if(frame.current[index]!==value)changed=true;frame.current[index++]=value;}
  if(!changed)return;frameValid.current=true;plannedVersion.current=version.current;
  const {bounds,obstacles}=cache.current,candidates=specs.map(spec=>{point.fromArray(spec.position).applyMatrix4(root.current.matrixWorld).project(camera);const measured=dimensions.current.get(spec.id);return {id:spec.id,x:(point.x+1)*size.width/2,y:(1-point.y)*size.height/2,z:point.z,width:measured?.width??0,height:measured?.height??0};});
  const envelopePoints=[];for(const x of [-11,11])for(const y of [-1.8,1.8])for(const z of [-1.8,1.8]){point.set(x,y,z).applyMatrix4(root.current.matrixWorld).project(camera);envelopePoints.push({x:(point.x+1)*size.width/2,y:(1-point.y)*size.height/2,z:point.z});}
  const protectedDNA=interactionEnvelope(envelopePoints,bounds),protectedObstacles=[...obstacles,...(protectedDNA?[protectedDNA]:[])];
  let admitted=planAnnotationCaptions(candidates,{bounds,limit,obstacles:protectedObstacles});
  const width=Math.min(360,Math.max(1,bounds.right-bounds.left)),height=cache.current.panelHeight;
  const panel=placeContextCards([{id:'annotation-density',width,height,anchor:{x:bounds.right,y:bounds.top}}],bounds,protectedObstacles).cards[0];
  // Never publish a knowingly occluded disclosure over the protected scene.
  const external=admitted.ids.length<specs.length&&panel.occluded;
  if(admitted.ids.length<specs.length&&!external)admitted=planAnnotationCaptions(candidates,{bounds,limit,obstacles:[...protectedObstacles,panel]});
  const next={owner,ids:admitted.ids,panel:{left:panel.left,top:panel.top,width:panel.width,maxHeight:Math.max(1,bounds.bottom-bounds.top),external}},previous=last.current;
  if(previous?.owner===owner&&previous.panel.external===next.panel.external&&previous.panel.left===next.panel.left&&previous.panel.top===next.panel.top&&previous.panel.width===next.panel.width&&previous.panel.maxHeight===next.panel.maxHeight&&previous.ids.length===next.ids.length&&previous.ids.every((id,index)=>id===next.ids[index]))return;
  last.current=next;if(authority.current===owner)setPlan(next);
 }
 useLayoutEffect(()=>{
  authority.current=owner;frameValid.current=false;
  if(!specs.length){cache.current=null;dimensions.current.clear();panelSize.current=null;return()=>{if(authority.current===owner)authority.current=null;};}
  const ids=new Set(specs.map(spec=>spec.id));for(const id of dimensions.current.keys())if(!ids.has(id))dimensions.current.delete(id);
  let retired=false,queued=null,forcePending=false;const canvas=gl.domElement,popupRoot=canvas.closest?.('[data-scene-popup-root]')||canvas.ownerDocument;
  const observed=new Set(),observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>schedule(true)):null;
  function measure(force=false){
   measurementPending.current=false;
   if(retired||authority.current!==owner)return;
   observeCurrent();
   for(const spec of specs){const node=nodes.get(spec.id),previous=dimensions.current.get(spec.id),key=JSON.stringify([spec.text,spec.changed,spec.sketch,spec.face,spec.erase]);if(force||previous?.node!==node||previous?.key!==key)dimensions.current.set(spec.id,{node,key,width:node?.offsetWidth||0,height:node?.offsetHeight||0});}
   const bounds=canvas.ownerDocument?scenePopupBounds(canvas):{left:60,top:40,right:size.width-12,bottom:size.height-40,rect:{left:0,top:0,width:size.width,height:size.height}};
   if(panelNode.current&&(force||panelSize.current?.node!==panelNode.current))panelSize.current={node:panelNode.current,height:panelNode.current.offsetHeight||180};
   if(!panelSize.current)panelSize.current={node:null,height:180};
   cache.current={bounds,obstacles:canvas.ownerDocument?scenePopupObstacles(canvas,bounds):[],panelHeight:panelSize.current.height,refresh:cache.current?.refresh};version.current++;update();invalidate();
  }
  function schedule(force=false){if(retired)return;measurementPending.current=true;forcePending=forcePending||force;if(queued!==null)return;const token={id:null};queued=token;const run=()=>{if(retired||queued!==token)return;queued=null;const force=forcePending;forcePending=false;measure(force);};if(typeof globalThis.requestAnimationFrame==='function')token.id=globalThis.requestAnimationFrame(run);else queueMicrotask(run);}
  function observeCurrent(){
   const wanted=new Set([canvas,...nodes.values(),...(panelNode.current?[panelNode.current]:[]),...(popupRoot?.querySelectorAll?.('.studio-bottom-dock,.inspector,.viewer-toolbar,.view-footer,.viewport-title,.genome-context,.scene-heading,.studio-toolrail,.annotation-help,.first-use-hints,.scene-evidence-browser,.automation-panel,.exact-tools,.scene-sequence-lens,.tool-drawer')||[])]);
   for(const node of observed)if(!wanted.has(node)){observer?.unobserve(node);observed.delete(node);}
   for(const node of wanted)if(!observed.has(node)){observer?.observe(node);observed.add(node);}
  }
  scheduler.current={owner,schedule};measure();
  const resized=()=>schedule(true);globalThis.window?.addEventListener?.('resize',resized);
  const fonts=canvas.ownerDocument?.fonts;fonts?.addEventListener?.('loadingdone',resized);
  // Topology is refreshed only after a committed parent update, not by a broad
  // subtree/style observer that would measure on every unrelated keystroke.
  cache.current.refresh=()=>{const before=[...observed];observeCurrent();if(before.length!==observed.size||before.some(node=>!observed.has(node)))schedule();};
  return()=>{retired=true;if(authority.current===owner)authority.current=null;if(scheduler.current?.owner===owner)scheduler.current=null;if(queued&&queued.id!==null)globalThis.cancelAnimationFrame?.(queued.id);queued=null;observer?.disconnect();globalThis.window?.removeEventListener?.('resize',resized);fonts?.removeEventListener?.('loadingdone',resized);};
 },[owner,gl,size.width,size.height,camera,invalidate]);
 useLayoutEffect(()=>{cache.current?.refresh?.();});
 useFrame(update);
 useLayoutEffect(()=>{const entry={owner,plan};committedPlan.current=entry;return()=>{if(committedPlan.current===entry)committedPlan.current=null;};},[owner,plan]);
 const isPrepared=()=>{
  if(authority.current!==owner||committedPlan.current?.owner!==owner||committedPlan.current.plan!==plan||measurementPending.current)return false;
  if(!specs.length)return true;
  if(gl.domElement.ownerDocument?.fonts?.status==='loading')return false;
  if(specs.some(spec=>{const measured=dimensions.current.get(spec.id);return !measured||measured.node!==nodes.get(spec.id)||!(measured.width>0)||!(measured.height>0);}))return false;
  if(plan!==last.current||!frameValid.current||plannedVersion.current!==version.current||!root.current)return false;
  const matrices=[camera.matrixWorld.elements,camera.projectionMatrix.elements,root.current.matrixWorld.elements];let index=0;
  for(const matrix of matrices)for(const value of matrix)if(frame.current[index++]!==value)return false;
  return true;
 };
 return {isPrepared,ready:!specs.length||plan.owner===owner,ids:plan.owner===owner?plan.ids:[],panel:specs.length&&plan.owner===owner?plan.panel:{left:60,top:40},refFor,panelRef};
}
