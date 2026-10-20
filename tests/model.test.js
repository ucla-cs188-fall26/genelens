import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,replay,transformEdit,reverseComplement,dna,gestureView,inverseAction,prepareUndo} from '../shared/model.js';
const load={id:'load',type:'load',payload:{sequence:'AACCGGTT',genome:'custom',chrom:'sequence',start:0,source:'Custom sequence'}};

test('legacy delete and redo-removal inverses recover canonical prior status without rewriting history',()=>{
 for(const updated of [false,true]){
  let initial=applyAction(applyAction(initialState(),load),{id:'note',userId:'u',type:'annotation',payload:{start:1,end:4,label:'Legacy note'}});
  if(!updated)initial=applyAction(initial,{type:'updateAnnotation',payload:{id:'note',status:'resolved'}});
  const events=[];let state=initial;
  const append=operation=>{const event={...operation,id:`legacy-${events.length}`,userId:'u',revision:events.length+1};event.inverse=inverseAction(state,event);if(event.type==='removeAnnotation')delete event.inverse.payload.restoreStatus;state=applyAction(state,event);events.push(event);};
  if(updated)append({type:'updateAnnotation',payload:{id:'note',status:'resolved'}});
  const original=structuredClone(state.annotations[0]);append({type:'removeAnnotation',payload:{id:'note'}});
  const legacy=prepareUndo(events,'u');assert.equal(legacy.payload.restoreStatus,undefined,'Old callers without initial state retain compatibility');
  for(const redo of [false,true,false]){
   const history=structuredClone(events),baseline=structuredClone(initial),operation=prepareUndo(events,'u',{redo,initialState:initial});
   assert.deepEqual(events,history);assert.deepEqual(initial,baseline);
   if(!redo)assert.equal(operation.payload.restoreStatus,'resolved');append(operation);
   assert.deepEqual(state.annotations,redo?[]:[original]);assert.deepEqual(replay(initial,events),state);
  }
 }
});

test('legacy grouped removal recovers each original status and refuses ambiguous removal histories',()=>{
 let initial=applyAction(initialState(),load);
 for(const [id,status] of [['a','resolved'],['b','open']]){initial=applyAction(initial,{id,userId:'u',type:'annotation',payload:{start:1,end:3,label:id}});initial=applyAction(initial,{type:'updateAnnotation',payload:{id,status}});}
 const event={id:'legacy-batch',userId:'u',type:'batch',payload:{actions:[{type:'removeAnnotation',payload:{id:'a'}},{type:'removeAnnotation',payload:{id:'b'}}]}};event.inverse=inverseAction(initial,event);for(const child of event.inverse.payload.actions)delete child.payload.restoreStatus;
 const history=structuredClone([event]),operation=prepareUndo([event],'u',{initialState:initial});assert.deepEqual([event],history);assert.deepEqual(applyAction(applyAction(initial,event),operation).annotations.map(note=>[note.id,note.status]).sort(),[['a','resolved'],['b','open']]);
 const ambiguous={id:'ambiguous',userId:'u',type:'batch',payload:{actions:[{type:'removeAnnotation',payload:{id:'a'}},{type:'restoreAnnotation',payload:{id:'a'}},{type:'removeAnnotation',payload:{id:'a'}}]}};ambiguous.inverse=inverseAction(initial,ambiguous);for(const child of ambiguous.inverse.payload.actions)if(child.type==='restoreAnnotation')delete child.payload.restoreStatus;
 assert.throws(()=>prepareUndo([ambiguous],'u',{initialState:initial}),/Legacy annotation status.*Review/);
});

