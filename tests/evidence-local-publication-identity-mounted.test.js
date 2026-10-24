import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
test('actual custom evidence hook preserves immutable resolved arrays across neutral rerenders and replaces changed sources',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:10,height:10},root=createRoot(canvas),track={id:'SIMULATED',kind:'custom',source:'SIMULATED',assembly:'custom',features:[{id:'one',start:1,end:3}]};let state={genome:'custom',chrom:'x',start:0,sequence:'ACGT',tracks:[track],overlays:{custom:true}},current;
 const acquisition={actorId:'actor',sessionToken:{},isCurrent:()=>true,catalog:[]},view={center:2,span:12};
 function Harness(){current=useEvidenceTracks(state,state,view,true,'workspace',null,acquisition);return null;}
 const render=()=>act(async()=>root.render(React.createElement(Harness)));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render();const before=current;await render();assert.equal(current.tracks,before.tracks);assert.equal(current.contextTracks,before.contextTracks);state={...state,tracks:[{...track,features:[{id:'two',start:2,end:4}]}]};await render();assert.notEqual(current.tracks,before.tracks,'real immutable input replacement still invalidates output');}
 finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
