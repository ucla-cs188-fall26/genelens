// Reviewed platform secondary/framing routing delta; original placement assertions retained.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,forwardRef,useLayoutEffect,useRef} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';

// Actual EvidenceLanes hooks, placement, paging and native callback refs.
// Only molecular lane geometry and Html's separate browser root are adapters;
// this is not browser layout, scientific geometry, GPU or latency acceptance.
const require=createRequire(import.meta.url);extend(require('three'));let serial=0;
async function fixture(run){
 const keys=['document','window','getComputedStyle','IS_REACT_ACT_ENVIRONMENT','__laneHost'],previous=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
 const reads={canvas:0,toolbar:0,panel:0,obstacle:0},refs={attached:0,detached:0},hosts=new Set();let root,state;
 const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
 const geometry={canvas:rect(100,40,800,600),toolbar:rect(100,40,800,20),obstacles:[],width:200,height:100};
 const obstacle={hidden:false,getBoundingClientRect(){reads.obstacle++;return geometry.obstacles[0];}};
 const toolbar={getBoundingClientRect(){reads.toolbar++;return geometry.toolbar;}};
 const scope={querySelector:()=>toolbar,querySelectorAll:()=>geometry.obstacles.length?[obstacle]:[]};
 const canvas={width:800,height:600,getBoundingClientRect(){reads.canvas++;return geometry.canvas;},closest:()=>scope};
 function host(tag){const attrs=new Map();return {tagName:tag.toUpperCase(),hidden:false,style:{},get offsetWidth(){reads.panel++;return geometry.width;},get offsetHeight(){reads.panel++;return geometry.height;},getAttribute:key=>attrs.get(key)??null,setAttribute:(key,value)=>attrs.set(key,String(value)),removeAttribute:key=>attrs.delete(key)};}
 let panel;
 const Native=forwardRef(function Native({tag,...props},ref){
  const owned=useRef(null);if(!owned.current)owned.current=host(tag);const node=owned.current;node.props=props;
  if(props['aria-label']==='3D evidence layer browser')panel=node;
  useLayoutEffect(()=>{hosts.add(node);return()=>hosts.delete(node);},[]);
  useLayoutEffect(()=>{
   if(node===panel&&ref)refs.attached++;
   const cleanup=typeof ref==='function'?ref(node):undefined;if(ref&&typeof ref==='object')ref.current=node;
   return()=>{if(node===panel&&ref)refs.detached++;if(typeof cleanup==='function')cleanup();else if(typeof ref==='function')ref(null);else if(ref)ref.current=null;};
  },[ref]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 });
 const nativeTags=new Set(['div','span','section','strong','p','details','summary','select','option','button']);
 globalThis.__laneHost=(tag,props,...children)=>React.createElement(nativeTags.has(tag)?Native:tag,nativeTags.has(tag)?{...props,tag}:props,...children);
 globalThis.document={};globalThis.window={};globalThis.getComputedStyle=()=>({display:'block',visibility:'visible'});globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  const url=new URL('../src/SceneEvidenceRenderers.jsx',import.meta.url),full=await readFile(url,'utf8');
  // Root read the complete prior-pin delta: actual ordinary-surface context,
  // composed callback cleanup and hidden projection only; placement unchanged.
  // Reviewed complete source-token binding delta, including overflow selection.
  // Generated-motif-only material/swatch delta reversed byte-exact to prior pin;
  // original lane placement, scientific gates and selection options unchanged.
  // Reviewed e23b5a -> current: paid observation demand/visual gate/DOM+host
  // cleanup only. All original placement, attach and frame-placement bytes match.
  // Reviewed 3d5e3877 -> 62352ebb: only EvidenceSpatialTitle's ref dependency
  // follows its actual visual gate instead of unrelated viewport action gates.
  // 62352ebb -> fe30cc4a: lane and mesh visibility follow the source gate,
  // so a pending viewport keeps its pixels; pick and click guards are unchanged.
  // The three independently pinned placement blocks below are byte-identical.
  const canonicalSource=full.replaceAll('\r\n','\n');assert.equal(createHash('sha1').update(`blob ${Buffer.byteLength(canonicalSource)}\0`).update(canonicalSource).digest('hex'),'fe30cc4a2d041e86c7ed6d35a5f4970e5152215b','Reviewed actual full source pin');
  for(const [begin,end,hash]of [
   ['  const placeControls=','  const attachControls=','b2a13aa2dbc6a58f7709db5ba7605a0a1035fd640199a70e0c5f7949648aa7b0'],
   ['  const attachControls=','  // Html still','ad3342382b9a1ee9a821ee0c4088620999246a32f55bb1a03b2ddde6390085a7'],
   ['  useFrame(()=>{placeControls','  const scaled=','5ce891787640a9765eeecd446511c94f82a8ab41ac99e7fd63fabfebfb4021df']
  ]){const offset=canonicalSource.indexOf(begin);assert.ok(offset>=0);const originalPlacement=canonicalSource.slice(offset,canonicalSource.indexOf(end,offset));assert.equal(createHash('sha256').update(originalPlacement).digest('hex'),hash,'original placement bytes retained');}
  const start=full.indexOf('function CollapsedEvidenceLabel('),end=full.indexOf('export function TrackInstances(',start);assert.ok(start>=0&&end>start);
  const imports=`import React,{useRef,useState,useMemo,useCallback,useLayoutEffect,useContext} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import {useEvidencePins} from ${JSON.stringify(new URL('../src/evidence-pin-context.js',import.meta.url).href)};
import {SceneOrdinarySurfaceContext} from ${JSON.stringify(new URL('../src/scene-ordinary-surface-context.js',import.meta.url).href)};
import {useThree,useFrame} from ${JSON.stringify(pathToFileURL(require.resolve('@react-three/fiber')).href)};
import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};
import {useAutomaticDOMGate} from ${JSON.stringify(new URL('../src/use-automatic-dom-gate.js',import.meta.url).href)};
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from ${JSON.stringify(new URL('../shared/automatic-scene-gate.js',import.meta.url).href)};
import {independentSignalScales} from ${JSON.stringify(new URL('../shared/shared-signal-scale.js',import.meta.url).href)};
import {evidenceLanePage} from ${JSON.stringify(new URL('../shared/evidence-lane-pages.js',import.meta.url).href)};
import {evidenceLegend} from ${JSON.stringify(new URL('../src/evidence-legend.js',import.meta.url).href)};
import {isGeneratedAutomaticMotifTrack,AUTOMATIC_MOTIF_SWATCH_STYLE} from ${JSON.stringify(new URL('../shared/automatic-motif-presentation.js',import.meta.url).href)};
const Html=({children})=>React.createElement(React.Fragment,null,children);
const EvidenceLane=()=>null;
const capture=globalThis.__laneHost;
`;
  const {code}=await transform(imports+full.slice(start,end),{loader:'jsx',format:'esm',jsxFactory:'capture',jsxFragment:'React.Fragment'});
  const {EvidenceLanes}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#lane-placement-'+(++serial));
  root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:800,height:600,top:0,left:0},frameloop:'never',dpr:1,onCreated:value=>{state=value;}});
  const tracks=Array.from({length:4},(_,index)=>({id:'source-'+index,label:'Source '+index,kind:'custom',features:[],visibleCount:0}));
  let props={tracks,min:0,max:100,center:50,span:100};const original=JSON.stringify(tracks);
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(EvidenceLanes,props)));};
  const frame=async()=>act(async()=>{for(const subscriber of state.internal.subscribers)subscriber.ref.current(state,1/60);});
  const find=label=>[...hosts].find(node=>node.props['aria-label']===label);
  await render({});await run({render,frame,geometry,reads,refs,find,get panel(){return panel;},get state(){return state;},get props(){return props;}});
  assert.equal(JSON.stringify(tracks),original);
 }finally{try{if(root)await act(async()=>root.unmount());}finally{for(const[key,value]of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}}
}

