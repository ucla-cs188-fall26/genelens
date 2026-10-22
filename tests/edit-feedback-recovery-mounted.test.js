import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedUndoEditor} from './helpers/retained-undo-editor.js';
import {initialState,applyAction,inverseAction} from '../shared/model.js';

for(const strand of ['+','-'])for(const path of ['canonical reconciliation','explicit existing retry']){
 test(`${strand}: ${path} updates only the original edit feedback from its exact canonical receipt`,async()=>{
  await mountedUndoEditor(strand,async f=>{
   const initial=initialState(),load={id:'load',userId:f.props.userId,revision:1,type:'load',payload:{genome:f.state.genome,chrom:f.state.chrom,start:f.state.start,sequence:f.dna,source:f.state.source}};
   let work={id:f.props.recoveryKey,initial,events:[load],revision:1,state:applyAction(initial,load)};const issued=[],published=[];
   const apply=(payload,operationId)=>{const event={id:operationId,userId:f.props.userId,type:'edit',revision:work.revision+1,payload,inverse:inverseAction(work.state,{type:'edit',payload})};work={...work,events:[...work.events,event],revision:event.revision,state:applyAction(work.state,event)};return event;};
   await f.render({state:work.state,acknowledgedEvents:work.events,acknowledgedRevision:1,onEditFeedback:value=>published.push(value),readEditEvidence:()=>work,onEdit:async(payload,options)=>{
    issued.push({payload,options});
    if(issued.length===1){if(path==='canonical reconciliation')apply(payload,options.operationId);throw Error('SIMULATED uncertain transport; original edit receipt must reconcile');}
    assert.equal(options.retry,true);return apply(payload,options.operationId);
   }});
   f.input().setSelectionRange(f.nativeDisplayOffset(2),f.nativeDisplayOffset(3));await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'T'}}));await new Promise(resolve=>setImmediate(resolve));});
   assert.equal(issued.length,1);const original=published[0];assert.equal(published.at(-1).persistence.state,'outcome-unconfirmed');
   if(path==='canonical reconciliation')await f.render({state:work.state,acknowledgedEvents:work.events,acknowledgedRevision:work.revision,submissionVersion:work.revision});
   else{
    const retry=[...f.nodes].find(node=>node.tagName==='BUTTON'&&node.props.children==='Retry sync');assert.ok(retry);
    await act(async()=>{await retry.props.onClick();await new Promise(resolve=>setImmediate(resolve));});
   }
   assert.equal(issued.length,path==='canonical reconciliation'?1:2,'feedback reconciliation cannot create another request');
   for(const request of issued)assert.equal(request.options.operationId,original.operationId,'existing retry retains original operation identity');
   assert.equal(published.at(-1).operationId,original.operationId);assert.equal(published.at(-1).persistence.state,'saved');assert.equal(published.at(-1).persistence.revision,2);assert.match(f.summary(),/Saved.*revision 2/);
  });
 });
}

async function uncertainEditor(strand,run){
 await mountedUndoEditor(strand,async f=>{
  const initial=initialState(),load={id:'load',userId:f.props.userId,revision:1,type:'load',payload:{genome:f.state.genome,chrom:f.state.chrom,start:f.state.start,sequence:f.dna,source:f.state.source}};
  let work={id:f.props.recoveryKey,initial,events:[load],revision:1,state:applyAction(initial,load)},retryRelease,newRelease;
  const retryHeld=new Promise(resolve=>{retryRelease=resolve;}),newHeld=new Promise(resolve=>{newRelease=resolve;}),issued=[],published=[];
  const apply=(payload,operationId)=>{const event={id:operationId,userId:f.props.userId,type:'edit',revision:work.revision+1,payload,inverse:inverseAction(work.state,{type:'edit',payload})};work={...work,events:[...work.events,event],revision:event.revision,state:applyAction(work.state,event)};return event;};
  await f.render({state:work.state,acknowledgedEvents:work.events,acknowledgedRevision:1,onEditFeedback:value=>published.push(value),readEditEvidence:()=>work,onEdit:async(payload,options)=>{issued.push({payload,options});if(issued.length===1)throw Error('SIMULATED unconfirmed original request');const event=apply(payload,options.operationId);if(issued.length===2)await retryHeld;else await newHeld;return event;}});
  f.input().setSelectionRange(f.nativeDisplayOffset(2),f.nativeDisplayOffset(3));await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'T'}}));await new Promise(resolve=>setImmediate(resolve));});
  assert.equal(issued.length,1);assert.equal(published.at(-1).persistence.state,'outcome-unconfirmed');
  const retry=[...f.nodes].find(node=>node.tagName==='BUTTON'&&node.props.children==='Retry sync').props.onClick;
  try{await run({...f,issued,published,retry,apply,get work(){return work;},replaceWork:value=>{work=value;},retryRelease,newRelease});}
  finally{retryRelease();newRelease();await act(async()=>{await new Promise(resolve=>setImmediate(resolve));});}
 });
}

