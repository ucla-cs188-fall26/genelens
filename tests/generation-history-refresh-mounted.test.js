import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';
import {initialState,applyAction} from '../shared/model.js';
import {dispatchComputation} from '../server/computation-policy.js';
import {readGenerationSubmissions} from '../shared/generation-submission.js';

async function mountedRegistry(run,{outcome='completed',monitorFails=false,hold=false}={}){
 const id='refresh-work',userId='refresh-actor',state=applyAction(initialState(),{id:'source',type:'load',payload:{genome:'custom',chrom:'original-A',start:0,sequence:'ACGTACGT'}}),models=[{id:'model',status:'complete',createdAt:1,metrics:{steps:1}}];state.models=models;
 const work={id,state,computationRuns:Array.from({length:31},(_,index)=>({id:'historical-run-'+index,userId,workspaceId:id,action:'generation',provider:'local-generation',status:'completed',createdAt:1}))},values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},calls=[],errors=[],timers=new Map(),tails=new Map();
 let providers=0,failDiscovery=false,releasePost,reachedPost;const postReached=new Promise(resolve=>reachedPost=resolve),postGate=new Promise(resolve=>releasePost=resolve);
 const request=async(path,body)=>{
  calls.push({path,body});
  if(path.endsWith('/models'))return models;if(path.endsWith('/jobs')||path.endsWith('/similarity'))return [];
  if(path.endsWith('/computation-policies')){if(failDiscovery)throw Error('Controlled monitoring read failed');return {policies:[],runs:work.computationRuns.map(({input,output,context,...summary})=>summary)};}
  if(path.endsWith('/generate')){
   const {computation,...input}=body;let result,error;
   try{result=await dispatchComputation({workspace:work,userId,action:'generation',provider:'local-generation',input,authorization:computation,persist:async()=>{},execute:async()=>{providers++;if(outcome==='unknown')throw TypeError('Controlled unknown inference response');return {sequence:'TTAACC',limitations:'Controlled inference, not biological validation.'};}});}catch(caught){error=caught;}
   failDiscovery=monitorFails;reachedPost();if(hold)await postGate;if(error)throw error;return result;
  }
  const record=work.computationRuns.find(item=>path.endsWith('/'+item.id));if(record)return structuredClone(record);throw Error('Unexpected controlled request '+path);
 };
 const service=createWorkspaceJobService({request,schedule:(callback,delay)=>{const token={callback,delay};timers.set(token,token);return token;},unschedule:token=>timers.delete(token)});service.bindActor(userId);await service.refresh(id);
 assert.equal(service.snapshot(id).computations.length,31);assert.equal(timers.size,0,'All-terminal registry is dormant; no automatic polling can discover the new run');
 const previous={storage:globalThis.localStorage,window:globalThis.window,navigator:Object.getOwnPropertyDescriptor(globalThis,'navigator')};
 const locks={request(name,callback){const pending=(tails.get(name)||Promise.resolve()).catch(()=>{}).then(()=>callback({name,mode:'exclusive'}));tails.set(name,pending);return pending.finally(()=>{if(tails.get(name)===pending)tails.delete(name);});}};
 globalThis.localStorage=storage;globalThis.window=new EventTarget();Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks}});
 const subscribe=listener=>service.subscribe(id,listener),snapshot=()=>service.snapshot(id);
 try{await mountedProviderUI('TrainingPanel.jsx',{userId,work,onError:message=>errors.push(message),onCreate(){assert.fail('Refresh must not apply/create DNA');}},{api:request,download(){},workspaceJobs:service,useWorkspaceJobs:()=>React.useSyncExternalStore(subscribe,snapshot)},async mounted=>{
  await mounted.act(async()=>mounted.find(node=>node.type==='button'&&text(node).trim()==='Generate').props.onClick());
  await mounted.act(async()=>mounted.find(node=>node.type==='textarea'&&node.props['aria-label']==='Desired function').props.onChange({target:{value:'New immutable generation objective'}}));
  await run({...mounted,service,work,storage,calls,errors,timers,postReached,releasePost,providers:()=>providers,id,userId});
 });}
 finally{releasePost();service.dispose();await Promise.allSettled([...tails.values()]);if(previous.storage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous.storage;if(previous.window===undefined)delete globalThis.window;else globalThis.window=previous.window;if(previous.navigator)Object.defineProperty(globalThis,'navigator',previous.navigator);else delete globalThis.navigator;}
}
const generate=f=>{
 const button=f.find(node=>node.type==='button'&&text(node).replace(/\s+/g,' ').trim()==='Generate DNA');
 assert.ok(button,'Actual mounted Generate DNA control must be present');assert.equal(button.props.disabled,false,'Exercise only the enabled production control');return button;
};
test('actual generation callback discovers dormant31->32 history after acknowledgement and unknown dispatch without manual refresh',async()=>{
 for(const outcome of ['completed','unknown'])await mountedRegistry(async f=>{
  const before=f.calls.filter(call=>call.path.endsWith('/computation-policies')).length;
  await f.act(async()=>generate(f).props.onClick());
  assert.equal(f.providers(),1);assert.equal(f.service.snapshot(f.id).computations.length,32);assert.equal(f.service.snapshot(f.id).computations.at(-1).status,outcome);assert.equal(f.calls.filter(call=>call.path.endsWith('/computation-policies')).length,before+1);
  const original=readGenerationSubmissions({userId:f.userId,workspaceId:f.id},f.storage)[0];assert.equal(original.status,outcome==='completed'?'acknowledged':'dispatched');assert.equal(f.work.state.sequence,'ACGTACGT');
  if(outcome==='completed'){assert.ok(f.find(node=>node.type==='pre'&&node.props.className==='sequence-result'));assert.deepEqual(f.errors,[]);}else assert.ok(f.errors.some(message=>message.includes('Controlled unknown')));
 },{outcome});
});
test('monitor failure stays separate from successful immutable generation; explicitly paused registry is not resumed',async()=>{
 await mountedRegistry(async f=>{
  await f.act(async()=>generate(f).props.onClick());assert.equal(f.providers(),1);assert.equal(readGenerationSubmissions({userId:f.userId,workspaceId:f.id},f.storage)[0].status,'acknowledged');
  assert.equal(text(f.find(node=>node.type==='pre'&&node.props.className==='sequence-result')),'TTAACC');assert.ok(text(f.find(node=>node.props['aria-label']==='Generation history monitoring')).includes('Controlled monitoring read failed'));assert.deepEqual(f.errors,[]);
 },{monitorFails:true});
 await mountedRegistry(async f=>{
  f.service.stop(f.id);const before=f.calls.filter(call=>call.path.endsWith('/computation-policies')).length;await f.act(async()=>generate(f).props.onClick());assert.equal(f.calls.filter(call=>call.path.endsWith('/computation-policies')).length,before);assert.equal(f.service.snapshot(f.id).monitoringPaused,true);assert.equal(f.providers(),1);
 });
});
test('late changed input still discovers same-owner original job but actor/replay retirement never refreshes old scope or publishes its result',async()=>{
 for(const change of ['input','actor','replay'])await mountedRegistry(async f=>{
  let pending;await f.act(async()=>{pending=generate(f).props.onClick();await f.postReached;});const before=f.calls.filter(call=>call.path.endsWith('/computation-policies')).length;
  if(change==='input')await f.act(async()=>f.find(node=>node.type==='textarea'&&node.props['aria-label']==='Desired function').props.onChange({target:{value:'Newer unsent objective'}}));
  else if(change==='actor'){f.service.bindActor('other-actor');await f.render({userId:'other-actor'});}
  else{f.service.suspend();await f.render({readOnly:true,replaySnapshot:{key:'original-history'}});}
  f.releasePost();await f.act(async()=>pending);
  assert.equal(f.providers(),1);assert.equal(f.find(node=>node.type==='pre'&&node.props.className==='sequence-result'),undefined);assert.deepEqual(f.errors,[]);
  assert.equal(f.calls.filter(call=>call.path.endsWith('/computation-policies')).length,before+(change==='input'?1:0));
  if(change==='input'){assert.equal(f.service.snapshot(f.id).computations.length,32);assert.equal(f.find(node=>node.type==='textarea'&&node.props['aria-label']==='Desired function').props.value,'Newer unsent objective');}
 },{hold:true});
});
