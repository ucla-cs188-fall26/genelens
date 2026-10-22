import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {undoSource} from '../shared/retained-undo.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {createEditDescriptor} from '../shared/edit-operation-descriptor.js';
import {acknowledgeEditFeedback,captureEditFeedback} from '../src/edit-feedback-evidence.js';

function fixture(){
 const initial=initialState(),load={id:'load',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'ack',start:0,sequence:'AACG',source:'SIMULATED'}},before=applyAction(initial,load),payload={start:1,end:2,sequence:'T'},event={id:'edit',userId:'actor',revision:2,type:'edit',payload,inverse:inverseAction(before,{type:'edit',payload})},workspace={id:'work',initial,events:[load,event],revision:2,state:applyAction(before,event)};
 const descriptor=captureEditFeedback({operationId:'edit',actorId:'actor',workspaceId:'work',source:undoSource(before),baseline:{acknowledgedRevision:1,sequenceRevision:sequenceRevision(before).id},beforeSequence:before.sequence,splice:payload,strand:'+',draftGeneration:1}),journal={baseRevision:1,baseSequence:before.sequence,source:before,operations:[{id:'edit',payload,expectedSequence:before.sequence,nextSequence:workspace.state.sequence}]};
 return {descriptor,workspace,event,journal};
}

test('Saved requires original raw operation relation and exact canonical actor/body/ID, not fulfilled transport',()=>{
 const f=fixture();assert.equal(acknowledgeEditFeedback(f.descriptor,f).persistence.state,'saved');
 for(const event of [{}, {...f.event,id:'other'}, {...f.event,userId:'other'}, {...f.event,payload:{...f.event.payload,sequence:'C'}}])assert.equal(acknowledgeEditFeedback(f.descriptor,{...f,event}).persistence.state,'outcome-unconfirmed');
 const forged={...f.event,payload:{...f.event.payload,sequence:'C'}},workspace={...f.workspace,events:[f.workspace.events[0],forged]};
 assert.equal(acknowledgeEditFeedback(f.descriptor,{...f,event:forged,workspace}).persistence.state,'outcome-unconfirmed','even canonical-looking wrong body must fail original raw relation proof');
 assert.equal(acknowledgeEditFeedback(f.descriptor,{...f,journal:null}).persistence.state,'outcome-unconfirmed');
 assert.equal(acknowledgeEditFeedback(f.descriptor,{...f,workspace:{...f.workspace,events:[f.event]}}).persistence.state,'outcome-unconfirmed','incomplete original prefix is not save proof');
});

for(const [name,change] of [
 ['start',d=>({...d,target:{...d.target,start:0}})],
 ['inserted',d=>({...d,inserted:'C'})],
 ['removed',d=>({...d,removed:'C'})],
 ['acknowledged baseline',d=>({...d,baseline:{...d.baseline,acknowledgedRevision:0}})],
 ['working baseline',d=>({...d,baseline:{...d.baseline,sequenceRevision:'forged'}})],
 ['source',d=>({...d,source:{...d.source,chrom:'forged'}})],
 ['context',d=>({...d,context:{...d.context,left:'T'}})],
 ['display',d=>({...d,display:{...d.display,removed:'T'}})],
])test(`forged descriptor ${name} never inherits Saved from the same valid raw operation ID`,()=>{
 const f=fixture(),descriptor=change(f.descriptor);
 assert.equal(acknowledgeEditFeedback(descriptor,f).persistence.state,'outcome-unconfirmed');
});
