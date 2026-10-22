import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {useProfileSettingsCatalog} from '../src/use-profile-settings-catalog.js';
import {loadJasparVertebrates} from '../shared/jaspar-library.js';
import {resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';
import {profileSettingsId} from '../shared/profile-settings.js';
const library=await loadJasparVertebrates(),id=profileSettingsId(library.sha256,library.motifs[75].id);

test('actual parent/child claim is current on first commit, retires on owner ABA/unmount and cannot release newer catalog',async()=>{
 const oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root,current,release,props={owner:{},valid:true,status:'ready'};
 function Publisher({channel}){useLayoutEffect(()=>{release=channel.claim({status:props.status,library});return release;},[channel,props.status]);return null;}
 function View(){const value=useProfileSettingsCatalog({owner:props.owner,isCurrent:()=>props.valid});useLayoutEffect(()=>{current=value;});return React.createElement(Publisher,{channel:value.channel});}
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(View)));},resolve=()=>resolveWorkspaceCommand(id,{profileSettingsCatalog:current.catalog},{});await render({});assert.equal(current.catalog.library,library);assert.equal(current.catalog.isCurrent(),true);assert.ok(resolve());const first=current.catalog,oldChannel=current.channel,firstRelease=release,owner=props.owner;
  await render({status:'pending'});assert.equal(first.isCurrent(),false);assert.equal(current.catalog.library,null);assert.equal(resolve(),null);const pendingRelease=release;await render({status:'ready'});firstRelease();pendingRelease();assert.ok(resolve(),'retired releases cannot clear new ready publication');
  await render({valid:false});assert.equal(resolve(),null);await render({valid:true,owner:{}});assert.ok(resolve());assert.equal(first.isCurrent(),false);assert.equal(oldChannel.claim({status:'ready',library}) instanceof Function,true);await render({owner});assert.ok(resolve());assert.equal(first.isCurrent(),false,'owner ABA cannot restore old claim');
  const last=current.catalog;await act(async()=>{oldChannel.claim({status:'failed',library:null});});assert.equal(current.catalog,last,'captured old publisher cannot borrow returned owner lifetime');assert.ok(resolve());await act(async()=>root.unmount());root=null;assert.equal(last.isCurrent(),false);
 }finally{if(root)await act(async()=>root.unmount());if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});
