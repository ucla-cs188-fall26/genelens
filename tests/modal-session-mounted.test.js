import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useModalSession} from '../src/use-modal-session.js';
test('canonical React modal setter preserves functional updates and invalidates before commit/owner transitions/unmount',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas);let current,props={userId:'u',workspaceId:'w'};
 function Harness({userId,workspaceId}){const [modal,setModal,capture,isCurrent,invalidateOwner]=useModalSession(userId,workspaceId);current={modal,setModal,capture,isCurrent,invalidateOwner};return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness,props)));};
 let unmounted=false;
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  const setter=current.setModal;await act(async()=>current.setModal('rename'));const original=current.capture();
  await act(async()=>{current.setModal('features');assert.equal(current.isCurrent(original),false,'Intent must invalidate before React commits');});
  assert.equal(current.modal,'features');assert.equal(current.setModal,setter);
  await act(async()=>{current.setModal(previous=>previous==='features'?'rename':null);});assert.equal(current.modal,'rename');assert.equal(current.isCurrent(original),false);
  const reopened=current.capture();await act(async()=>{current.setModal('rename');assert.equal(current.isCurrent(reopened),false);});
  const ownerToken=current.capture();current.invalidateOwner('u','other');assert.equal(current.isCurrent(ownerToken),false);await render({workspaceId:'other'});
  const accountToken=current.capture();current.invalidateOwner('other-account','other');assert.equal(current.isCurrent(accountToken),false);await render({userId:'other-account'});
  const final=current.capture(),isCurrent=current.isCurrent;await act(async()=>root.unmount());unmounted=true;assert.equal(isCurrent(final),false);
 }finally{if(!unmounted)await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
