import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceCommands} from '../src/use-workspace-commands.js';

test('committed command adapter shares current handlers and retires permission, account ABA and unmount callbacks',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas);let current,live=true;
 const calls=[],reasons=[],sessionToken={};let props={actorId:'A',workspaceId:'workspace',verified:true,sessionToken,context:{canEdit:true},isCurrent:()=>live,onUnavailable:reason=>reasons.push(reason),handlers:{'edit.dna':({args})=>calls.push(args),'view.frame':()=>calls.push('frame')}};
 function Host(input){const commands=useWorkspaceCommands(input);useLayoutEffect(()=>{current=commands;});return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Host,props)));};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  const initial=current.invoke,initialReader=current.readCommand;assert.equal(current.resolve('edit.dna').enabled,true);assert.equal(initialReader('edit.dna').enabled,true);assert.equal(initial('edit.dna','argument').executed,true);assert.deepEqual(calls,[['argument']]);
  await render({context:{canEdit:false,readOnly:true}});assert.equal(current.resolve('edit.dna').enabled,false);assert.equal(initialReader('edit.dna').enabled,false);assert.equal(initial('edit.dna').executed,false);assert.equal(initial('view.frame').executed,true);
  await render({handlers:{'view.frame':()=>calls.push('latest')}});initial('view.frame');assert.equal(calls.at(-1),'latest');
  live=false;assert.equal(current.readCommand('view.frame').enabled,false);assert.equal(current.invoke('view.frame').executed,false,'synchronous retirement precedes React commit');live=true;
  await render({actorId:'B'});assert.equal(initial('view.frame').executed,false);
  await render({actorId:'A'});assert.equal(initialReader('view.frame').enabled,false);assert.equal(initial('view.frame').executed,false,'ABA never revives old invoker');
  await render({verified:false});assert.equal(current.resolve('view.frame').enabled,false,'unverified render never advertises an enabled command');assert.equal(current.readCommand('view.frame').enabled,false);await render({verified:true});
  const liveCallback=current.invoke;await act(async()=>root.unmount());assert.equal(liveCallback('view.frame').executed,false);assert.ok(reasons.length>=3);
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
