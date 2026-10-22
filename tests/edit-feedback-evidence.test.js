import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {undoSource} from '../shared/retained-undo.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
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

test('registration is not ACK authority: a genuinely captured but wrong raw splice/source/baseline still fails',()=>{
 const f=fixture(),d=f.descriptor,input={operationId:d.operationId,actorId:d.actorId,workspaceId:d.workspaceId,source:d.source,baseline:d.baseline,beforeSequence:f.journal.baseSequence,splice:f.event.payload,strand:'+',draftGeneration:1};
 for(const change of [{splice:{start:0,end:1,sequence:'T'}},{splice:{...input.splice,sequence:'C'}},{source:{...input.source,chrom:'other'}},{baseline:{...input.baseline,acknowledgedRevision:0}},{baseline:{...input.baseline,sequenceRevision:'forged'}}]){
  const descriptor=captureEditFeedback({...input,...change});assert.equal(acknowledgeEditFeedback(descriptor,f).persistence.state,'outcome-unconfirmed');
 }
});

test('descriptor remains the exact original splice while canonical ACK proof permits legitimate remote OT, not a guessed shifted body',()=>{
 const f=fixture(),load=f.workspace.events[0],base=applyAction(f.workspace.initial,load),remote={id:'remote',userId:'other',revision:2,type:'edit',payload:{start:0,end:0,sequence:'G'}},shifted={...f.event,revision:3,payload:{...f.event.payload,start:2,end:3}},before=applyAction(base,remote),event={...shifted,inverse:inverseAction(before,shifted)},workspace={...f.workspace,events:[load,remote,event],revision:3,state:applyAction(before,event)};
 assert.equal(acknowledgeEditFeedback(f.descriptor,{...f,event,workspace}).persistence.state,'saved');
 const wrong={...event,payload:{...event.payload,start:3,end:4}},wrongWork={...workspace,events:[load,remote,wrong]};
 assert.equal(acknowledgeEditFeedback(f.descriptor,{...f,event:wrong,workspace:wrongWork}).persistence.state,'outcome-unconfirmed');
});
