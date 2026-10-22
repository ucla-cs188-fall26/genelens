import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceSurfaces} from '../../src/use-workspace-surfaces.js';
// Real committed presentation owner; no permissive activate/visible mock.
export async function mountOrdinarySurfaceFixture(t){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const owner={},canvas={width:20,height:20},root=createRoot(canvas);let surfaces;
 function Harness(){surfaces=useWorkspaceSurfaces({owner,layout:'studio',modal:null,isCurrent:()=>true,runLocalPresentation:callback=>callback(),onBlocked:()=>{throw Error('Unexpected blocked ordinary surface');},openStates:{}});return null;}
 t.after(async()=>{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;});
 await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));return surfaces;
}
