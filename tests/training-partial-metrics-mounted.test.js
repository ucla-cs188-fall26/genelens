import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';

test('actual TrainingPanel partial/legacy metrics remain usable and show unavailable rather than fabricated zero',async()=>{
 const previous={storage:globalThis.localStorage,window:globalThis.window},entries=new Map();
 globalThis.localStorage={getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value),removeItem:key=>entries.delete(key)};globalThis.window=new EventTarget();
 let models=[{id:'partial-adapter',status:'complete',createdAt:1,metrics:{steps:1},step:1,steps:2}],errors=[];
 try{
  await mountedProviderUI('TrainingPanel.jsx',{userId:'partial-metrics-actor',work:{id:'partial-metrics-work',state:initialState()},onError:message=>errors.push(message),onCreate(){}},{api:async()=>[],download(){},workspaceJobs:{ensure(){},async refresh(){}},useWorkspaceJobs:()=>({models,computations:[]})},async f=>{
   const body=()=>text(f.state.tree).replace(/\s+/g,' ').trim();
   assert.match(body(),/Unavailable TRAINABLE PARAMETERS/);assert.match(body(),/Held-out loss Unavailable/);assert.match(body(),/perplexity Unavailable/);assert.match(body(),/Training loss curve unavailable/);assert.match(body(),/Step 1 \/ 2 · loss Unavailable/);
   assert.ok(f.find(node=>node.type==='button'&&text(node).trim()==='Generate DNA'),'A partial metrics snapshot must not crash the generation workflow');
   for(const metrics of [{trainableParameters:null,trainLoss:NaN,validationLoss:undefined,validationPerplexity:Infinity,validationPairs:'0',losses:'not-array'},{trainableParameters:-1,trainLoss:null,validationLoss:null,losses:[1,NaN,0]},{steps:1,losses:Array(10001).fill(1)}]){
    models=[{...models[0],metrics}];await f.render({});assert.match(body(),/Training loss curve unavailable/);assert.doesNotMatch(body(),/NaN|Infinity/);assert.equal(f.all(node=>node.type==='svg'&&node.props['aria-label']==='Training loss curve').length,0);
   }
   models=[{...models[0],loss:0,metrics:{steps:1,trainableParameters:0,trainLoss:0,validationLoss:0,validationPerplexity:1,validationPairs:0,losses:[1,0]}}];await f.render({});
   assert.match(body(),/0 TRAINABLE PARAMETERS/);assert.match(body(),/Held-out loss 0.0000/);assert.match(body(),/perplexity 1.00/);assert.match(body(),/0 pairs/);
   const line=f.find(node=>node.type==='polyline');assert.equal(line.props.points,'10,10 350,80');assert.deepEqual(errors,[]);
  });
 }finally{if(previous.storage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous.storage;if(previous.window===undefined)delete globalThis.window;else globalThis.window=previous.window;}
});
