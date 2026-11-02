import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act,Suspense,startTransition,useState} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {transform} from 'esbuild';
import {useCommittedEvent} from '../src/use-committed-event.js';
import {createAutomaticPublisher} from '../shared/automatic-presentation.js';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);
const source=await readFile(new URL('../src/SceneEvidenceRenderers.jsx',import.meta.url),'utf8');
const track=source.slice(source.indexOf('function TrackInstances(')).replace('const mesh=useRef(),minimumScale=useRef(null);','counts.track++;const mesh=useRef(),minimumScale=useRef(null);');
assert.ok(track.includes('counts.track++;'),'production render counter was inserted');
const transcriptSource=await readFile(new URL('../src/SceneTranscriptRenderers.jsx',import.meta.url),'utf8');
const gene=transcriptSource.slice(transcriptSource.indexOf('function GeneSpanMarker(')).replace('const start=Math.max','counts.gene++;const start=Math.max');
// Exact production component bodies with test-only render counters. GPU draws,
// Drei labels/lines and nested transcript batches are not measured here.
const component=`import React,{useRef,useLayoutEffect,useMemo,useCallback} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import {useThree,useFrame} from ${JSON.stringify(pathToFileURL(require.resolve('@react-three/fiber')).href)};
import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};
import {normalizedSignal} from ${JSON.stringify(new URL('../src/track-projection.js',import.meta.url).href)};
import {primerPresentationColor} from ${JSON.stringify(new URL('../shared/primer-pair-selection.js',import.meta.url).href)};
import {automaticMotifPresentationColor} from ${JSON.stringify(new URL('../shared/automatic-motif-presentation.js',import.meta.url).href)};
import {transcriptFloatingLabels} from ${JSON.stringify(new URL('../shared/transcript-floating-labels.js',import.meta.url).href)};
import {transcriptSpanSegments} from ${JSON.stringify(new URL('../shared/transcript-presentation.js',import.meta.url).href)};
import {useCommittedEvent} from ${JSON.stringify(new URL('../src/use-committed-event.js',import.meta.url).href)};
import {useAutomaticSceneGate} from ${JSON.stringify(new URL('../src/use-automatic-scene-gate.js',import.meta.url).href)};
import {useAutomaticDOMGate} from ${JSON.stringify(new URL('../src/use-automatic-dom-gate.js',import.meta.url).href)};
import {combinedPresentationGate,sourceVisibilityGate} from ${JSON.stringify(new URL('../shared/combined-presentation-gate.js',import.meta.url).href)};
import {bindSelectedEvidenceRecord} from ${JSON.stringify(new URL('../shared/evidence-selected-source.js',import.meta.url).href)};
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent,guardAutomaticRaycast} from ${JSON.stringify(new URL('../shared/automatic-scene-gate.js',import.meta.url).href)};
import {secondaryPointerActivation,framingActivation} from ${JSON.stringify(new URL('../shared/platform-shortcuts.js',import.meta.url).href)};
const colors={custom:'#64cbb7',signal:'#64cbb7'};
const counts={track:0,gene:0};function Line(){return null;}function Html(){return null;}function TranscriptParts(){return null;}
const transcriptDisplayIdentity=g=>g.id;const geneWindowContext=()=>'';
${track}\n${gene}
export {TrackInstances,TrackInstancesContent,GeneSpanMarker,GeneSpanMarkerContent,counts};`;
const {code}=await transform(component,{loader:'jsx',format:'esm'});
const components=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
async function fixture(){const canvas={width:100,height:100},root=createRoot(canvas);let scene;await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1,onCreated:s=>{scene=s.scene;}});return {root,get scene(){return scene;},render:async(Component,props)=>act(async()=>root.render(React.createElement(Component,props))),close:async()=>act(async()=>root.unmount())};}
const baseTrack=()=>({id:'evidence',kind:'signal',source:'original',sourceVersion:'one',signal:true,maximum:10,scaleLock:[-10,10],features:[{id:'negative',start:0,end:2,value:-8},{id:'missing',start:3,end:4,value:null},{id:'zero',start:5,end:6,value:0}]});
const baseProps=track=>({track,row:0,min:0,max:10,center:5,span:10});
const meshOf=scene=>{let result;scene.traverse(node=>{if(node.isInstancedMesh)result=node;});return result;};
const matrices=mesh=>Array.from(mesh.instanceMatrix.array.slice(0,mesh.count*16));

