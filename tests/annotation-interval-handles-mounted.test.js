import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {PerspectiveCamera,Vector3,Group} from 'three';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';

const require=createRequire(import.meta.url),file=new URL('../src/AnnotationIntervalHandles.jsx',import.meta.url);
extend({Group});
let source=await readFile(file,'utf8');
source=source.replace(/from 'react'/g,`from '${pathToFileURL(require.resolve('react')).href}'`).replace(/from '@react-three\/fiber'/g,`from '${pathToFileURL(require.resolve('@react-three/fiber')).href}'`).replace(/from 'three'/g,`from '${pathToFileURL(require.resolve('three')).href}'`).replace(/from '(\.\.?\/[^']+\.js)'/g,(_,relative)=>`from '${new URL(relative,file).href}'`).replace("import AnnotationIntervalFields from './AnnotationIntervalFields.jsx';","const AnnotationIntervalFields='test-annotation-interval-fields';");
const {code}=await transform(source,{loader:'jsx',format:'esm'}),{default:Handles}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('mounted annotation handles commit once, cancel safely, preserve press offset, and reject changed owner',{timeout:30000},async()=>{
 const originalWindow=globalThis.window,originalAct=globalThis.IS_REACT_ACT_ENVIRONMENT,listeners=new Map(),buttons=new Map(),updates=[],errors=[];
 let state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'ACGTACGTACGT',source:'UCSC'}});
 state=applyAction(state,{id:'interval',type:'annotation',payload:{kind:'highlight',start:2,end:8,label:'Test'}});
 let props={state,view:{center:106,span:12},chromosomes:[{name:'chr1',size:1000000}],selectedFeature:markAnnotationInspection(state.annotations[0],'A'),workspaceId:'A',userId:'user-A',isLive:true,readOnly:false,strand:'+',onUpdateAnnotation:async payload=>updates.push(payload),onAnnotationError:message=>errors.push(message)};
 const canvas={width:1000,height:1000,getBoundingClientRect:()=>({left:0,top:0,width:1000,height:1000})},camera=new PerspectiveCamera(36,1,.1,1000);camera.position.set(0,.5,20);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const root=createRoot(canvas),target={captured:false,setPointerCapture(){this.captured=true;},hasPointerCapture(){return this.captured;},releasePointerCapture(){this.captured=false;}};
 const event=(coordinate,extra={})=>{const point=new Vector3((coordinate-106)/12*22*(props.strand==='-'?-1:1),2.8,.3).project(camera);return {pointerId:1,button:0,buttons:1,currentTarget:target,clientX:(point.x+1)*500,clientY:(1-point.y)*500,preventDefault(){},stopPropagation(){},...extra};};
 let intervalLeaf=null,beforeRetirement=null,onChildUnmount=null,unmounted=false,childPassiveUnmount=false;
 function Html({children}){React.useLayoutEffect(()=>()=>{const callback=onChildUnmount;onChildUnmount=null;callback?.();},[]);React.useEffect(()=>()=>{childPassiveUnmount=true;},[]);React.useLayoutEffect(()=>{const callback=beforeRetirement;beforeRetirement=null;callback?.();});function visit(node){if(!node||typeof node!=='object')return;if(node.type==='test-annotation-interval-fields')intervalLeaf=node;for(const child of [node.props?.children].flat(Infinity))visit(child);}visit(children);if(children.type==='button')buttons.set(children.props['aria-label'],children.props);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Handles,{...props,Html})));};
 const button=()=>buttons.get('Drag start boundary of annotation interval');
 const invoke=async(handler,e)=>act(async()=>button()[handler](e));
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.window={addEventListener:(type,fn)=>{if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener:(type,fn)=>listeners.get(type)?.delete(fn)};
  await root.configure({camera,gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:1000,height:1000,top:0,left:0},frameloop:'never',dpr:1});await render({});
  assert.ok(intervalLeaf);assert.equal(intervalLeaf.props.userId,'user-A');assert.equal(intervalLeaf.props.workspaceId,'A');assert.equal(intervalLeaf.props.isLive,true);assert.equal(intervalLeaf.props.readOnly,false);assert.equal(intervalLeaf.key,JSON.stringify(['user-A','A','interval']));
  await invoke('onPointerDown',event(102.15));await invoke('onPointerMove',event(102.15));await invoke('onPointerUp',event(102.15));assert.equal(updates.length,0,'Click within handle does not jump endpoints');
  await invoke('onPointerDown',event(102));await invoke('onPointerMove',event(110));assert.equal(updates.length,0,'Dragging only previews');await invoke('onPointerUp',event(110));assert.equal(updates.length,1);assert.deepEqual([updates[0].anchor.start,updates[0].anchor.end],[8,10]);
  for(const cancellation of ['onPointerCancel','onLostPointerCapture','blur','biolens-renderer-failed','Escape']){
   await invoke('onPointerDown',event(102));await invoke('onPointerMove',event(104));
   await act(async()=>{if(cancellation.startsWith('on'))button()[cancellation]();else for(const callback of listeners.get(cancellation==='Escape'?'keydown':cancellation)||[])callback({key:'Escape',preventDefault(){},stopPropagation(){}});});
   await invoke('onPointerUp',event(104));assert.equal(updates.length,1,`${cancellation} never commits preview`);
  }
  await render({strand:'-'});await invoke('onPointerDown',event(102));await invoke('onPointerMove',event(104));await invoke('onPointerUp',event(104));assert.equal(updates.length,2);assert.equal(updates[1].anchor.start,4);
  await invoke('onPointerDown',event(102));await invoke('onPointerDown',event(110,{pointerId:2}));await invoke('onLostPointerCapture',event(110,{pointerId:2}));await invoke('onPointerCancel',event(110,{pointerId:2}));await invoke('onPointerMove',event(104));await invoke('onPointerUp',event(104));assert.equal(updates.length,3,'An additional contact cannot replace or cancel the retained gesture');assert.equal(updates[2].anchor.start,4);
  const retained=button();await render({strand:'+'});await render({strand:'-'});
  await act(async()=>retained.onPointerDown(event(102)));assert.equal(target.captured,false,'Retained ABA callback cannot start an obsolete gesture');
  await invoke('onPointerDown',event(102));await invoke('onPointerMove',event(104));
  await act(async()=>{retained.onPointerCancel(event(104));retained.onLostPointerCapture(event(104));await retained.onPointerUp(event(104));});
  assert.equal(target.captured,true,'Old callbacks cannot cancel a new same-pointer owner');
  await invoke('onPointerUp',event(104));assert.equal(updates.length,4,'Current owner still commits exactly once');
  await invoke('onPointerDown',event(102));await invoke('onPointerMove',event(104));
  const oldRelease=button().onPointerUp,beforeCleanup=updates.length;let earlyRelease;
  beforeRetirement=()=>{assert.equal(target.captured,true,'Child layout probe runs before parent retirement');earlyRelease=oldRelease(event(104));};
  await render({strand:'+'});await earlyRelease;assert.equal(updates.length,beforeCleanup,'Old release cannot dispatch before parent layout/passive cleanup');await render({strand:'-'});
  let rejectEarlier,pendingEarlier;await render({onUpdateAnnotation:()=>new Promise((resolve,reject)=>{rejectEarlier=reject;})});
  await invoke('onPointerDown',event(102));await invoke('onPointerMove',event(104));await act(async()=>{pendingEarlier=button().onPointerUp(event(104));});
  await invoke('onPointerDown',event(102));await invoke('onPointerMove',event(105));
  await act(async()=>{rejectEarlier(new Error('Earlier same-source gesture failed'));await pendingEarlier;});assert.equal(errors.length,0,'Earlier request cannot overwrite newer same-source gesture');assert.equal(target.captured,true);await invoke('onPointerCancel',event(105));
  await render({onUpdateAnnotation:async payload=>updates.push(payload)});
  for(const transition of [{workspaceId:'B'},{userId:'user-B'},{isLive:false},{state:{...state,start:101}},{strand:'+'}]){
   let reject,pending;const before={...props};
   await render({onUpdateAnnotation:payload=>{updates.push(payload);return new Promise((resolve,no)=>{reject=no;});}});
   await invoke('onPointerDown',event(102));await invoke('onPointerMove',event(104));
   await act(async()=>{pending=button().onPointerUp(event(104));});
   assert.equal(typeof reject,'function','Held mutation was issued against original annotation');
   await render(transition);await act(async()=>{reject(new Error('Old endpoint request failed'));await pending;});
   assert.equal(errors.length,0,'Old '+Object.keys(transition)[0]+' failure cannot surface in new presentation');
   await render(before);
  }
  await render({onUpdateAnnotation:async()=>{throw new Error('Current endpoint failed');}});
  await invoke('onPointerDown',event(102));await invoke('onPointerMove',event(104));await invoke('onPointerUp',event(104));assert.deepEqual(errors,['Current endpoint failed'],'Current failure remains actionable');
  await render({onUpdateAnnotation:async payload=>updates.push(payload)});const issued=updates.length;
  await invoke('onPointerDown',event(102));await invoke('onPointerMove',event(104));await render({workspaceId:'B'});await invoke('onPointerUp',event(104));assert.equal(updates.length,issued,'A gesture cannot commit into another workspace');
  intervalLeaf=null;await render({workspaceId:'A',selectedFeature:{...state.annotations[0],kind:'genes'}});assert.equal(intervalLeaf,null,'Ordinary source record with same id cannot edit saved annotation');
  intervalLeaf=null;await render({selectedFeature:markAnnotationInspection(state.annotations[0],'B')});assert.equal(intervalLeaf,null,'Wrong workspace marker cannot edit saved annotation');
  intervalLeaf=null;await render({selectedFeature:markAnnotationInspection(state.annotations[0],'A'),isLive:false});assert.equal(intervalLeaf,null,'Historical scene mounts no endpoint draft control');
  intervalLeaf=null;await render({isLive:true,readOnly:true});assert.equal(intervalLeaf,null,'Read-only snapshot mounts no endpoint draft control');
  intervalLeaf=null;await render({readOnly:false,userId:undefined});assert.equal(intervalLeaf,null,'No fabricated user identity for persisted endpoint drafts');
  let rejectUnmount,pendingUnmount;await render({userId:'user-A',onUpdateAnnotation:()=>new Promise((resolve,reject)=>{rejectUnmount=reject;})});
  await invoke('onPointerDown',event(102));await invoke('onPointerMove',event(104));await act(async()=>{pendingUnmount=button().onPointerUp(event(104));});assert.equal(typeof rejectUnmount,'function');
  const unmountButton=button();let unmountProbe=false;childPassiveUnmount=false;
  onChildUnmount=()=>{unmountProbe=true;assert.equal(childPassiveUnmount,false,'Probe executes in layout unmount before passive cleanup');unmountButton.onPointerDown(event(102));assert.equal(target.captured,false,'Layout-unmounted owner cannot reacquire capture');rejectUnmount(new Error('Unmounted endpoint failure'));};
  await act(async()=>root.unmount());unmounted=true;await act(async()=>{await pendingUnmount;});assert.equal(unmountProbe,true);assert.deepEqual(errors,['Current endpoint failed'],'Layout-unmounted pending failure cannot publish');
 }finally{if(!unmounted)await act(async()=>root.unmount());globalThis.window=originalWindow;if(originalAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=originalAct;}
});
