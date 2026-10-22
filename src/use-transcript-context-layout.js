import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import {Vector3} from 'three';
import {scenePopupBounds,scenePopupObstacles} from './scene-popup.js';
import {interactionEnvelope,placeContextCards} from '../shared/adaptive-presentation.js';

// One coordinated panel, not independently overlapping world-space controls.
export function useTranscriptContextLayout({root,scope,contentKey,geneView=false}){
 const {camera,size,gl,invalidate}=useThree(),owner=useMemo(()=>({node:null}),[scope]),committed=useRef(null),scheduler=useRef(null),cache=useRef(null),dimensions=useRef(null),[plan,setPlan]=useState(null),last=useRef(null),matrix=useRef(new Float64Array(48)),dirty=useRef(true),point=useMemo(()=>new Vector3(),[]);
 const panelRef=useMemo(()=>node=>{owner.node=node;if(committed.current===owner&&scheduler.current?.owner===owner)scheduler.current.schedule(false);},[owner]);
 function update(){
  if(committed.current!==owner||!root.current||!cache.current)return;
  root.current.updateWorldMatrix(true,false);let changed=dirty.current,i=0;
  for(const values of [camera.matrixWorld.elements,camera.projectionMatrix.elements,root.current.matrixWorld.elements])for(const value of values){if(matrix.current[i]!==value)changed=true;matrix.current[i++]=value;}
  if(!changed)return;dirty.current=false;
  const {bounds,obstacles,height}=cache.current,points=[];
  for(const x of [-11,11])for(const y of geneView?[-1.6,2.5]:[-1.8,5.2])for(const z of [-1.8,1.8]){point.set(x,y,z).applyMatrix4(root.current.matrixWorld).project(camera);points.push({x:(point.x+1)*size.width/2,y:(1-point.y)*size.height/2,z:point.z});}
  const envelope=interactionEnvelope(points,bounds),width=Math.min(420,Math.max(1,bounds.right-bounds.left)),placed=placeContextCards([{id:'transcript-context',width,height,anchor:{x:bounds.right,y:bounds.bottom}}],bounds,[...obstacles,...(envelope?[envelope]:[])]).cards[0];
  const next={owner,ready:true,left:placed.left,top:placed.top,width:placed.width,maxHeight:Math.min(240,Math.max(1,bounds.bottom-bounds.top)),external:placed.occluded||bounds.bottom-bounds.top<96||bounds.right-bounds.left<240},old=last.current;
  if(old?.owner===owner&&['left','top','width','maxHeight','external'].every(key=>old[key]===next[key]))return;
  last.current=next;setPlan(next);
 }
 useLayoutEffect(()=>{
  committed.current=owner;dirty.current=true;let retired=false,queued=null,forcePending=false;const canvas=gl.domElement,popupRoot=canvas.closest?.('[data-scene-popup-root]')||canvas.ownerDocument,observed=new Set(),observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>schedule(true)):null;
  function observe(){const wanted=new Set([canvas,...(owner.node?[owner.node]:[]),...(popupRoot?.querySelectorAll?.('.studio-bottom-dock,.inspector,.viewer-toolbar,.view-footer,.viewport-title,.genome-context,.scene-heading,.studio-toolrail,.annotation-help,.first-use-hints,.scene-evidence-browser,.automation-panel,.exact-tools,.scene-sequence-lens,.tool-drawer')||[])]);let changed=false;for(const node of observed)if(!wanted.has(node)){observed.delete(node);observer?.unobserve(node);changed=true;}for(const node of wanted)if(!observed.has(node)){observed.add(node);observer?.observe(node);changed=true;}return changed;}
  function measure(force=false){if(retired||committed.current!==owner)return;observe();const node=owner.node,old=dimensions.current;if(node&&(force||old?.node!==node||old?.key!==contentKey))dimensions.current={node,key:contentKey,height:Math.min(240,node.offsetHeight||180)};const bounds=canvas.ownerDocument?scenePopupBounds(canvas):{left:60,top:40,right:size.width-12,bottom:size.height-40,rect:{left:0,top:0,width:size.width,height:size.height}};cache.current={bounds,obstacles:canvas.ownerDocument?scenePopupObstacles(canvas,bounds):[],height:dimensions.current?.height||180,refresh:()=>{if(observe())schedule(true);}};dirty.current=true;update();invalidate();}
  function schedule(force=false){if(retired)return;forcePending=forcePending||force;if(queued)return;const token={id:null};queued=token;const run=()=>{if(retired||queued!==token)return;queued=null;const force=forcePending;forcePending=false;measure(force);};if(typeof requestAnimationFrame==='function')token.id=requestAnimationFrame(run);else queueMicrotask(run);}
  scheduler.current={owner,schedule};measure(true);const resized=()=>schedule(true),fonts=canvas.ownerDocument?.fonts;globalThis.window?.addEventListener?.('resize',resized);fonts?.addEventListener?.('loadingdone',resized);
  return()=>{retired=true;if(committed.current===owner)committed.current=null;if(scheduler.current?.owner===owner)scheduler.current=null;if(queued?.id!=null)globalThis.cancelAnimationFrame?.(queued.id);queued=null;observer?.disconnect();globalThis.window?.removeEventListener?.('resize',resized);fonts?.removeEventListener?.('loadingdone',resized);};
 },[owner,contentKey,size.width,size.height,camera,gl,invalidate,geneView]);
 useLayoutEffect(()=>{cache.current?.refresh?.();});useFrame(update);
 return {panelRef,...(plan?.owner===owner?plan:{ready:false,left:60,top:40,width:420,maxHeight:240,external:false})};
}
