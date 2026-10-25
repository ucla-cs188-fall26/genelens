import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {useEditFeedback} from '../src/use-edit-feedback.js';
import {initialState,applyAction} from '../shared/model.js';
import {createEditDescriptor} from '../shared/edit-operation-descriptor.js';
import {undoSource} from '../shared/retained-undo.js';
import {sequenceRevision} from '../shared/coordinate-model.js';

const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),nodes=[];
function walk(node){if(!node||typeof node!=='object')return;if(node.type)nodes.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}
walk(createRequire(import.meta.url)('@babel/parser').parse(source,{sourceType:'module',plugins:['jsx']}));
const declarations=nodes.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name==='editFeedback'));
assert.equal(declarations.length,1);
const declaration=source.slice(declarations[0].start,declarations[0].end);

test('actual App feedback reader rejects verified null workspace, retires authority and retains exact current explanation through ACK',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const initial=initialState(),load={id:'load',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'feedback',start:0,sequence:'AACG',source:'SIMULATED'}},work={id:'work',initial,events:[load],revision:1,state:applyAction(initial,load)};
 const auth={phase:'verified'},lifetime={workspaceId:undefined,userId:undefined,auth,generation:1,historyIndex:null,sourceEvent:null};let captured;
 const env={useEditFeedback,useLayoutEffect,onEditorDraft:()=>{throw Error('This feedback-reader fixture must not accept a draft.');},undoLifetime:lifetime,workRef:{current:null},statusIdentity:{current:{}},authIdentity:{current:auth},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},canDispatchWorkspaceRecovery:()=>true,capture:value=>{captured=value;}};
 const View=Function('env',`return function View(){with(env){${declaration};useLayoutEffect(()=>capture(editFeedback));return null;}}`)(env);
 const root=createRoot({width:20,height:20}),render=()=>act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(View))));
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  assert.equal(captured.readEvidence({}),null,'undefined identities never authorize a null workspace');
  env.undoLifetime={workspaceId:'work',userId:'actor',auth,generation:1,historyIndex:null,sourceEvent:'load'};env.workRef.current=work;env.statusIdentity.current={userId:'actor'};await render();
  const descriptor=createEditDescriptor({operationId:'edit',actorId:'actor',workspaceId:'work',source:undoSource(work.state),baseline:{acknowledgedRevision:1,sequenceRevision:sequenceRevision(work.state).id},beforeSequence:'AACG',splice:{start:0,end:1,sequence:'T'},strand:'-',draftGeneration:1});
  await act(async()=>assert.equal(captured.publish(descriptor),true));assert.equal(captured.descriptor,descriptor);
  env.workRef.current={...work,revision:2};await render();assert.equal(captured.descriptor,descriptor,'canonical ACK does not erase the explanation');
  const old=captured;env.authIdentity.current={phase:'pending'};assert.equal(old.readEvidence({workspaceId:'work',userId:'actor'}),null);assert.equal(old.publish(descriptor),false);
  env.authIdentity.current=auth;env.undoLifetime={...env.undoLifetime};await render();assert.equal(captured.descriptor,null);assert.equal(old.publish(descriptor),false,'retired ABA callback cannot adopt a new owner');
 }finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});

test('actual App bridges one feedback owner to both editors and advanced controls',()=>{
 for(const component of ['WorkspaceSequenceLens','WorkspaceSequenceDock']){
  const matches=nodes.filter(node=>node.type==='JSXOpeningElement'&&node.name.name===component);assert.equal(matches.length,1);
  const attributes=matches[0].attributes.filter(item=>item.type==='JSXAttribute');
  for(const name of ['editFeedback','onEditFeedback','onDismissEditFeedback','readEditEvidence'])assert.ok(attributes.some(item=>item.name.name===name),`${component} forwards ${name}`);
 }
 assert.match(source,/onEditFeedback:editFeedback.publish,onEditNotIssued:editFeedback.markNotIssued,readEditEvidence:editFeedback.readEvidence/);
 assert.match(source,/<AdvancedRangeEditor[\s\S]*?editFeedback=\{editFeedback.descriptor\} onDismissEditFeedback=\{editFeedback.dismiss\}/);
});
