import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedUndoEditor} from './helpers/retained-undo-editor.js';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {createWorkspaceDraftCommands} from '../src/workspace-editor-controller.js';

for(const strand of ['+','-'])test(`${strand}: actual direct editor publishes exact descriptor and persistent adjacent ACK feedback`,async()=>{
 await mountedUndoEditor(strand,async f=>{
  const initial=initialState(),load={id:'load',userId:f.props.userId,revision:1,type:'load',payload:{genome:f.state.genome,chrom:f.state.chrom,start:f.state.start,sequence:f.dna,source:f.state.source}};
  let work={id:f.props.recoveryKey,owner:f.props.userId,initial,events:[load],revision:1,state:applyAction(initial,load)},release;
  const held=new Promise(resolve=>{release=resolve;}),published=[],issued=[];
  await f.render({state:work.state,acknowledgedRevision:1,acknowledgedEvents:work.events,onEditFeedback:descriptor=>published.push(descriptor),readEditEvidence:()=>work,onEdit:async(payload,options)=>{issued.push({payload,options});await held;const event={id:options.operationId,userId:f.props.userId,type:'edit',revision:2,payload,inverse:inverseAction(work.state,{type:'edit',payload})};work={...work,events:[...work.events,event],revision:2,state:applyAction(work.state,event)};return event;}});
  try{
   f.input().setSelectionRange(f.nativeDisplayOffset(2),f.nativeDisplayOffset(3));await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'T'}}));await new Promise(resolve=>setImmediate(resolve));});
   assert.equal(issued.length,1);assert.ok(published.length,'the actual producer must publish the shared descriptor');
   const descriptor=published.at(-1),request=issued[0];assert.equal(descriptor.operationId,request.options.operationId);assert.deepEqual(descriptor.target,{domain:'working',start:request.payload.start,end:request.payload.end});assert.equal(descriptor.removed,f.dna.slice(request.payload.start,request.payload.end));assert.equal(descriptor.inserted,request.payload.sequence);assert.equal(descriptor.display.strand,strand);assert.equal(descriptor.persistence.state,'saving');
   assert.match(f.summary(),/Replace working base/);assert.match(f.summary(),/Saving/);
   release();await act(async()=>new Promise(resolve=>setImmediate(resolve)));await f.render({state:work.state,acknowledgedRevision:work.revision,acknowledgedEvents:work.events});
   assert.equal(published.at(-1).persistence.state,'saved');assert.equal(published.at(-1).persistence.revision,2);assert.match(f.summary(),/Replace working base/,'ACK must not erase the explanation');assert.match(f.summary(),/Saved.*revision 2/);
   const details=[...f.nodes].find(node=>node.tagName==='DETAILS'&&node.props['aria-label']==='Edit before and after');assert.ok(details,'an actual aligned Expand surface must be reachable');
   const focused=document.activeElement;details.open=true;await act(async()=>details.props.onToggle({target:details,currentTarget:details}));assert.match(f.summary(),/Before[\s\S]*After/);assert.equal(document.activeElement,focused,'feedback must never steal editor focus');
  }finally{release();await act(async()=>new Promise(resolve=>setImmediate(resolve)));}
 });
});

test('advanced exact-splice producer publishes before issue and never infers Saved from an unconfirmed result',async()=>{
 const initial=initialState(),load={id:'load',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'advanced',start:0,sequence:'AAAAAA',source:'SIMULATED'}},state=applyAction(initial,load),work={id:'work',owner:'actor',initial,events:[load],revision:1,state},workRef={current:work},published=[],requests=[],notices=[];
 const commands=createWorkspaceDraftCommands({state,work,user:{id:'actor'},workRef,recoveryRetry:{current:null},range:{start:3,end:4},editSequence:'T',strand:'+',onEditFeedback:value=>published.push(value),readEditEvidence:()=>workRef.current,action:async(...args)=>{requests.push(args);return {};},setNotice:value=>notices.push(value),fail:message=>assert.fail(message)});
 await commands.applyEdit('replace');assert.ok(published.length,'advanced producer must use the same exact descriptor');assert.equal(published[0].removed,'A');assert.equal(published[0].target.start,3);assert.equal(requests.length,1);assert.equal(published.at(-1).persistence.state,'outcome-unconfirmed');assert.ok(!notices.some(message=>/saved/i.test(message)),'a fulfilled promise without exact ACK cannot claim saved');
});

