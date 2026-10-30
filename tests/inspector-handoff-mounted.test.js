import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceSurfaces} from '../src/use-workspace-surfaces.js';
import {actualAppInspectorSetter} from './helpers/actual-app-inspector-setter.js';
async function mounted(layout,run){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root,current;const initialOwner={},props={owner:initialOwner,layout,valid:true},calls=[];
 function Harness(){const [open,setOpen]=useState({automatic:true,inspector:false,collection:true}),surfaces=useWorkspaceSurfaces({owner:props.owner,layout:props.layout,modal:null,isCurrent:()=>props.valid,openStates:open,runLocalPresentation:fn=>fn(),onBlocked:reason=>calls.push(['blocked',reason])});
  const setAutomationOpen=value=>surfaces.change('automatic',value,open.automatic,next=>setOpen(previous=>({...previous,automatic:next}))),setPresentation=patch=>setOpen(previous=>({...previous,inspector:patch.propertiesOpen})),setPropertiesOpen=actualAppInspectorSetter({ordinarySurfaces:surfaces,propertiesOpen:open.inspector,setPresentation,setAutomationOpen,retireSettingsDestination:()=>calls.push(['retire-settings'])});
  useLayoutEffect(()=>{current={open,surfaces,setPropertiesOpen,setAutomationOpen};});return null;
 }
 const render=async changes=>{Object.assign(props,changes);await act(async()=>root.render(React.createElement(Harness)));};
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({get current(){return current;},props,calls,initialOwner,render});}
 finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
for(const layout of ['studio','immersive']){
 test(layout+': actual App setter admits Inspector before hiding only the overlapping Automatic panel',()=>mounted(layout,async f=>{
  let admitted;await act(async()=>{admitted=f.current.setPropertiesOpen(true);});assert.equal(admitted,true);assert.deepEqual(f.current.open,{automatic:false,inspector:true,collection:true});assert.deepEqual(f.calls,[['retire-settings']]);assert.equal(f.current.surfaces.visible('inspector',true),true);
  await act(async()=>f.current.setAutomationOpen(true));const count=f.calls.length;await act(async()=>f.current.setPropertiesOpen(false));assert.deepEqual(f.current.open,{automatic:true,inspector:false,collection:true});assert.equal(f.calls.length,count,'closing Inspector does not close Automatic or retire settings');
  await act(async()=>f.current.setPropertiesOpen(value=>!value));assert.deepEqual(f.current.open,{automatic:false,inspector:true,collection:true});assert.equal(f.calls.length,count+1,'functional open follows original owned next value');
 }));
 test(layout+': denied, retired and same-owner ABA Inspector delegates do not hide panels or retire settings',()=>mounted(layout,async f=>{
  const original=f.current.setPropertiesOpen;f.props.valid=false;let admitted;await act(async()=>{admitted=original(true);});assert.equal(admitted,false);assert.deepEqual(f.current.open,{automatic:true,inspector:false,collection:true});assert.deepEqual(f.calls,[]);f.props.valid=true;
  await f.render({owner:{}});await act(async()=>{admitted=original(true);});assert.equal(admitted,false);assert.deepEqual(f.current.open,{automatic:true,inspector:false,collection:true});assert.deepEqual(f.calls,[]);
  await f.render({owner:f.initialOwner});await act(async()=>{admitted=original(true);});assert.equal(admitted,false);assert.deepEqual(f.current.open,{automatic:true,inspector:false,collection:true});assert.deepEqual(f.calls,[]);
 }));
}
