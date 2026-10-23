import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';

test('training consent names policy creation only; checking it does not run or gate explicit fine-tuning',async()=>{
 const prior={storage:globalThis.localStorage,window:globalThis.window},stored=new Map(),writes=[];
 globalThis.localStorage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)};
 globalThis.window=new EventTarget();
 try{await mountedProviderUI('TrainingPanel.jsx',{userId:'SIMULATED-policy-copy',work:{id:'SIMULATED-policy-copy',state:initialState()},onError:message=>assert.fail(message),onCreate(){}},{api:async(path,body)=>{if(body!==undefined)writes.push(path);return[];},download(){},workspaceJobs:{ensure(){},async refresh(){}},useWorkspaceJobs:()=>({models:[],computations:[]})},async f=>{
  const label=f.find(node=>node.type==='label'&&text(node).includes('Allow creating a training policy for this prepared dataset.'));
  assert.ok(label,'checkbox must distinguish policy creation from direct compute authorization');
  const checkbox=()=>f.find(node=>node.type==='input'&&node.props.type==='checkbox');
  const start=()=>f.find(node=>node.type==='button'&&text(node).replace(/\s+/g,' ').trim()==='Start supervised fine-tuning');
  assert.equal(checkbox().props.checked,false);assert.equal(start().props.disabled,false);
  assert.match(text(f.state.tree),/Checking this box alone does not start training/);
  assert.match(text(f.state.tree),/one-time automatic policy may start after server acceptance and continue after this panel closes/);
  await f.act(async()=>checkbox().props.onChange({target:{checked:true}}));
  assert.equal(checkbox().props.checked,true);assert.equal(start().props.disabled,false);assert.deepEqual(writes,[]);
  const policy=f.find(node=>node.type?.name==='ComputationPolicyControls'&&node.props.action==='training');
  assert.equal(policy.props.consentGranted,true);
  await f.act(async()=>checkbox().props.onChange({target:{checked:false}}));
  assert.equal(start().props.disabled,false);assert.deepEqual(writes,[]);
 });}finally{if(prior.storage===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior.storage;if(prior.window===undefined)delete globalThis.window;else globalThis.window=prior.window;}
});
