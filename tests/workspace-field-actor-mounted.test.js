import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceField,useToolDraftStatus,useWorkspaceToolWriter} from '../src/use-workspace-field.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';

test('actual field hooks rebind without remount on actor activation and retire captured setters',async()=>{
  const previous={act:globalThis.IS_REACT_ACT_ENVIRONMENT,storage:globalThis.localStorage};
  const values=new Map();let root,current,mounts=0;
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  function Consumer(){
    const [value,set]=useWorkspaceField('actor-mounted','alphafold','email','');
    const status=useToolDraftStatus('actor-mounted');
    const write=useWorkspaceToolWriter();
    useLayoutEffect(()=>{mounts++;},[]);
    useLayoutEffect(()=>{current={value,set,status,write};});
    return null;
  }
  try{
    activateWorkspaceFieldActor('mounted-A');
    root=createRoot({width:20,height:20});
    await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
    await act(async()=>root.render(React.createElement(Consumer)));
    await act(async()=>current.set('private-A'));
    const retired=current.set;
    const retiredWrite=current.write;
    await act(async()=>activateWorkspaceFieldActor(null));
    assert.equal(current.value,'');
    await act(async()=>activateWorkspaceFieldActor('mounted-B'));
    assert.equal(current.value,'');
    await act(async()=>retired('late A'));
    await act(async()=>retiredWrite('actor-mounted','alphafold','lookup',{email:'late global A'}));
    assert.equal(current.value,'');
    await act(async()=>current.set('private-B'));
    assert.equal(current.status.state,'saved','status subscriptions rebind too');
    await act(async()=>activateWorkspaceFieldActor('mounted-A'));
    assert.equal(current.value,'private-A');
    assert.equal(current.status.state,'saved','reactivated account retains truthful saved status');
    await act(async()=>retired('late ABA'));
    assert.equal(current.value,'private-A');
    assert.equal(mounts,1,'actor changes do not require test-induced component remount');
  }finally{
    if(root)await act(async()=>root.unmount());
    activateWorkspaceFieldActor(null);
    for(const [key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:previous.act,localStorage:previous.storage})){
      if(value===undefined)delete globalThis[key];else globalThis[key]=value;
    }
  }
});
