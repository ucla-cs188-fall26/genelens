import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {automaticPublicationFixture as fixture} from './helpers/owned-automatic-publication-source-fixture.js';
import {useOwnedAutomaticInputFamily} from '../src/use-owned-automatic-input-family.js';
import {claimOwnedOriginalAutomaticFamily} from '../src/owned-original-automatic-family.js';

async function mounted(f,run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:10,height:10},root=createRoot(canvas);let observed=null;
 function Capture(props){const value=useOwnedAutomaticInputFamily(props);useLayoutEffect(()=>{observed=value;return()=>{observed=null;};},[value]);return null;}
 const render=async props=>{await act(async()=>{root.render(React.createElement(Capture,props));await new Promise(setImmediate);});};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await run({render,read:()=>observed});}
 finally{await act(async()=>{root.unmount();await new Promise(resolve=>setTimeout(resolve,550));});observed=null;globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}

test('actual family prewarm admits from genuine native owner and disables without retaining a current family',()=>fixture(f=>mounted(f,async m=>{
 const owner={};await m.render({scope:f.scope,workspaceId:'A',owner});
 const family=m.read().family;assert.ok(family?.isCurrent());const claim=claimOwnedOriginalAutomaticFamily(family,f.scope,'A');claim.cancel();claim.release();
 await m.render({scope:f.scope,workspaceId:'A',owner,enabled:false});assert.equal(m.read().family,null);assert.equal(family.isCurrent(),false);
})));

test('same-scope task-owner replacement never exposes the old admitted family',()=>fixture(f=>mounted(f,async m=>{
 const A={},B={};await m.render({scope:f.scope,workspaceId:'A',owner:A});const prior=m.read().family;assert.ok(prior);
 await m.render({scope:f.scope,workspaceId:'A',owner:B});assert.equal(prior.isCurrent(),false);assert.notEqual(m.read().family,prior);assert.equal(m.read().owner,B);assert.ok(m.read().family?.isCurrent());
})));

test('unknown copied scope cannot prewarm authority and actual actor retirement revokes a captured family',()=>fixture(f=>mounted(f,async m=>{
 await m.render({scope:{...f.scope},workspaceId:'A',owner:'copy'});assert.equal(m.read().family,null);
 await m.render({scope:f.scope,workspaceId:'A',owner:'actual'});const family=m.read().family;assert.ok(family);f.owner.retire();assert.equal(family.isCurrent(),false);
})));

test('enabled cold family without scope/workspace stays pending without dereferencing null preparation or minting authority',()=>fixture(f=>mounted(f,async m=>{
 const before={...f.governor.diagnostics().used},owner={};await m.render({scope:undefined,workspaceId:'A',owner,enabled:true});assert.equal(m.read().family,null);assert.equal(m.read().scope,undefined);await m.render({scope:undefined,workspaceId:undefined,owner,enabled:true});assert.equal(m.read().family,null);assert.equal(m.read().workspaceId,undefined);assert.deepEqual(f.governor.diagnostics().used,before);
})));