test('mounted automatic mesh hides and rejects real raycast plus queued clicks/hover before a Fiber prop update',async()=>{
  const f=await fixture(),calls=[],context={owner:'A',historyIndex:null,domain:'project',genome:'custom',chrom:'x',start:0,sequence:'ACGT',revision:'r1'};
  const publisher=createAutomaticPublisher({readContext:()=>context,setPresentation(){},transition:fn=>fn()}),result={owner:'A',source:{...context},guides:{candidates:[{id:'g',start:1,end:3}]}};
  publisher.publish(result,'ready');const state={...context,tracks:[]},read=createAutomaticProjectionReader(publisher);
  const track=read({state,sourceData:state,workspaceId:'A',historyIndex:null,draftPending:false,analyses:[],evidenceTracks:[],hasEvidenceIntent:false},result).tracks[0];
  try{
    const props={track,row:0,min:0,max:4,center:2,span:4,onSelect:()=>calls.push('select'),onHover:()=>calls.push('hover')};
    await f.render(components.TrackInstances,props);const mesh=meshOf(f.scene);mesh.updateMatrixWorld(true);
    const ray=new THREE.Raycaster(new THREE.Vector3(0,-3,5),new THREE.Vector3(0,0,-1)),hits=[];mesh.raycast(ray,hits);assert.ok(hits.length);
    const event={instanceId:0,object:mesh,intersections:[{object:mesh,instanceId:0}],point:new THREE.Vector3(0,-3,0),stopPropagation(){}};
    mesh.__r3f.handlers.onClick(event);mesh.__r3f.handlers.onPointerOver(event);assert.deepEqual(calls,['select','hover']);
    publisher.publish(null,'pending');assert.equal(mesh.visible,false);const stale=[];mesh.raycast(ray,stale);assert.deepEqual(stale,[]);
    mesh.__r3f.handlers.onClick(event);mesh.__r3f.handlers.onPointerOver(event);mesh.__r3f.handlers.onPointerOut();assert.deepEqual(calls,['select','hover']);
    await f.render(components.TrackInstances,{...props,track:{id:track.id,kind:'custom',features:track.features}});assert.equal(meshOf(f.scene),mesh);assert.equal(mesh.visible,true,'same-ID measured replacement restores ungated mesh');const measured=[];mesh.raycast(ray,measured);assert.ok(measured.length);
  }finally{await f.close();}
});

test('mounted production evidence bodies: changing only parent selection/handler closures renders 21 times unisolated, once isolated',async()=>{
  for(const [name,props] of [['TrackInstances',baseProps(baseTrack())],['GeneSpanMarker',{gene:{id:'gene',name:'G',start:1,end:8,strand:'+'},index:0,min:0,max:10,center:5,span:10,strand:'+'}]]) {
    const key=name==='TrackInstances'?'track':'gene';
    for(const isolated of [false,true]){const f=await fixture(),before=components.counts[key];try{
      for(let selection=0;selection<21;selection++)await f.render(components[name+(isolated?'':'Content')],{...props,onSelect:()=>selection,onHover:()=>selection});
      assert.equal(components.counts[key]-before,isolated?1:21);
    }finally{await f.close();}}
  }
});

