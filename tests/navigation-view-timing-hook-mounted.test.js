import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useNavigationViewTiming} from '../src/use-navigation-view-timing.js';
for(const strict of [false,true])test(`actual timing hook owns only committed source incarnations${strict?' under StrictMode':''}`,async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:10,height:10},root=createRoot(canvas);let current;
 const authority={isCurrent:()=>true},intent={token:{},isCurrent:()=>true},source={genome:'custom',chrom:'A',start:0,sequence:'ACGT',reference:'ACGT'},view={center:2,span:12};let props={authority,intent,source};
 function Harness(){current=useNavigationViewTiming(props);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(strict?React.createElement(React.StrictMode,null,React.createElement(Harness)):React.createElement(Harness)));};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render({});const original=current,cap=current.recordView(view,{span:30});assert.ok(cap);assert.equal(current.capture(view),cap);
  await render({source:{...source,view:{center:2,span:12}}});assert.equal(current,original,'view-only receipts preserve the session');assert.equal(current.capture(view),cap);
  await render({source:{...source,chrom:'B'}});assert.equal(cap.isCurrent(),false);assert.equal(original.capture(view),null);assert.equal(original.snapshot().status,'unavailable');await render({source});assert.equal(current.capture(view),null,'source ABA cannot revive accepted old view');assert.equal(current.snapshot().samples.length,0);
  const retained=current;await act(async()=>root.unmount());assert.equal(retained.recordView({span:20},view),undefined);assert.equal(retained.snapshot().status,'unavailable');
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