for(const strand of ['+','-'])test(`${strand}: newer descriptor failure withdraws older explanation without dropping the actual edit`,async()=>{
 await mountedUndoEditor(strand,async f=>{
  f.input().setSelectionRange(f.nativeDisplayOffset(2),f.nativeDisplayOffset(3));await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'T'}}));await new Promise(resolve=>setImmediate(resolve));});
  assert.equal(f.calls.length,1);assert.ok([...f.nodes].some(node=>node.props['aria-label']==='Last DNA edit'));
  await f.render({acknowledgedRevision:-1});
  f.input().setSelectionRange(f.nativeDisplayOffset(4),f.nativeDisplayOffset(5));await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'A'}}));await new Promise(resolve=>setImmediate(resolve));});
  assert.equal(f.calls.length,2,'descriptor failure must not discard a valid original operation');
  assert.match(f.summary(),/Exact edit explanation unavailable/);
  assert.equal([...f.nodes].some(node=>node.props['aria-label']==='Last DNA edit'),false,'an older edit cannot masquerade as the latest explanation');
 });
});

for(const strand of ['+','-'])test(`${strand}: actual queued two-edit producer authenticates its transient working mapping and only latest exact ACK becomes Saved`,async()=>{
 await mountedUndoEditor(strand,async f=>{
  const initial=initialState(),load={id:'load',userId:f.props.userId,revision:1,type:'load',payload:{genome:f.state.genome,chrom:f.state.chrom,start:f.state.start,sequence:f.dna,source:f.state.source}};
  let work={id:f.props.recoveryKey,initial,events:[load],revision:1,state:applyAction(initial,load)},release;const held=new Promise(resolve=>{release=resolve;}),published=[],issued=[];
  await f.render({state:work.state,acknowledgedRevision:1,acknowledgedEvents:work.events,onEditFeedback:value=>published.push(value),readEditEvidence:()=>work,onEdit:async(payload,options)=>{issued.push({payload,options});if(issued.length===1)await held;const event={id:options.operationId,userId:f.props.userId,type:'edit',revision:work.revision+1,payload,inverse:inverseAction(work.state,{type:'edit',payload})};work={...work,events:[...work.events,event],revision:event.revision,state:applyAction(work.state,event)};return event;}});
  try{
   for(const [position,text]of [[2,'T'],[4,'A']]){f.input().setSelectionRange(f.nativeDisplayOffset(position),f.nativeDisplayOffset(position+1));await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=>text}}));await new Promise(resolve=>setImmediate(resolve));});}
   const latest=published.at(-1);assert.equal(issued.length,1);assert.equal(latest.persistence.state,'saving');assert.match(latest.baseline.sequenceRevision,/draft:/,'second edit retains actual transient mapping identity, not a fabricated canonical revision');
   release();await act(async()=>{await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));});
   assert.equal(issued.length,2);assert.equal(published.at(-1).operationId,latest.operationId);assert.equal(published.at(-1).persistence.state,'saved');assert.equal(published.at(-1).persistence.revision,3);
  }finally{release();await act(async()=>new Promise(resolve=>setImmediate(resolve)));}
 });
});

test('advanced descriptor failure explicitly withdraws prior feedback while retaining the original valid mutation',async()=>{
 const initial=initialState(),load={id:'load',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'advanced',start:0,sequence:'AAAAAA',source:'SIMULATED'}},state=applyAction(initial,load),work={id:'work',initial,events:[load],revision:1,state},workRef={current:work},requests=[],notices=[];let current={operationId:'previous'},withdrawn=0;
 const commands=createWorkspaceDraftCommands({state,work,user:{id:'actor'},workRef,recoveryRetry:{current:null},range:{start:3,end:4},editSequence:'T',strand:'unsupported',readEditEvidence:()=>workRef.current,onEditFeedback:value=>{current=value;},onEditFeedbackUnavailable:()=>{withdrawn++;current=null;},action:async(...args)=>{requests.push(args);return {};},setNotice:value=>notices.push(value),fail:message=>assert.fail(message)});
 await commands.applyEdit('replace');assert.equal(requests.length,1);assert.equal(withdrawn,1);assert.equal(current,null);assert.ok(notices.some(message=>/Exact edit explanation unavailable/.test(message)));
});