test('unchanged actual EvidenceLanes parent commit preserves panel ref without redundant geometry reads',()=>fixture(async f=>{
 assert.equal(f.panel.style.left,'592px');assert.equal(f.panel.style.top,'28px');
 const panel=f.panel,beforeReads={...f.reads},beforeRefs={...f.refs},beforeStyle={...panel.style};
 await f.render({});
 assert.equal(f.panel,panel);assert.deepEqual(f.refs,beforeRefs,'Same input parent commit must not detach/rebind retained panel ref');
 assert.deepEqual(f.reads,beforeReads,'Same input commit without a demanded frame must not remeasure all chrome');assert.deepEqual(panel.style,beforeStyle);
}));

test('actual demanded frame responds to resized canvas and chrome without changing camera or source',()=>fixture(async f=>{
 const camera=f.state.camera,pose={position:camera.position.toArray(),quaternion:camera.quaternion.toArray()};
 f.geometry.canvas={left:100,top:40,width:500,height:400,right:600,bottom:440};
 await f.frame();assert.equal(f.panel.style.left,'292px');assert.equal(f.panel.style.top,'28px');assert.equal(f.panel.style.maxHeight,'140px');
 f.geometry.obstacles=[{left:380,top:40,width:220,height:300,right:600,bottom:340}];
 await f.frame();assert.equal(f.panel.style.left,'60px');assert.equal(f.panel.style.top,'28px');assert.ok(f.reads.obstacle>0);
 camera.position.set(3,4,10);camera.updateMatrixWorld();const changedPose={position:camera.position.toArray(),quaternion:camera.quaternion.toArray()};
 await f.frame();assert.deepEqual({position:camera.position.toArray(),quaternion:camera.quaternion.toArray()},changedPose);assert.notDeepEqual(changedPose,pose);
}));

test('actual paging and content resize retain native panel and correct placement on demanded frame',()=>fixture(async f=>{
 const panel=f.panel,next=f.find('Next 3D evidence layers');assert.ok(next);assert.equal(next.props.disabled,false);
 await act(async()=>next.props.onClick());assert.equal(f.panel,panel);assert.equal(f.find('Next 3D evidence layers').props.disabled,true);
 f.geometry.height=180;await f.frame();assert.equal(panel.style.maxHeight,'210px');assert.equal(panel.style.left,'592px');
 const before=f.reads.canvas;await f.render({tracks:f.props.tracks.map((track,index)=>index===3?{...track,label:'Updated source label'}:track)});await f.frame();assert.ok(f.reads.canvas>before);assert.equal(f.panel,panel);
}));
