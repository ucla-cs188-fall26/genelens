import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {prepareAnalysisDraft} from '../shared/automatic-analysis.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {undoSource} from '../shared/retained-undo.js';
import {captureEditFeedback,acknowledgeEditFeedback} from '../src/edit-feedback-evidence.js';

function fixture(strand,{remoteAppend=false}={}){
 const base=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'queued',start:0,sequence:'ACGT',source:'SIMULATED'}});
 const length=base.sequence.length,at=strand==='+'?0:length;
 const firstPayload={start:at,end:at,sequence:strand==='+'?'TT':'AA',strand,transactionId:'first-group'};
 const secondPayload={start:at,end:at+2,sequence:strand==='+'?'GA':'TC',strand,transactionId:'second-group'};
 const firstLocal=prepareAnalysisDraft(base,null,firstPayload,'draft:first'),before={...base,...firstLocal};
 const secondLocal=prepareAnalysisDraft(base,firstLocal,secondPayload,'draft:second');
 const capture=(id,state,payload,after,generation)=>captureEditFeedback({operationId:id,transactionId:payload.transactionId,actorId:'actor',workspaceId:'work',source:undoSource(base),baseline:{acknowledgedRevision:0,sequenceRevision:sequenceRevision(state).id},beforeState:state,beforeSequence:state.sequence,splice:payload,strand,draftGeneration:generation,mapping:{status:'mapped',beforeRevision:sequenceRevision(state).id,afterRevision:after.sequenceRevision.id,provenance:{kind:'canonical-working-splice'}}});
 const firstDescriptor=capture('first',base,firstPayload,firstLocal,1),descriptor=capture('second',before,secondPayload,secondLocal,2);
 let state=base;const events=[];
 const append=(id,userId,payload)=>{
  const event={id,userId,type:'edit',payload,revision:events.length+1,time:events.length+1,inverse:inverseAction(state,{type:'edit',payload})};
  events.push(event);state=applyAction(state,event);return event;
 };
 if(remoteAppend)append('remote','collaborator',{start:length,end:length,sequence:'G'});
 const delta=strand==='-'&&remoteAppend?1:0;
 const first=append('first','actor',{...firstPayload,start:at+delta,end:at+delta});
 const second=append('second','actor',{...secondPayload,start:at+delta,end:at+2+delta});
 const workspace={id:'work',initial:base,state,events,revision:events.length};
 const firstOperation={id:'first',payload:firstPayload,expectedSequence:base.sequence,nextSequence:firstLocal.sequence};
 const journal={baseRevision:0,baseSequence:base.sequence,source:base,operations:[firstOperation,{id:'second',payload:secondPayload,expectedSequence:firstLocal.sequence,nextSequence:secondLocal.sequence}]};
 return {descriptor,firstDescriptor,workspace,event:second,first,journal,firstOperation};
}

for(const strand of ['+','-'])for(const remoteAppend of [false,true])test(`${strand} remoteAppend=${remoteAppend}: exact original queued insertion and local-only substitution ACKs prove Saved`,()=>{
 const f=fixture(strand,{remoteAppend});
 const first=acknowledgeEditFeedback(f.firstDescriptor,{workspace:f.workspace,event:f.first,journal:{...f.journal,operations:[f.firstOperation]}});
 assert.equal(first.persistence.state,'saved',first.persistence.reason);
 const latest=acknowledgeEditFeedback(f.descriptor,f);
 assert.equal(latest.persistence.state,'saved',latest.persistence.reason);
 assert.equal(latest.persistence.revision,f.event.revision);
 assert.equal(latest.target.start,strand==='+'?0:4,'original working target is not rewritten to canonical OT location');
});

test('terminal boundary support never accepts changed canonical actor/body/location or an incomplete original prefix',()=>{
 const f=fixture('-');
 for(const changed of [{...f.first,userId:'other'}, {...f.first,payload:{...f.first.payload,start:3,end:3}}, {...f.first,payload:{...f.first.payload,sequence:'GG'}}]){
  const workspace={...f.workspace,events:[changed,f.event]};
  assert.equal(acknowledgeEditFeedback(f.descriptor,{...f,workspace}).persistence.state,'outcome-unconfirmed');
 }
 assert.equal(acknowledgeEditFeedback(f.descriptor,{...f,journal:{...f.journal,operations:f.journal.operations.slice(1)}}).persistence.state,'outcome-unconfirmed');
});

test('a nonterminal original insertion cannot borrow terminal-boundary acknowledgment',()=>{
 const f=fixture('+'),payload={...f.first.payload,start:4,end:4};
 const event={...f.first,payload,inverse:inverseAction(f.workspace.initial,{type:'edit',payload})};
 const workspace={...f.workspace,events:[event],revision:1,state:applyAction(f.workspace.initial,event)};
 const result=acknowledgeEditFeedback(f.firstDescriptor,{workspace,event,journal:{...f.journal,operations:[f.firstOperation]}});
 assert.equal(result.persistence.state,'outcome-unconfirmed');
});
