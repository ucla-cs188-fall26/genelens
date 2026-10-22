import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEditFeedback} from '../src/use-edit-feedback.js';
import {createEditDescriptor,withEditStatus} from '../shared/edit-operation-descriptor.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {undoSource} from '../shared/retained-undo.js';
import {acceptEditorDraft,editorDraftOrigin} from '../shared/accept-editor-draft.js';

async function fixture(run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const state={genome:'custom',chrom:'x',start:0,sequence:'AAAA',source:'SIMULATED'};
 const workspace={id:'work',state,revision:1};
 let owner={},context={workspaceId:'work',userId:'actor',workspace,isLive:true,canEdit:true};
 let current,accepted=null,delegateCalls=0,invalidations=0,allow=true;
 const originalAccept=draft=>{
  delegateCalls++;
  if(!allow)return false;
  return acceptEditorDraft({origin:editorDraftOrigin(workspace),committed:{origin:editorDraftOrigin(workspace),historyIndex:null},currentWork:workspace,draft,
   publisher:{invalidateDraft(){invalidations++;}},setDraft:value=>{accepted=value;}});
 };
 function View(){current=useEditFeedback({owner,readContext:()=>context,acceptDraft:originalAccept});return null;}
 const root=createRoot({width:20,height:20});
 const render=()=>act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(View))));
 const pair=(id='edit')=>{
  const descriptor=createEditDescriptor({operationId:id,actorId:'actor',workspaceId:'work',source:undoSource(state),baseline:{acknowledgedRevision:1,sequenceRevision:sequenceRevision(state).id},beforeSequence:'AAAA',splice:{start:1,end:2,sequence:'T'},strand:'+',draftGeneration:1});
  return {descriptor,draft:{owner:'work',genome:'custom',chrom:'x',start:0,sequence:'ATAA',operationId:id,editDescriptor:descriptor}};
 };
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  await run({get current(){return current;},get accepted(){return accepted;},get delegateCalls(){return delegateCalls;},get invalidations(){return invalidations;},workspace,state,pair,render,
   changeOwner:()=>{owner={};},setContext:value=>{context=value;},context:()=>context,setAllow:value=>{allow=value;},unmount:()=>act(async()=>root.unmount())});
 }finally{try{await act(async()=>root.unmount());}catch{}globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}

test('actual feedback hook pairs only both accepted halves while preserving original draft invalidation',async()=>fixture(async f=>{
 assert.equal(f.current.intendedEdit,null);
 const {descriptor,draft}=f.pair();
 await act(async()=>assert.equal(f.current.publish(descriptor),true));
 assert.equal(f.current.intendedEdit,null,'descriptor alone is not a draft');
 await act(async()=>assert.equal(f.current.acceptDraft(draft),true));
 assert.equal(f.accepted,draft);assert.equal(f.invalidations,1);
 assert.equal(f.current.intendedEdit.descriptor,descriptor);assert.equal(f.current.intendedEdit.draft,draft);
 assert.deepEqual(f.current.intendedEdit.context,{workspaceId:'work',actorId:'actor',verified:true,historyIndex:null,source:undoSource(f.state)});
 const newer=f.pair('newer');await act(async()=>f.current.publish(newer.descriptor));
 assert.equal(f.current.intendedEdit,null,'new explanation cannot borrow old draft');
 await act(async()=>f.current.acceptDraft(newer.draft));
 await act(async()=>f.current.publish(withEditStatus(descriptor,'outcome-unconfirmed')));
 assert.equal(f.current.intendedEdit.draft,newer.draft);
}));