test('generated delete undo and redo retain prior annotation status, anchor and metadata without changing DNA',()=>{
 for(const status of ['open','resolved'])for(const hidden of [false,true]){
  const initial=applyAction(initialState(),load),events=[];let state=initial;
  const append=operation=>{const event={...operation,id:`event-${events.length}`,userId:'u',revision:events.length+1};event.inverse=inverseAction(state,event);state=applyAction(state,event);events.push(event);return event;};
  append({type:'annotation',payload:{start:1,end:4,label:'Source note',color:'#123456',strand:'-',provenance:{source:{genome:'custom',chrom:'sequence',start:0,sequenceLength:8},engine:'SIMULATED'}}});
  const id=state.annotations[0].id;append({type:'updateAnnotation',payload:{id,status,hidden}});
  const original=structuredClone(state.annotations[0]),source=structuredClone(state);
  const deletion=append({type:'removeAnnotation',payload:{id}});assert.equal(deletion.inverse.payload.restoreStatus,status);assert.equal(state.annotations.length,0);
  append(prepareUndo(events,'u'));assert.deepEqual(state.annotations,[original]);
  append(prepareUndo(events,'u',{redo:true}));assert.equal(state.annotations.length,0);
  append(prepareUndo(events,'u'));assert.deepEqual(state.annotations,[original]);
  assert.equal(state.sequence,source.sequence);assert.equal(state.reference,source.reference);assert.deepEqual(state.sequenceRevision,source.sequenceRevision);assert.deepEqual(replay(initial,events),state);
  const deleted=applyAction(source,{type:'removeAnnotation',payload:{id}}),manual=applyAction(deleted,{type:'restoreAnnotation',payload:{id}});assert.equal(manual.annotations[0].status,'open');
  assert.throws(()=>applyAction(deleted,{type:'restoreAnnotation',payload:{id,restoreStatus:'deleted'}}),/Invalid annotation restoration status/);
  const removedTarget=applyAction(source,{id:'delete-bases',type:'edit',payload:{start:1,end:4,sequence:''}});
  assert.throws(()=>applyAction(removedTarget,{type:'restoreAnnotation',payload:{id,restoreStatus:status}}),/Deleted target requires an explicit new anchor/);
 }
});
test('navigation load atomically frames its destination with validated view data',()=>{
  const event={...load,payload:{...load.payload,view:{center:50000000,span:100000000,sceneLevel:'chromosome',camera:null}}};
  const result=applyAction(initialState(),event);
  assert.equal(result.view.center,50000000);
  assert.equal(result.view.span,100000000);
  assert.equal(result.view.sceneLevel,'chromosome');
  assert.equal(result.view.camera,null);
  assert.deepEqual(replay(initialState(),[event]),result);
  assert.throws(()=>applyAction(initialState(),{...event,payload:{...event.payload,view:{span:Infinity}}}),/Invalid view/);
  assert.throws(()=>applyAction(initialState(),{...event,payload:{...event.payload,view:{sceneLevel:'unknown'}}}),/Invalid scene level/);
});
test('DNA validation and reverse complement',()=>{assert.equal(reverseComplement('AACCGTN'),'NACGGTT');assert.throws(()=>dna('AXGT'));assert.equal(dna('',true),'');});
test('editing at arbitrary positions, insertion, deletion and reference retention',()=>{let s=applyAction(initialState(),load);s=applyAction(s,{type:'edit',payload:{start:8,end:8,sequence:'AAA'}});s=applyAction(s,{type:'edit',payload:{start:0,end:2,sequence:''}});assert.equal(s.sequence,'CCGGTTAAA');assert.equal(s.reference,'AACCGGTT');assert.equal(s.end,9);assert.throws(()=>applyAction(s,{type:'edit',payload:{start:100,end:101,sequence:'A'}}));});
test('annotation and reference tracks move with insertions and deletions',()=>{let s=applyAction(initialState(),load);s.tracks=[{id:'gene',features:[{start:2,end:6}]}];s=applyAction(s,{id:'a',userId:'u',type:'annotation',payload:{start:2,end:6,label:'exon'}});s=applyAction(s,{type:'edit',payload:{start:0,end:0,sequence:'AA'}});assert.deepEqual([s.annotations[0].start,s.annotations[0].end],[4,8]);assert.deepEqual([s.tracks[0].features[0].start,s.tracks[0].features[0].end],[4,8]);assert.equal(s.tracks[0].features[0].referenceStart,2);s=applyAction(s,{type:'edit',payload:{start:4,end:8,sequence:''}});assert.equal(s.annotations.length,0);});
test('every event replays deterministically and restore remains in history',()=>{const initial=initialState(),events=[load,{id:'a',type:'annotation',payload:{start:1,end:3,label:'site'}},{type:'overlay',payload:{key:'genes',enabled:false}},{type:'view',payload:{span:12,rotation:1}},{type:'edit',payload:{start:2,end:4,sequence:'TTT'}}];assert.equal(replay(initial,events).sequence,'AATTTGGTT');assert.equal(replay(initial,events,1).annotations.length,0);const target=replay(initial,events,2);events.push({type:'restore',payload:{state:target,revision:2}});assert.deepEqual(replay(initial,events),target);assert.equal(events.length,6);});
test('nonoverlapping edits rebase and overlapping edits cannot overwrite',()=>{const e={type:'edit',payload:{start:1,end:2,sequence:'AAAA'}};assert.deepEqual(transformEdit({start:5,end:7,sequence:'T'},[e]),{start:8,end:10,sequence:'T'});assert.throws(()=>transformEdit({start:1,end:4,sequence:'T'},[e]),/collaborator/);assert.throws(()=>transformEdit({start:0,end:0,sequence:'T'},[{type:'load'}]),/region changed/);});
test('view gestures retain intermediate motion, interpolate, and validate bounded ordered samples',()=>{
  const samples=[{time:100,center:10,span:100,rotation:0},{time:200,center:20,span:50,rotation:1},{time:300,center:10,span:100,rotation:0}];
  const event={type:'view',payload:{center:10,span:100,rotation:0,samples}};
  const state=applyAction(initialState(),event);
  assert.equal(state.view.span,100);
  assert.equal(gestureView(samples,100,state.view).span,50);
  assert.equal(gestureView(samples,150,state.view).span,75);
  assert.equal(gestureView(samples,300,state.view).span,100);
  assert.throws(()=>applyAction(state,{type:'view',payload:{samples:[samples[1],samples[0]]}}),/ordered/);
  assert.throws(()=>applyAction(state,{type:'view',payload:{samples:Array(257).fill(samples[0])}}),/256/);
});
