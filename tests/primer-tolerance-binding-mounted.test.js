import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {useAnalysisBinding} from '../src/use-analysis-binding.js';
import {primerCandidates} from '../server/optimization.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

let serial=0;
async function fixture(run){
 const old={fetch:globalThis.fetch,storage:globalThis.localStorage,act:globalThis.IS_REACT_ACT_ENVIRONMENT},storage=new Map(),requests=[];
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
 const actor=createVerifiedToolActor('primer-tolerance-actor'),workspaceId='primer-tolerance-'+(++serial);
 let seed=123456789;const sequence=Array.from({length:300},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return 'ACGT'[seed>>>30];}).join('');
 const state={sequence,start:100,chrom:'SIMULATED-primer',genome:'custom',source:'SIMULATED',sequenceRevision:{id:'primer-source'}};
 const initial={length:12,step:5,ampliconMin:30,ampliconMax:90,tmMin:0,tmMax:200,gcMin:0,gcMax:1,tmTolerance:3,advanced:{retain:['original']}};
 globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/primers','no optimize/Run/Apply/provider request');const body=JSON.parse(options.body);requests.push(body);return {ok:true,json:async()=>primerCandidates(body)};};
 let current;
 function Probe({selection}){const [input,setInput]=useState(JSON.stringify(initial));const binding=useAnalysisBinding({workspaceId,kind:'primer',state,selection,input,setInput});current={text:input,input:JSON.parse(input),binding};return null;}
 const canvas={width:20,height:20},root=createRoot(canvas);const render=selection=>act(async()=>root.render(React.createElement(Probe,{selection})));
 await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 try{await render({start:50,end:60});await run({get current(){return current;},requests,render});}
 finally{await act(async()=>root.unmount());actor.retire();for(const [key,value]of Object.entries({fetch:old.fetch,localStorage:old.storage,IS_REACT_ACT_ENVIRONMENT:old.act})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}
test('actual primer binding reprepares linked candidates when consumed tmTolerance changes',()=>fixture(async f=>{
 assert.equal(f.requests.length,1);const next={...f.current.input,tmTolerance:100};
 await act(async()=>f.current.binding.edit(JSON.stringify(next)));
 assert.equal(f.requests.length,2);assert.equal(f.requests[1].tmTolerance,100);assert.deepEqual(f.current.input.advanced,{retain:['original']});
 assert.deepEqual(f.current.input.candidates,primerCandidates(f.requests[1]));
}));
test('tolerance changes never overwrite imported or individually pinned primer context fields',async()=>{
 for(const pin of ['imported','candidates','targets','sequence'])await fixture(async f=>{
  const supplied={...f.current.input,...(pin==='candidates'?{candidates:[{id:'manual',forward:'AAAA',reverse:'TTTT',targets:['manual']}]}:pin==='targets'?{targets:['manual']}:pin==='sequence'?{sequence:'MANUAL'}:{advanced:{imported:'exact'}})};
  await act(async()=>f.current.binding.edit(JSON.stringify(supplied),pin==='imported'));
  const calls=f.requests.length;await act(async()=>f.current.binding.edit(JSON.stringify({...f.current.input,tmTolerance:100})));
  await f.render({start:80,end:90});assert.equal(f.requests.length,calls);
  for(const field of ['candidates','targets','sequence'])assert.deepEqual(f.current.input[field],supplied[field]);
 });
});
