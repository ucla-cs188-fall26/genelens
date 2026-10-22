import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction,transformEdit} from '../shared/model.js';

function fixture(strand='+'){
 const initial=initialState();
 const load={id:'load',revision:1,userId:'actor',type:'load',payload:{genome:'custom',chrom:'target',start:0,sequence:'AACCGGTT',source:'SIMULATED'}};
 const base=applyAction(initial,load),operations=[];
 let draft=base;
 for(const [id,payload]of [['earlier',{start:0,end:0,sequence:'G',transactionId:'first'}],['target',{start:5,end:6,sequence:'T',transactionId:'last'}]]){
  const expectedSequence=draft.sequence;
  draft=applyAction(draft,{id,userId:'actor',type:'edit',payload});
  operations.push({id,payload,expectedSequence,nextSequence:draft.sequence});
 }
 const work={id:'work',initial,events:[load],revision:1,state:base};
 const journal={baseRevision:1,baseSequence:base.sequence,source:{genome:base.genome,chrom:base.chrom,start:base.start},operations};
 return {work,journal,display:{strand,selection:{start:3,end:5}},base,draft};
}

async function mapping(){return import('../src/retained-undo-target.js');}

for(const strand of ['+','-'])test(`${strand}: original earlier group and disjoint remote OT retain exact base identities`,async()=>{
 const {captureUndoTarget,resolveUndoTarget}=await mapping(),f=fixture(strand);
 const captured=captureUndoTarget({workspace:f.work,userId:'actor',journal:f.journal,display:f.display});
 assert.equal(captured.status,'available');
 assert.deepEqual(captured.operations.map(operation=>operation.id),['earlier','target']);
 const remote={id:'remote',userId:'peer',revision:2,type:'edit',payload:{start:2,end:2,sequence:'AAA'}};
 let state=applyAction(f.base,remote),events=[...f.work.events,remote];
 for(const original of f.journal.operations){
  const event={id:original.id,userId:'actor',revision:events.length+1,type:'edit',payload:transformEdit(original.payload,[remote])};
  event.inverse=inverseAction(state,event);state=applyAction(state,event);events.push(event);
 }
 assert.equal(events.at(-1).payload.start,8,'ACK coordinate differs from original draft coordinate');
 const inverse={...events.at(-1).inverse,id:'inverse',userId:'actor',revision:events.length+1,undoOf:'target'};
 const next={...f.work,events:[...events,inverse],revision:inverse.revision,state:applyAction(state,inverse)};
 const resolved=resolveUndoTarget(captured,next,'actor',inverse);
 assert.equal(resolved.status,'available');assert.deepEqual(resolved.range,{start:6,end:8});assert.equal(resolved.strand,strand);
 assert.equal(next.state.sequence.slice(6,8),'CC');
 assert.deepEqual(f.journal.operations.map(operation=>operation.payload.start),[0,5],'raw draft evidence remains unchanged');
 const missing={...next,events:next.events.filter(event=>event.id!=='earlier')};
 assert.equal(resolveUndoTarget(captured,missing,'actor',inverse).status,'unavailable','missing original operation must not be guessed');
 assert.equal(resolveUndoTarget(captured,next,'another',inverse).status,'unavailable');
 const foreign={...next,events:next.events.map(event=>event.id==='earlier'?{...event,userId:'peer'}:event)};
 assert.equal(resolveUndoTarget(captured,foreign,'actor',inverse).status,'unavailable','foreign ACK cannot prove an original prerequisite');
 const wrongBody={...next,events:next.events.map(event=>event.id==='target'?{...event,payload:{...event.payload,start:event.payload.start-1,end:event.payload.end-1}}:event)};
 assert.equal(resolveUndoTarget(captured,wrongBody,'actor',inverse).status,'unavailable','same ID and inserted text cannot prove incorrect transformed coordinates');
});

