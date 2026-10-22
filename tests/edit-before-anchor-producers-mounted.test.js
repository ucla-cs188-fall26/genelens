import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedUndoEditor} from './helpers/retained-undo-editor.js';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {createAnchor,sequenceRevision} from '../shared/coordinate-model.js';
import {createWorkspaceDraftCommands} from '../src/workspace-editor-controller.js';
import {JOURNAL_LIMITS} from '../shared/recovery-journal-limits.js';

for(const strand of ['+','-'])test(`${strand}: actual queued producer captures previous draft BEFORE assignment and preserves exact ACK`,async()=>{
 await mountedUndoEditor(strand,async f=>{
  const initial=initialState(),load={id:'load',userId:f.props.userId,revision:1,type:'load',payload:{genome:f.state.genome,chrom:f.state.chrom,start:f.state.start,sequence:f.dna,source:f.state.source}};
  let work={id:f.props.recoveryKey,initial,events:[load],revision:1,state:applyAction(initial,load)},release;
  const held=new Promise(resolve=>{release=resolve;}),published=[],drafts=[],issued=[];
  await f.render({state:work.state,acknowledgedRevision:1,acknowledgedEvents:work.events,onDraft:value=>drafts.push(value),onEditFeedback:value=>published.push(value),readEditEvidence:()=>work,onEdit:async(payload,options)=>{
   issued.push({payload,options});if(issued.length===1)await held;
   const event={id:options.operationId,userId:f.props.userId,type:'edit',revision:work.revision+1,payload,inverse:inverseAction(work.state,{type:'edit',payload})};
   work={...work,events:[...work.events,event],revision:event.revision,state:applyAction(work.state,event)};return event;
  }});
  try{
   f.input().setSelectionRange(f.nativeDisplayOffset(2),f.nativeDisplayOffset(2));await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'TT'}}));await new Promise(resolve=>setImmediate(resolve));});
   const beforeDraft=drafts.at(-1);assert.ok(beforeDraft?.sequenceRevision);
   f.input().setSelectionRange(f.nativeDisplayOffset(6),f.nativeDisplayOffset(7));await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'A'}}));await new Promise(resolve=>setImmediate(resolve));});
   assert.equal(issued.length,1);const descriptor=published.at(-1),anchors=descriptor.mapping.provenance.beforeAnchors;
   assert.equal(anchors?.status,'available');assert.equal(anchors.revision,beforeDraft.sequenceRevision.id);
   const beforeState={...work.state,sequence:beforeDraft.sequence,sequenceRevision:beforeDraft.sequenceRevision};
   assert.deepEqual(anchors.removedTarget,createAnchor(beforeState,{start:descriptor.target.start,end:descriptor.target.end,strand}));
   assert.notEqual(anchors.revision,drafts.at(-1).sequenceRevision.id,'must not capture overwritten AFTER revision');
   release();await act(async()=>{await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));});
   assert.equal(issued.length,2);assert.equal(published.at(-1).operationId,descriptor.operationId);assert.equal(published.at(-1).persistence.state,'saved');
  }finally{release();await act(async()=>new Promise(resolve=>setImmediate(resolve)));}
 });
});

test('actual advanced producer derives current acknowledged before target; oversized evidence cannot suppress mutation',async()=>{
 const initial=initialState(),load={id:'load',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'advanced-anchor',start:0,sequence:'AAAAAA',source:'SIMULATED'}},original=applyAction(initial,load);
 for(const oversized of [false,true]){
  const state=oversized?{...original,sequenceRevision:{...sequenceRevision(original),segments:[{id:'x'.repeat(JOURNAL_LIMITS.bytes+1),offset:0,length:6,referenceStart:0,orientation:'+'}]}}:original;
  const work={id:'work',initial,events:[load],revision:1,state},workRef={current:work},published=[],requests=[],notices=[];
  const commands=createWorkspaceDraftCommands({state,work,user:{id:'actor'},workRef,recoveryRetry:{current:null},range:{start:2,end:4},editSequence:'T',strand:'-',onEditFeedback:value=>published.push(value),readEditEvidence:()=>workRef.current,action:async(...args)=>{requests.push(args);return {};},setNotice:value=>notices.push(value),fail:message=>assert.fail(message)});
  await commands.applyEdit('replace');assert.equal(requests.length,1,'unavailable/oversized explanation cannot discard valid edit');
  if(!oversized){const anchors=published[0]?.mapping?.provenance?.beforeAnchors;assert.equal(anchors?.status,'available');assert.deepEqual(anchors.removedTarget,createAnchor(state,{start:2,end:4,strand:'-'}));}
  else assert.ok(notices.some(message=>/unavailable|budget|evidence/i.test(message))||published.some(value=>value.mapping?.provenance?.beforeAnchors?.status==='unavailable'));
 }
});
