import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,useThree} from '@react-three/fiber';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
test('actual base timing Fiber component follows only committed model/measurement and restores original renderer callback',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const Component=(await import(await actualJsxCompiler()(new URL('../src/NavigationBaseTiming.jsx',import.meta.url)))).default;
 const canvas={width:20,height:20,dataset:{interactionReady:'true'},getBoundingClientRect:()=>({left:0,top:0,width:20,height:20}),ownerDocument:{elementFromPoint:()=>canvas}},root=createRoot(canvas),events=[];let state;
 function State(){state=useThree();return null;}
 const props={points:[{coord:.5,base:'N',isCurrent:()=>true}],detailed:true,letters:{current:{visible:true,count:2}},pickTargets:{current:{visible:true,count:2,raycast(){},userData:{genomicTarget:'sequence',readyBases:[true]}}},bonds:{current:null}};
 const measure=name=>({isCurrent:()=>true,mark:stage=>{events.push(name+':'+stage);return true;}}),first=measure('first'),second=measure('second');
 const render=(measurement,patch={})=>act(async()=>root.render(React.createElement(React.Fragment,null,React.createElement(Component,{...props,...patch,measurement}),React.createElement(State))));
 try{
  await root.configure({gl:{domElement:canvas,render(scene,camera){scene.onAfterRender(this,scene,camera);},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render(first);state.advance(1,false);assert.deepEqual(events,['first:exact-bases','first:base-picking-ready']);events.length=0;
  await render(second,{points:[{coord:.5,base:null}]});state.advance(2,false);assert.deepEqual(events,[]);
  await render(second);state.advance(3,false);assert.deepEqual(events,['second:exact-bases','second:base-picking-ready']);events.length=0;
  await render(null);state.advance(4,false);assert.deepEqual(events,[]);
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
