import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {sequenceRevision,createAnchor} from '../shared/coordinate-model.js';
import {undoSource} from '../shared/retained-undo.js';
import {prepareAnalysisDraft} from '../shared/automatic-analysis.js';
import {captureEditFeedback,acknowledgeEditFeedback} from '../src/edit-feedback-evidence.js';
import {captureEditBeforeAnchors} from '../shared/edit-before-anchors.js';

function fixture(strand='+'){
 const initial=initialState(),load={id:'load',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'anchor',start:100,sequence:'AACGTT',source:'SIMULATED'}},before=applyAction(initial,load),payload={start:2,end:4,sequence:'AA'},draft=prepareAnalysisDraft(before,null,payload,'draft:original');
 const event={id:'edit',userId:'actor',revision:2,type:'edit',payload,inverse:inverseAction(before,{type:'edit',payload})},workspace={id:'work',initial,events:[load,event],revision:2,state:applyAction(before,event)};
 const input={operationId:'edit',actorId:'actor',workspaceId:'work',source:undoSource(before),baseline:{acknowledgedRevision:1,sequenceRevision:sequenceRevision(before).id},beforeSequence:before.sequence,beforeState:before,splice:payload,strand,draftGeneration:1,mapping:{status:'mapped',beforeRevision:sequenceRevision(before).id,afterRevision:draft.sequenceRevision.id,provenance:{kind:'canonical-working-splice'}}};
 return {before,input,workspace,event,journal:{baseRevision:1,baseSequence:before.sequence,source:before,operations:[{id:'edit',payload,expectedSequence:before.sequence,nextSequence:workspace.state.sequence}]}};
}

for(const strand of ['+','-'])test(`${strand}: original capture derives immutable before anchors and exact original ACK still proves Saved`,()=>{
 const f=fixture(strand),descriptor=captureEditFeedback(f.input);
 const anchors=descriptor.mapping.provenance.beforeAnchors;
 assert.equal(anchors?.status,'available');
 assert.deepEqual(anchors,captureEditBeforeAnchors({beforeState:f.before,beforeSequence:f.before.sequence,beforeRevision:sequenceRevision(f.before).id,splice:f.input.splice,strand}));
 assert.deepEqual(anchors.removedTarget,createAnchor(f.before,{start:2,end:4,strand}));
 assert.equal(Object.isFrozen(anchors.removedTarget.segments),true);
 assert.equal(acknowledgeEditFeedback(descriptor,f).persistence.state,'saved');
 const copied=JSON.parse(JSON.stringify(descriptor));
 assert.equal(acknowledgeEditFeedback(copied,f).persistence.state,'outcome-unconfirmed','new provenance cannot bypass private original-instance proof');
});

test('caller-provided before anchors without exact original before-state capture cannot become independent proof',()=>{
 const f=fixture(),forged={status:'available',schema:'biolens-edit-before-anchors/1',revision:sequenceRevision(f.before).id,removedTarget:{segments:[{id:'invented',offset:0,length:2}]},boundary:{affinity:'right'}};
 const input={...f.input,mapping:{...f.input.mapping,provenance:{kind:'canonical-working-splice',beforeAnchors:forged}}};
 assert.throws(()=>captureEditFeedback(input),/before|anchor|provenance/i,'caller conflicting with independently derived evidence must fail explicitly');
 delete input.beforeState;
 assert.throws(()=>captureEditFeedback(input),/before|anchor|provenance/i,'supplied metadata alone cannot register anchor authority');
});

test('genuinely registered but forged acknowledged before identities do not inherit Saved from matching raw text',()=>{
 const f=fixture(),wrong={...f.before,sequenceRevision:{...sequenceRevision(f.before),segments:[{id:'invented',offset:0,length:f.before.sequence.length,referenceStart:100,orientation:'+'}]}};
 const descriptor=captureEditFeedback({...f.input,beforeState:wrong});
 assert.equal(acknowledgeEditFeedback(descriptor,f).persistence.state,'outcome-unconfirmed');
});

test('legitimate remote OT ACK retains original before anchors rather than silently shifting captured evidence',()=>{
 const f=fixture(),descriptor=captureEditFeedback(f.input);
 assert.equal(descriptor.mapping.provenance.beforeAnchors?.status,'available');
 const remote={id:'remote',userId:'other',revision:2,type:'edit',payload:{start:0,end:0,sequence:'G'}},before=applyAction(f.before,remote);
 const changed={...f.event,revision:3,payload:{...f.event.payload,start:3,end:5}},event={...changed,inverse:inverseAction(before,changed)},workspace={...f.workspace,events:[f.workspace.events[0],remote,event],revision:3,state:applyAction(before,event)};
 assert.equal(acknowledgeEditFeedback(descriptor,{...f,event,workspace}).persistence.state,'saved');
 assert.equal(descriptor.mapping.provenance.beforeAnchors.removedTarget.start,2);
});

for(const strand of ['+','-'])test(`${strand}: original raw queued prefix independently reconstructs local identities without a second journal`,()=>{
 const f=fixture(strand),firstPayload={start:1,end:1,sequence:'TT'},local=prepareAnalysisDraft(f.before,null,firstPayload,'draft:first');
 const beforeState={...f.before,...local},payload={start:4,end:6,sequence:'AA'},latest=prepareAnalysisDraft(beforeState,null,payload,'draft:edit');
 const first={id:'first',userId:'actor',revision:2,type:'edit',payload:firstPayload,inverse:inverseAction(f.before,{type:'edit',payload:firstPayload})};
 const canonicalBefore=applyAction(f.before,first),event={...f.event,revision:3,payload,inverse:inverseAction(canonicalBefore,{type:'edit',payload})};
 const workspace={...f.workspace,events:[f.workspace.events[0],first,event],revision:3,state:applyAction(canonicalBefore,event)};
 const operations=[{id:'first',payload:firstPayload,expectedSequence:f.before.sequence,nextSequence:local.sequence},{id:'edit',payload,expectedSequence:local.sequence,nextSequence:latest.sequence}];
 const input={...f.input,beforeState,beforeSequence:local.sequence,splice:payload,baseline:{acknowledgedRevision:1,sequenceRevision:local.sequenceRevision.id},mapping:{status:'mapped',beforeRevision:local.sequenceRevision.id,afterRevision:latest.sequenceRevision.id,provenance:{kind:'canonical-working-splice'}}};
 const descriptor=captureEditFeedback(input),evidence={workspace,event,journal:{...f.journal,operations}};
 assert.equal(acknowledgeEditFeedback(descriptor,evidence).persistence.state,'saved');
 assert.equal(descriptor.mapping.provenance.beforeAnchors.revision,'draft:first');
 const forgedState={...beforeState,sequenceRevision:{...local.sequenceRevision,segments:local.sequenceRevision.segments.map(segment=>({...segment,id:'invented:'+segment.id}))}};
 const forged=captureEditFeedback({...input,beforeState:forgedState});
 assert.equal(acknowledgeEditFeedback(forged,evidence).persistence.state,'outcome-unconfirmed');
 assert.equal(acknowledgeEditFeedback(descriptor,{...evidence,journal:{...evidence.journal,operations:operations.slice(1)}}).persistence.state,'outcome-unconfirmed');
});