for(const strand of ['+','-'])test(`${strand}: boundary affinity never falls back to opposite neighbor after deletion`,async()=>{
 const {captureUndoTarget,resolveUndoTarget}=await mapping(),f=fixture(strand);
 for(const boundary of [0,f.draft.sequence.length]){
  const captured=captureUndoTarget({workspace:f.work,userId:'actor',journal:f.journal,display:{strand,selection:{start:boundary,end:boundary}}});
  assert.equal(captured.status,'available');
  let state=f.base,events=[...f.work.events];
  for(const original of f.journal.operations){const event={id:original.id,userId:'actor',revision:events.length+1,type:'edit',payload:original.payload};state=applyAction(state,event);events.push(event);}
  const payload=boundary===0?{start:0,end:1,sequence:''}:{start:state.sequence.length-1,end:state.sequence.length,sequence:''};
  const inverse={id:'inverse-delete',userId:'actor',revision:events.length+1,type:'edit',payload};
  const next={...f.work,events:[...events,inverse],revision:inverse.revision,state:applyAction(state,inverse)};
  const result=resolveUndoTarget(captured,next,'actor',inverse);
  assert.equal(result.status,'unavailable');assert.match(result.reason,/deleted|neighbor|target/i);
 }
});

test('capture refuses changed raw sequence chain and incomplete acknowledged baseline',async()=>{
 const {captureUndoTarget}=await mapping(),f=fixture();
 const changed=structuredClone(f.journal);changed.operations[0].expectedSequence='wrong';
 assert.equal(captureUndoTarget({workspace:f.work,userId:'actor',journal:changed,display:f.display}).status,'unavailable');
 assert.equal(captureUndoTarget({workspace:{...f.work,events:[]},userId:'actor',journal:f.journal,display:f.display}).status,'unavailable');
});

test('an original insertion into an exactly identified empty construct can be acknowledged without a fictional neighbor',async()=>{
 const {captureUndoTarget,inspectUndoPrerequisites}=await mapping(),initial=initialState(),load={id:'empty-load',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'empty',start:0,sequence:'',source:'SIMULATED'}};
 const base=applyAction(initial,load),edit={id:'first-insertion',userId:'actor',revision:2,type:'edit',payload:{start:0,end:0,sequence:'AC',transactionId:'first'}};
 const next=applyAction(base,edit),work={id:'empty-work',initial,events:[load],revision:1,state:base};
 const captured=captureUndoTarget({workspace:work,userId:'actor',journal:{baseRevision:1,baseSequence:'',source:base,operations:[{id:edit.id,payload:edit.payload,expectedSequence:'',nextSequence:'AC'}]},display:{strand:'+',selection:{start:0,end:1}}});
 const proof=inspectUndoPrerequisites(captured,{...work,events:[load,edit],revision:2,state:next},'actor');assert.equal(proof.status,'ready');assert.deepEqual(proof.acknowledgedIds,[edit.id]);assert.equal(proof.nextOperation,null);
});

test('partially deleted captured interval is review-required rather than silently narrowed',async()=>{
 const {captureUndoTarget,resolveUndoTarget}=await mapping(),f=fixture();
 const captured=captureUndoTarget({workspace:f.work,userId:'actor',journal:f.journal,display:f.display});
 let state=f.base,events=[...f.work.events];
 for(const original of f.journal.operations){const event={id:original.id,userId:'actor',revision:events.length+1,type:'edit',payload:original.payload};state=applyAction(state,event);events.push(event);}
 const inverse={id:'partial-inverse',userId:'actor',revision:events.length+1,type:'edit',payload:{start:3,end:4,sequence:''}};
 const next={...f.work,events:[...events,inverse],revision:inverse.revision,state:applyAction(state,inverse)};
 const result=resolveUndoTarget(captured,next,'actor',inverse);assert.equal(result.status,'unavailable');assert.match(result.reason,/partial|review/i);
});

