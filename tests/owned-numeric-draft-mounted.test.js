import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useOwnedNumericDraft} from '../src/use-owned-numeric-draft.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';

async function fixture(run){
  const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  let api,props={value:1.2,owner:{},context:{},readOnly:false,min:0,max:2,label:'Temperature'},root;
  function Probe(){api=useOwnedNumericDraft(props);return null;}
  try{
    await act(async()=>activateWorkspaceFieldActor('numeric-owner'));
    const canvas={width:20,height:20};root=createRoot(canvas);
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
    const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Probe)));};
    await render({onCommit(){assert.fail('Unexpected initial delegate');}});
    await run({get:()=>api,props:()=>props,render,unmount:async()=>{await act(async()=>root.unmount());root=null;},change:raw=>act(async()=>api.onChange({target:{value:raw}})),enter:()=>act(async()=>{const target={};api.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault(){}});})});
  }finally{if(root)await act(async()=>root.unmount());await act(async()=>activateWorkspaceFieldActor(null));if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('owned scalar draft survives equivalent callback rerender and invokes latest committed delegate',()=>fixture(async f=>{
  const old=[],latest=[];await f.render({onCommit:value=>old.push(value)});await f.change('0.735');const runGuard=f.get().canRun;
  await f.render({onCommit:value=>latest.push(value)});assert.equal(f.get().canRun,runGuard,'equivalent callback rerender must not rearm dependent policy ownership');assert.equal(f.get().raw,'0.735');await f.enter();assert.deepEqual(old,[]);assert.deepEqual(latest,[0.735]);
}));
test('owned scalar draft retires on value/context/owner ABA and denies literal retired commit',()=>fixture(async f=>{
  const commits=[],original=f.props().owner;await f.render({onCommit:value=>commits.push(value)});await f.change('0.735');const old=f.get().onKeyDown;
  await f.render({owner:{}});await f.render({owner:original});const target={};await act(async()=>old({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.deepEqual(commits,[]);assert.equal(f.get().raw,'1.2');
  await f.change('0.7');await f.render({value:0.5});assert.equal(f.get().raw,'0.5');await f.change('0.9');await f.render({context:{}});assert.equal(f.get().raw,'0.5');
}));
test('owned scalar readonly and unmount retire literal key/write/run capabilities',()=>fixture(async f=>{
  const commits=[];await f.render({onCommit:value=>commits.push(value)});const old=f.get();await f.render({readOnly:true});
  await act(async()=>old.onChange({target:{value:'0.8'}}));assert.equal(f.get().raw,'1.2');assert.equal(old.canRun(),false);assert.equal(old.canReadCommitted(),false);assert.equal(f.get().canRun(),false);assert.equal(f.get().canReadCommitted(),true);assert.deepEqual(commits,[]);
  const readonly=f.get();await f.unmount();assert.equal(readonly.canRun(),false);assert.equal(readonly.canReadCommitted(),false);await act(async()=>old.onChange({target:{value:'0.9'}}));assert.deepEqual(commits,[]);
}));
for(const [raw,valid] of [['0',true],['2',true],['0.735',true],['1e-7',true],['Infinity',false],['-0.1',false],['2.01',false]])test(`owned scalar preserves original finite [0,2] contract for ${raw}`,()=>fixture(async f=>{
  const commits=[];await f.render({onCommit:value=>commits.push(value)});await f.change(raw);await f.enter();assert.deepEqual(commits,valid?[Number(raw)]:[]);
}));
test('owned scalar immediately refuses retained Run capability after input intent before React commit',()=>fixture(async f=>{
  let allowed;
  await act(async()=>{const retained=f.get();retained.onChange({target:{value:''}});allowed=retained.canRun();});
  assert.equal(allowed,false,'A queued dirty draft must invalidate Run before commit, not only after layout effects');
}));
test('same-value input and synchronous Escape cannot strand the numeric Run gate',()=>fixture(async f=>{
  await f.change('1.2');assert.equal(f.get().canRun(),true);
  await act(async()=>{const retained=f.get(),target={};retained.onChange({target:{value:''}});retained.onKeyDown({key:'Escape',target,currentTarget:target,preventDefault(){}});});
  assert.equal(f.get().raw,'1.2');assert.equal(f.get().canRun(),true);
}));
test('synchronous Enter cannot commit stale presentation before pending text arrives',()=>fixture(async f=>{
  const commits=[];await f.render({onCommit:value=>commits.push(value)});
  await act(async()=>{const retained=f.get(),target={};retained.onChange({target:{value:'0.735'}});retained.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault(){}});});
  assert.deepEqual(commits,[]);await f.enter();assert.deepEqual(commits,[0.735]);
}));