test('missing or mismatched feedback never weakens separate original acceptance semantics',async()=>fixture(async f=>{
 const {descriptor,draft}=f.pair();
 await act(async()=>assert.equal(f.current.acceptDraft(draft),true));
 assert.equal(f.accepted,draft);assert.equal(f.current.intendedEdit,null);
 await act(async()=>f.current.publish(descriptor));
 assert.equal(f.current.intendedEdit,null,'publishing later does not retroactively bless unpaired draft');
 const mismatched={...draft,operationId:'different'};
 await act(async()=>assert.equal(f.current.acceptDraft(mismatched),true));
 assert.equal(f.accepted,mismatched);assert.equal(f.current.intendedEdit,null);
 const changedBody={...draft,editDescriptor:{...descriptor,inserted:'G'}};
 await act(async()=>assert.equal(f.current.acceptDraft(changedBody),true));
 assert.equal(f.accepted,changedBody);assert.equal(f.current.intendedEdit,null,'same operation ID cannot bless changed descriptor body');
 f.setAllow(false);await act(async()=>assert.equal(f.current.acceptDraft(draft),false));
 assert.equal(f.current.intendedEdit,null,'failed original admission cannot create pair');
}));

test('explicit dismissal and ACK draft cleanup do not resurrect preview or erase saved explanation',async()=>fixture(async f=>{
 const {descriptor,draft}=f.pair();
 await act(async()=>{f.current.publish(descriptor);f.current.acceptDraft(draft);});
 await act(async()=>f.current.dismiss(descriptor.operationId));assert.equal(f.current.intendedEdit,null);
 await act(async()=>assert.equal(f.current.publish(withEditStatus(descriptor,'outcome-unconfirmed')),false));
 assert.equal(f.current.intendedEdit,null);
 const next=f.pair('next');await act(async()=>{f.current.publish(next.descriptor);f.current.acceptDraft(next.draft);});
 const saved={...next.descriptor,persistence:{state:'saved',revision:2}};
 await act(async()=>f.current.publish(saved));
 assert.equal(f.current.intendedEdit.descriptor,saved);
 await act(async()=>f.current.acceptDraft(null));
 assert.equal(f.accepted,null);assert.equal(f.current.intendedEdit,null);assert.equal(f.current.descriptor,saved);
}));

test('literal draft callbacks retire across repeated opaque-owner ABA and unmount',async()=>fixture(async f=>{
 const first=f.pair();await act(async()=>{f.current.publish(first.descriptor);f.current.acceptDraft(first.draft);});
 for(const reason of ['opaque retirement1','opaque retirement2','opaque retirement3','opaque retirement4']){
  const old=f.current,prior=f.context();
  f.setContext(null);f.changeOwner();await f.render();
  assert.equal(f.current.intendedEdit,null,reason);
  const calls=f.delegateCalls;
  assert.equal(old.acceptDraft(first.draft),false);assert.equal(old.acceptDraft(null),false);
  assert.equal(f.delegateCalls,calls,'retired callback must not invoke acceptance delegate');
  f.setContext(prior);f.changeOwner();await f.render();
  assert.equal(old.acceptDraft(first.draft),false);assert.equal(f.current.intendedEdit,null,'equal IDs do not restore opaque owner');
  const next=f.pair();await act(async()=>{f.current.publish(next.descriptor);f.current.acceptDraft(next.draft);});
  assert.ok(f.current.intendedEdit);
 }
 const old=f.current,calls=f.delegateCalls;await f.unmount();
 assert.equal(old.acceptDraft(first.draft),false);assert.equal(f.delegateCalls,calls);
}));

test('unavailable current context and changed source revoke pair without promoting serialized identity',async()=>fixture(async f=>{
 const pair=f.pair();await act(async()=>{f.current.publish(pair.descriptor);f.current.acceptDraft(pair.draft);});
 const prior=f.context();
 for(const context of [{...prior,isLive:false},{...prior,canEdit:false},{...prior,userId:'other-actor'},null,
  {...prior,workspace:{...f.workspace,state:{...f.state,chrom:'other'}}}]){
  f.setContext(context);await f.render();assert.equal(f.current.intendedEdit,null);
  const calls=f.delegateCalls;
  assert.equal(f.current.acceptDraft(pair.draft),false);
  assert.equal(f.delegateCalls,calls,'unavailable or changed-source context cannot invoke original acceptance');
 }
}));
