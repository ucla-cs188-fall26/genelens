import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {createEditDescriptor,withEditStatus} from '../shared/edit-operation-descriptor.js';

test('committed feedback owner preserves explanation, rejects older ACK and retires literal readers across actor/source ABA',async()=>{
 const {useEditFeedback}=await import('../src/use-edit-feedback.js');
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const state={genome:'custom',chrom:'x',start:0,source:'SIMULATED',sequence:'AAAA'},workspace={id:'work',state,revision:1};let owner={},context={workspaceId:'work',userId:'actor',isLive:true,canEdit:true,workspace},captured;
 const descriptor=id=>createEditDescriptor({operationId:id,actorId:'actor',workspaceId:'work',source:{genome:'custom',chrom:'x',start:0,source:'SIMULATED',sourceVersion:null},baseline:{acknowledgedRevision:1,sequenceRevision:'source'},beforeSequence:'AAAA',splice:{start:2,end:3,sequence:'T'},strand:'+',draftGeneration:1,mapping:null});
 function View(){captured=useEditFeedback({owner,readContext:()=>context});return null;}
 const root=createRoot({width:20,height:20}),render=()=>act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(View))));
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  const old=captured;await act(async()=>{captured.publish(descriptor('first'));});assert.equal(captured.descriptor.operationId,'first');
  await act(async()=>captured.publish(descriptor('second')));await act(async()=>old.publish(withEditStatus(descriptor('first'),'outcome-unconfirmed')));assert.equal(captured.descriptor.operationId,'second','late older ACK/status cannot overwrite newer transaction');
  await act(async()=>old.dismiss('first'));assert.equal(captured.descriptor.operationId,'second','literal stale dismiss cannot dismiss newer explanation');
  assert.equal(captured.readEvidence({workspaceId:'work',userId:'actor'}),workspace);context=null;assert.equal(old.readEvidence({workspaceId:'work',userId:'actor'}),null);assert.equal(old.publish(descriptor('retired')),false);
  owner={};context={workspaceId:'work',userId:'actor',isLive:true,canEdit:true,workspace};await render();assert.equal(captured.descriptor,null);assert.equal(old.publish(descriptor('ABA')),false);assert.equal(old.readEvidence({workspaceId:'work',userId:'actor'}),null);
  const current=captured;await act(async()=>root.unmount());assert.equal(current.publish(descriptor('unmounted')),false);assert.equal(current.readEvidence({workspaceId:'work',userId:'actor'}),null);
 }finally{try{await act(async()=>root.unmount());}catch{}globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
