import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useGeneStructureGates} from '../src/use-gene-structure-gates.js';
import {createStagedTranscriptParts} from '../src/staged-transcript-parts.js';
import {sceneScheduler} from './helpers/staged-scene-fixture.js';
const gene=id=>({id,name:id,sourceRecordKey:id,start:0,end:2,details:{transcriptModel:{id,status:'noncoding',exons:[{start:0,end:2}],cdsSegments:[]}}});
async function fixture(run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const clock=sceneScheduler(),models=Array.from({length:257},(_,index)=>gene('G'+index)),input={owner:{},sourceOwner:{},models,sourceModels:models,displayed:[models[0]],min:0,max:3,isCurrent:()=>true},reader=createStagedTranscriptParts({scheduler:clock}),root=createRoot({width:80,height:80});let gateFor,iterations=0;
 // Declared instrumentation: same exact model objects, ordinary iteration
 // output. This is not certification of arbitrary custom iterable producers.
 const offered=[...models];Object.defineProperty(offered,Symbol.iterator,{value:function*(){iterations++;yield*models;}});
 let props={owner:{},models:offered,canInspect:()=>true,membership:null};
 function Probe(value){gateFor=useGeneStructureGates(value);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Probe,props)));};
 try{reader.commit(input);await clock.drain();props.membership=reader.read(input).membership;await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:80,height:80,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({render,reader,input,models,get props(){return props;},get iterations(){return iterations;},get gateFor(){return gateFor;}});}
 finally{await act(async()=>root.unmount());reader.dispose();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}

test('actual prepared gene membership performs no synchronous full catalogue walk and retains neutral gate identity',()=>fixture(async f=>{
 const gate=f.gateFor(f.models[0]);assert.equal(gate.isCurrent(),true);assert.equal(f.iterations,0,'prepared source index must replace the render-time all-model Map walk');const lookup=f.gateFor;
 await f.render({membership:f.reader.read({...f.input}).membership,canInspect:()=>true});assert.equal(f.gateFor,lookup);assert.equal(f.gateFor(f.models[0]),gate);assert.equal(f.iterations,0);
}));

test('actual prepared gene gate preserves local owner ABA and committed permission while denying missing preparation',()=>fixture(async f=>{
 const originalOwner=f.props.owner,gate=f.gateFor(f.models[0]);assert.equal(gate.isCurrent(),true);await f.render({owner:{}});assert.equal(gate.isCurrent(),false);await f.render({owner:originalOwner});assert.equal(gate.isCurrent(),false);const current=f.gateFor(f.models[0]);assert.equal(current.isCurrent(),true);
 let updates=0;const release=current.subscribe(()=>{updates++;});await f.render({canInspect:()=>false});assert.equal(current.isCurrent(),false);assert.ok(updates>0);await f.render({canInspect:()=>true});assert.equal(current.isCurrent(),true);release();await f.render({membership:null});assert.equal(f.gateFor(f.models[0]).isCurrent(),false);assert.equal(f.iterations,0);
}));

test('actual prepared gene gate rechecks source intent after the current inspection predicate reenters',()=>fixture(async f=>{
 let armed=false;await f.render({canInspect:()=>{if(armed)f.reader.commit({...f.input,min:1});return true;}});const gate=f.gateFor(f.models[0]);assert.equal(gate.isCurrent(),true);armed=true;assert.equal(gate.isCurrent(),false);
}));