for(const strand of ['+','-'])test(`${strand}: dismissed explanation is not revived by later exact canonical recovery`,async()=>{
 await uncertainEditor(strand,async f=>{
  const dismiss=[...f.nodes].find(node=>node.tagName==='BUTTON'&&node.props.children==='Dismiss edit explanation');assert.ok(dismiss);
  await act(async()=>dismiss.props.onClick());const count=f.published.length;
  f.apply(f.issued[0].payload,f.issued[0].options.operationId);await f.render({state:f.work.state,acknowledgedEvents:f.work.events,acknowledgedRevision:f.work.revision});
  assert.equal(f.issued.length,1);assert.equal(f.published.length,count);assert.equal([...f.nodes].some(node=>node.props['aria-label']==='Last DNA edit'),false);
 });
});

for(const strand of ['+','-'])test(`${strand}: shared-owner dismissal retires the capture before a held retry continuation`,async()=>{
 await uncertainEditor(strand,async f=>{
  await f.render({editFeedback:f.published.at(-1)});
  let pending;await act(async()=>{pending=f.retry();await new Promise(resolve=>setImmediate(resolve));});
  await f.render({editFeedback:null});const count=f.published.length;
  f.retryRelease();await act(async()=>{await pending;});assert.equal(f.published.length,count);assert.equal(f.issued.length,2);assert.equal([...f.nodes].some(node=>node.props['aria-label']==='Last DNA edit'),false);
 });
});

for(const strand of ['+','-'])for(const retirement of ['account ABA','source ABA','unmount'])test(`${strand}: held original retry ACK cannot publish after ${retirement}`,async()=>{
 await uncertainEditor(strand,async f=>{
  let pending;await act(async()=>{pending=f.retry();await new Promise(resolve=>setImmediate(resolve));});assert.equal(f.issued.length,2);
  if(retirement==='account ABA'){const actor=f.props.userId;await f.render({userId:'other-actor'});await f.render({userId:actor});}
  else if(retirement==='source ABA'){const state=f.props.state;await f.render({state:{...state,chrom:'other-source'}});await f.render({state});}
  else await f.unmount();
  const count=f.published.length;f.retryRelease();await act(async()=>{await pending;});
  assert.equal(f.published.length,count,'a literal old retry continuation must not adopt a current owner');assert.equal(f.issued.length,2);
 });
});

for(const strand of ['+','-'])test(`${strand}: older held retry ACK cannot overwrite a newer actual edit explanation`,async()=>{
 await uncertainEditor(strand,async f=>{
  let pending;await act(async()=>{pending=f.retry();await new Promise(resolve=>setImmediate(resolve));});
  await f.render({state:f.work.state,acknowledgedEvents:f.work.events,acknowledgedRevision:f.work.revision});
  f.input().setSelectionRange(f.nativeDisplayOffset(5),f.nativeDisplayOffset(6));await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'C'}}));await new Promise(resolve=>setImmediate(resolve));});
  assert.equal(f.issued.length,3);const latest=f.published.at(-1);assert.notEqual(latest.operationId,f.issued[0].options.operationId);
  f.retryRelease();await act(async()=>{await pending;});assert.equal(f.published.at(-1).operationId,latest.operationId);assert.equal(f.published.at(-1).persistence.state,'saving');
 });
});

for(const strand of ['+','-'])for(const failure of ['missing prefix','wrong canonical body'])test(`${strand}: ${failure} cannot manufacture a recovered Saved receipt or another request`,async()=>{
 await uncertainEditor(strand,async f=>{
  const event=f.apply(f.issued[0].payload,f.issued[0].options.operationId),work=f.work;
  f.replaceWork({...work,events:failure==='missing prefix'?[event]:[work.events[0],{...event,payload:{...event.payload,sequence:'G'}}]});
  await f.render({state:f.work.state,acknowledgedEvents:f.work.events,acknowledgedRevision:f.work.revision});
  assert.equal(f.issued.length,1);assert.ok(!f.published.some(value=>value.persistence.state==='saved'));assert.doesNotMatch(f.summary(),/Saved at revision/);
 });
});