test('memo evidence preserves new owner callbacks and immediate source, scale, row and missing/zero geometry',async()=>{
  const f=await fixture(),calls=[];let props=baseProps(baseTrack());
  const render=async owner=>f.render(components.TrackInstances,{...props,onSelect:(record,anchor)=>calls.push({owner,record,anchor}),onHover:record=>calls.push({owner,record})});
  try{
    await render('A');const mesh=meshOf(f.scene),before=matrices(mesh),count=components.counts.track;
    await render('B');assert.equal(components.counts.track,count);
    const event={instanceId:0,object:mesh,intersections:[{object:mesh,instanceId:0}],point:new THREE.Vector3(1,2,3),stopPropagation(){}};
    mesh.__r3f.handlers.onClick(event);assert.equal(calls.at(-1).owner,'B');assert.equal(calls.at(-1).record.source,'original');
    mesh.__r3f.handlers.onPointerOver(event);assert.equal(calls.at(-1).owner,'B');assert.equal(calls.at(-1).record.id,'negative');
    mesh.__r3f.handlers.onPointerOut();assert.deepEqual(calls.at(-1),{owner:'B',record:null});
    props={...props,track:{...props.track,source:'new source',sourceVersion:'two'}};await render('C');
    assert.equal(components.counts.track,count+1);mesh.__r3f.handlers.onClick(event);assert.equal(calls.at(-1).record.source,'new source');assert.equal(calls.at(-1).owner,'C');
    const features=props.track.features;props={...props,track:{...props.track,scaleLock:[-2,10]}};await render('C');
    assert.equal(props.track.features,features);assert.notDeepEqual(matrices(mesh),before,'same feature identity and maximum do not hide scale lower-bound changes');
    const clipped=matrices(mesh);props={...props,track:{...props.track,scaleLock:[-2,10,99]}};await render('C');assert.deepEqual(matrices(mesh),before,'invalid lock shape does not clip');
    props={...props,track:{...props.track,scaleLock:[-2,10]}};await render('C');assert.deepEqual(matrices(mesh),clipped,'valid lock with same first two values applies immediately');
    const scaleGeometry=matrices(mesh);props={...props,row:1};await render('C');assert.notDeepEqual(matrices(mesh),scaleGeometry);
    const matrix=new THREE.Matrix4(),scale=new THREE.Vector3(),position=new THREE.Vector3(),rotation=new THREE.Quaternion();
    mesh.getMatrixAt(1,matrix);matrix.decompose(position,rotation,scale);assert.equal(scale.y,0);assert.equal(scale.z,0);
    mesh.getMatrixAt(2,matrix);matrix.decompose(position,rotation,scale);assert.ok(scale.y>0);assert.ok(scale.z>0);
    props={...props,track:{...props.track,features:features.map((r,i)=>i===1?{...r,value:0}:r)}};await render('C');mesh.getMatrixAt(1,matrix);matrix.decompose(position,rotation,scale);assert.ok(scale.y>0);
    for(const change of [{track:{...props.track,maximum:20}},{min:1},{max:9},{center:6},{span:20},{baseY:-5},{rowSpacing:1.2}]) {
      const n=components.counts.track;props={...props,...change};await render('C');assert.equal(components.counts.track,n+1);
    }
    props={...props,track:{...props.track,id:'new-track',url:'https://example.test/source',description:'new provenance',features:[...props.track.features].reverse()}};
    await render('D');mesh.__r3f.handlers.onClick(event);
    assert.equal(calls.at(-1).record.id,'zero');assert.equal(calls.at(-1).record.track,'new-track');assert.equal(calls.at(-1).record.description,'new provenance');
    assert.equal(calls.at(-1).record.url,'https://example.test/source');assert.equal(calls.at(-1).owner,'D');
  }finally{await f.close();}
});

test('gene identity, selected-gene ordering, strand and viewport remain semantic memo inputs',async()=>{
  const f=await fixture();let props={gene:{id:'g1',name:'G',start:1,end:8,strand:'+',sourceVersion:'one'},index:0,min:0,max:10,center:5,span:10,strand:'+',onSelect(){},onHover(){}};
  try{await f.render(components.GeneSpanMarker,props);let count=components.counts.gene;
    for(const change of [{gene:{...props.gene,id:'g2'}},{gene:{...props.gene,sourceVersion:'two'}},{index:1},{strand:'-'},{center:6},{span:20}]){props={...props,...change};await f.render(components.GeneSpanMarker,props);assert.equal(components.counts.gene,++count);}
  }finally{await f.close();}
});

test('committed callback delegates never publish suspended future owners and become inert after unmount',async()=>{
  const f=await fixture(),calls=[];let update,delegate,blocked=true,release;
  const wait=new Promise(resolve=>release=resolve);
  function Owner({owner}){delegate=useCommittedEvent(()=>calls.push(owner));if(owner==='B'&&blocked)throw wait;return null;}
  function Harness(){const [owner,setOwner]=useState('A');update=setOwner;return React.createElement(Suspense,{fallback:null},React.createElement(Owner,{owner}));}
  try{await f.render(Harness,{});const original=delegate;delegate();assert.deepEqual(calls,['A']);
    await act(async()=>startTransition(()=>update('B')));original();assert.equal(calls.at(-1),'A');
    blocked=false;await act(async()=>release());assert.equal(delegate,original);delegate();assert.equal(calls.at(-1),'B');
    await act(async()=>f.root.render(null));const count=calls.length;original();assert.equal(calls.length,count);
  }finally{await f.close();}
});
