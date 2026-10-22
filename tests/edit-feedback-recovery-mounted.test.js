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
   f.input().setSelectionRange(2,3);await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'T'}}));await new Promise(resolve=>setImmediate(resolve));});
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