test('interior insertion keeps every captured identity and follows the exact authoritative interval mapping',async()=>{
 const {captureUndoTarget,resolveUndoTarget}=await mapping(),f=fixture();
 const captured=captureUndoTarget({workspace:f.work,userId:'actor',journal:f.journal,display:f.display});
 let state=f.base,events=[...f.work.events];
 for(const original of f.journal.operations){const event={id:original.id,userId:'actor',revision:events.length+1,type:'edit',payload:original.payload};state=applyAction(state,event);events.push(event);}
 const inverse={id:'interior-insertion',userId:'actor',revision:events.length+1,type:'edit',payload:{start:4,end:4,sequence:'G'}};
 const next={...f.work,events:[...events,inverse],revision:inverse.revision,state:applyAction(state,inverse)};
 const result=resolveUndoTarget(captured,next,'actor',inverse);assert.equal(result.status,'available');assert.deepEqual(result.range,{start:3,end:6});assert.equal(next.state.sequence.slice(result.range.start,result.range.end),'CGC');
});

for(const strand of ['+','-'])for(const deletion of [false,true])test(`${strand}: canonical interior ${deletion?'deletion':'insertion'} BEFORE inverse uses proven captured identities`,async()=>{
 const {captureUndoTarget,resolveUndoTarget}=await mapping(),f=fixture(strand);
 const captured=captureUndoTarget({workspace:f.work,userId:'actor',journal:f.journal,display:f.display});
 let state=f.base,events=[...f.work.events],last;
 for(const original of f.journal.operations){const event={id:original.id,userId:'actor',revision:events.length+1,type:'edit',payload:original.payload};event.inverse=inverseAction(state,event);state=applyAction(state,event);events.push(event);last=event;}
 const remote={id:'between-capture-and-inverse',userId:'peer',revision:events.length+1,type:'edit',payload:deletion?{start:3,end:4,sequence:''}:{start:4,end:4,sequence:'G'}};
 state=applyAction(state,remote);events.push(remote);
 const inverse={...last.inverse,id:'actual-inverse',userId:'actor',revision:events.length+1,undoOf:last.id,payload:transformEdit(last.inverse.payload,[remote])};
 const next={...f.work,events:[...events,inverse],revision:inverse.revision,state:applyAction(state,inverse)};
 const result=resolveUndoTarget(captured,next,'actor',inverse);
 if(deletion){assert.equal(result.status,'unavailable');assert.match(result.reason,/deleted|disjoint/);}
 else{assert.equal(result.status,'available');assert.deepEqual(result.range,{start:3,end:6});assert.equal(next.state.sequence.slice(3,6),'CGC');assert.equal(result.strand,strand);}
});

for(const strand of ['+','-'])test(`${strand}: surviving endpoint and interior carets preserve captured affinity through actual inverse batch`,async()=>{
 const {captureUndoTarget,resolveUndoTarget}=await mapping(),f=fixture(strand);
 for(const boundary of [0,4,f.draft.sequence.length]){
  const captured=captureUndoTarget({workspace:f.work,userId:'actor',journal:f.journal,display:{strand,selection:{start:boundary,end:boundary}}});
  let state=f.base,events=[...f.work.events];
  for(const original of f.journal.operations){const event={id:original.id,userId:'actor',revision:events.length+1,type:'edit',payload:original.payload};state=applyAction(state,event);events.push(event);}
  const inverse={id:'inverse-batch',userId:'actor',revision:events.length+1,type:'batch',payload:{actions:[{type:'edit',payload:{start:5,end:6,sequence:'G'}},{type:'edit',payload:{start:7,end:8,sequence:'C'}}]}};
  const next={...f.work,events:[...events,inverse],revision:inverse.revision,state:applyAction(state,inverse)};
  const result=resolveUndoTarget(captured,next,'actor',inverse);
  assert.equal(result.status,'available');assert.deepEqual(result.range,{start:boundary,end:boundary});assert.equal(result.strand,strand);
 }
});
