import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEditFeedback} from '../src/use-edit-feedback.js';
import {createWorkspaceDraftCommands} from '../src/workspace-editor-controller.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {initialState,applyAction} from '../shared/model.js';
import {createEditDescriptor} from '../shared/edit-operation-descriptor.js';

async function fixture(run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const initial=initialState(),load={id:'load-A',userId:'actor',type:'load',revision:1,payload:{genome:'custom',chrom:'local',source:'SIMULATED',start:1000,sequence:'AACCGGTTAACC'}},state=applyAction(initial,load),work={id:'A',owner:'actor',roles:{actor:'owner'},initial,state,revision:1,events:[load]},workRef={current:work},intent=createSelectionIntent(),scope={},owner={},issued=[],drafts=[],failures=[];let feedback,onSaving=()=>{};
 let editable=true,feedbackOwner=owner;
 const context=()=>({workspaceId:'A',userId:'actor',workspace:workRef.current,isLive:true,canEdit:editable});
 function Probe(){feedback=useEditFeedback({owner:feedbackOwner,readContext:context,acceptDraft:draft=>{drafts.push(draft);return true;}});return null;}
 const root=createRoot({width:20,height:20});
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe)));
  const commands=createWorkspaceDraftCommands({state,work,user:{id:'actor'},workRef,recoveryRetry:{current:null},range:{start:0,end:1},editSequence:'T',strand:'+',selectionIntent:intent,exactSelectionScope:scope,readEditEvidence:feedback.readEvidence,onEditorDraft:feedback.acceptDraft,onEditNotIssued:descriptor=>feedback.markNotIssued(descriptor),onEditFeedback:descriptor=>{feedback.publish(descriptor);if(descriptor.persistence.state==='saving')onSaving(descriptor);},action:async(type,payload,allowHistorical,generation,id)=>{issued.push({type,payload,id});const current=workRef.current,event={id,type,payload,userId:'actor',revision:current.revision+1};workRef.current={...current,state:applyAction(current.state,event),events:[...current.events,event],revision:event.revision};return event;},setNotice:()=>{},fail:message=>failures.push(message)});
  await run({commands,intent,scope,issued,drafts,failures,workRef,owner,get feedback(){return feedback;},setOwner:async value=>{feedbackOwner=value;await act(async()=>root.render(React.createElement(Probe)));},setEditable:value=>editable=value,setSaving:value=>onSaving=value});
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}

test('actual advanced producer plus hook never leaves Saving after final publication retires an unissued target',()=>fixture(async f=>{
 f.setSaving(()=>f.intent.beginSelection(f.scope,'contiguous','new-target'));
 await act(async()=>f.commands.applyEdit('replace'));assert.equal(f.issued.length,0);assert.equal(f.failures.length,1);assert.equal(f.drafts.length,1);assert.equal(f.workRef.current.state.sequence,'AACCGGTTAACC');
 assert.equal(f.feedback.descriptor.persistence.state,'local-change','a definitively unissued operation cannot keep announcing Saving');
 assert.equal(f.feedback.descriptor.operationId,f.drafts[0].operationId);assert.equal(f.drafts[0].sequence,'TACCGGTTAACC','original accepted draft is retained, not erased');
}));

test('unissued cleanup cannot overwrite a newer actual-hook explanation published at the callback boundary',()=>fixture(async f=>{
 let newer;f.setSaving(descriptor=>{
  newer=createEditDescriptor({operationId:'newer-local',actorId:'actor',workspaceId:'A',source:descriptor.source,baseline:descriptor.baseline,beforeSequence:f.workRef.current.state.sequence,splice:{start:2,end:3,sequence:'G'},strand:'+',draftGeneration:2});
  f.feedback.publish(newer);f.intent.beginSelection(f.scope,'contiguous','new-target');
 });
 await act(async()=>f.commands.applyEdit('replace'));assert.equal(f.issued.length,0);assert.equal(f.feedback.descriptor,newer);assert.equal(f.drafts.length,1);
}));

test('current actual producer ACK still proves Saved through the original hook and exact canonical event',()=>fixture(async f=>{
 await act(async()=>f.commands.applyEdit('replace'));assert.equal(f.issued.length,1);assert.equal(f.feedback.descriptor.persistence.state,'saved');assert.equal(f.feedback.descriptor.persistence.revision,2);assert.equal(f.workRef.current.state.sequence,'TACCGGTTAACC');assert.equal(f.feedback.markNotIssued(f.drafts[0].editDescriptor),false);
}));

test('exact captured hook cleanup demotes only its original Saving and preserves paired draft even after eligibility revocation',()=>fixture(async f=>{
 let cleaned=false;f.setSaving(()=>{f.intent.beginSelection(f.scope,'contiguous','retired-before-issue');f.setEditable(false);cleaned=f.feedback.markNotIssued(f.drafts[0].editDescriptor);});
 await act(async()=>f.commands.applyEdit('replace'));assert.equal(cleaned,true);assert.equal(f.issued.length,0);assert.equal(f.feedback.descriptor.persistence.state,'local-change');assert.match(f.feedback.descriptor.persistence.reason,/not sent/);assert.equal(f.drafts.length,1);const draft=f.drafts[0];
 f.setEditable(true);await act(async()=>f.feedback.acceptDraft(draft));assert.equal(f.feedback.intendedEdit.draft,draft);assert.equal(f.feedback.markNotIssued(draft.editDescriptor),false,'already demoted state is not Saving');
}));

test('hook cleanup refuses altered original bodies, newer explanations and issued outcome states',()=>fixture(async f=>{
 f.setSaving(descriptor=>{
  const original=f.drafts[0].editDescriptor;
  assert.equal(f.feedback.markNotIssued({...original,inserted:'G'}),false);assert.equal(f.feedback.descriptor?.persistence.state??'saving','saving');
  f.intent.beginSelection(f.scope,'contiguous','retired-before-issue');
 });
 await act(async()=>f.commands.applyEdit('replace'));const original=f.drafts[0].editDescriptor;
 for(const state of ['outcome-unconfirmed','conflict']){await act(async()=>f.feedback.publish(Object.freeze({...original,persistence:Object.freeze({state})})));assert.equal(f.feedback.markNotIssued(original),false);}
 const newer=createEditDescriptor({operationId:'newer',actorId:'actor',workspaceId:'A',source:original.source,baseline:original.baseline,beforeSequence:f.workRef.current.state.sequence,splice:{start:2,end:3,sequence:'G'},strand:'+',draftGeneration:2});await act(async()=>f.feedback.publish(newer));assert.equal(f.feedback.markNotIssued(original),false);assert.equal(f.feedback.descriptor,newer);
}));

test('literal cleanup cannot revive after original opaque feedback owner A to B to A or unmount',async()=>{
 let retired,original;
 await fixture(async f=>{
  f.setSaving(()=>f.intent.beginSelection(f.scope,'contiguous','retired-target'));await act(async()=>f.commands.applyEdit('replace'));retired=f.feedback.markNotIssued;original=f.drafts[0].editDescriptor;
  await f.setOwner({});await f.setOwner(f.owner);assert.equal(retired(original),false);assert.equal(f.feedback.descriptor,null);
 });assert.equal(retired(original),false);
});
