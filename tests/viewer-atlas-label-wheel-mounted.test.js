import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useViewerWheel} from '../src/use-viewer-wheel.js';
import {createWheelGestureSession} from '../shared/navigation-wheel.js';

test('actual viewer hook lets atlas label descendants fall back to camera while nested native owners stay native',async()=>{
 const old={raf:globalThis.requestAnimationFrame,caf:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT},frames=new Map();let serial=0;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=fn=>{frames.set(++serial,fn);return serial;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const element=new EventTarget();element.clientWidth=1000;element.clientHeight=800;const owner={},session=createWheelGestureSession(),applied=[];let foreign=false,nested=false;
 const label={tagName:'BUTTON',closest(selector){if(selector==='.atlas-chromosome-label')return this;if(selector.includes('.scene-sequence-lens'))return foreign?{}:null;if(selector.includes('button'))return this;return null;}};
 const span={tagName:'SPAN',closest(selector){if(selector==='.atlas-chromosome-label')return label;if(selector.includes('.scene-sequence-lens'))return foreign?{}:null;if(selector.includes('button'))return nested?{}:label;return null;}};element.contains=node=>node===label||node===span;
 const context={owner,enabled:true,blocked:false,current:()=>true,view:{center:1000,span:2000},level:'genome',preferences:{owner,profile:'mouse',direction:'system',session,current:()=>true},readProjection:()=>null,applyView:next=>applied.push(next)};
 const root=createRoot({width:20,height:20});function Probe(){useViewerWheel({elementRef:{current:element},context});return null;}
 const wheel=time=>{const e=new Event('wheel',{cancelable:true});for(const [key,value]of Object.entries({target:span,deltaX:0,deltaY:-40,deltaMode:0,timeStamp:time}))Object.defineProperty(e,key,{value});e.composedPath=()=>[span,label,element];element.dispatchEvent(e);const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn());return e;};
 try{await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe)));
  assert.equal(wheel(1).defaultPrevented,true);assert.equal(applied.length,1);assert.ok(applied[0].span<2000);
  foreign=true;assert.equal(wheel(300).defaultPrevented,false);assert.equal(applied.length,1,'dialog/menu/input-owner ancestor remains native');foreign=false;nested=true;assert.equal(wheel(600).defaultPrevented,false);assert.equal(applied.length,1,'inner native control remains native');
 }finally{await act(async()=>root.unmount());for(const[key,value]of Object.entries(old)){const name=key==='raf'?'requestAnimationFrame':key==='caf'?'cancelAnimationFrame':'IS_REACT_ACT_ENVIRONMENT';if(value===undefined)delete globalThis[name];else globalThis[name]=value;}}
});
