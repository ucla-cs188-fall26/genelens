import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useReferenceViewport} from '../src/use-reference-viewport.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';

for(const work of [null,{}])for(const dependencyScope of [undefined,null])test(`actual selected-policy viewport renders before workspace and READ admission (${work===null?'null':'empty'},${dependencyScope===null?'null':'undefined'})`,async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),errors=[];
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected');assert.ok(policy.reference.structureReserve,'actual selected-policy reference reserve');
 function Probe(){useReferenceViewport({work,dependencyScope,resources:policy.reference,state:{genome:'custom',chrom:'SIMULATED boot',start:0,sequence:''},view:{center:0,span:72},sceneLevel:'sequence',chromosomes:[],historyIndex:null,tileCache:{current:new Map()},setChromosomeAssembly(){},setChromosomes(){},setMetadataStatus(){},setStream(){},setLoadingTiles(){},fail:error=>errors.push(error)});return null;}
 try{await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe)));assert.deepEqual(errors,[]);}finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
