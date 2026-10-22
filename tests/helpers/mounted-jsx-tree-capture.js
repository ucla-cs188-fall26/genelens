import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {createMountedNativeHost} from './mounted-native-host.js';

// Preserve actual JSX keys/props for boundary assertions while mounting every
// real function child and hook. Only native DOM output is translated.
export function createMountedJsxTreeCapture(){
 const host=createMountedNativeHost(),originals=new WeakMap();let tree;
 const original=value=>Array.isArray(value)?value.map(original):value&&typeof value==='object'?(originals.get(value)||value):value;
 const create=(type,props,...children)=>{const element=host.create(type,props,...children);tree=React.createElement(type,props,...children.map(original));originals.set(element,tree);return element;};
 async function render(Component,props){
  const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root;
  try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Component,props)));return tree;}
  finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
 }
 return {create,render};
}
