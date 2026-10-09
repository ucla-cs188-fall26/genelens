import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction,prepareUndo,replay} from '../shared/model.js';

const imported=id=>({id,source:'User import',kind:'custom',features:[{id:`${id}-record`,start:10,end:20,anchor:{assembly:'mm39',contig:id,start0:10,end0:20}}]});
function record(state,events,event){
  event={userId:'owner',...event};
  event.inverse=inverseAction(state,event);
  const next=applyAction(state,event);events.push(event);return next;
}
test('two-contig import is one reversible decision without replacing working DNA or unrelated evidence',()=>{
  const initial={...initialState(),sequence:'ACGT',reference:'ACGT',tracks:[{id:'existing',features:[]}],trackIntents:[{id:'existing'}]};
  const events=[];
  let state=record(initial,events,{id:'import',type:'batch',payload:{actions:['chr1','chr2'].map(id=>({type:'track',payload:imported(id)}))}});
  const accepted=structuredClone(state);
  assert.equal(events[0].inverse.type,'batch');
  state=record(state,events,{id:'undo',...prepareUndo(events,'owner')});
  assert.deepEqual(state.tracks,initial.tracks);
  assert.deepEqual(state.trackIntents,initial.trackIntents);
  assert.equal(state.sequence,initial.sequence);
  assert.equal(state.reference,initial.reference);
  assert.equal(Object.hasOwn(state.overlays,'chr1'),false);
  assert.equal(Object.hasOwn(state.overlays,'chr2'),false);
  state=record(state,events,{id:'redo',...prepareUndo(events,'owner',{redo:true})});
  assert.deepEqual(state,accepted);
  state=record(state,events,{id:'undo-again',...prepareUndo(events,'owner')});
  assert.deepEqual(state.tracks,initial.tracks);
  assert.deepEqual(replay(initial,events),state);
});
test('import undo/redo retains explicit hidden visibility without touching other overlays',()=>{
  const initial=initialState(),events=[];
  let state=record(initial,events,{id:'import',type:'track',payload:imported('chr1')});
  state=record(state,events,{id:'hide',type:'overlay',payload:{key:'chr1',enabled:false}});
  const accepted=structuredClone(state);
  state=record(state,events,{id:'undo',...prepareUndo(events,'owner')});
  state=record(state,events,{id:'redo',...prepareUndo(events,'owner',{redo:true})});
  assert.deepEqual(state,accepted);
  state=record(state,events,{id:'undo-again',...prepareUndo(events,'owner')});
  assert.equal(state.tracks.length,0);
});
test('provider tracks and replacement imports do not acquire an unsafe generic inverse',()=>{
  const state=initialState();
  assert.equal(inverseAction(state,{type:'track',payload:{id:'provider',features:[]}}),null);
  state.tracks=[imported('chr1')];
  assert.equal(inverseAction(state,{type:'track',payload:imported('chr1')}),null);
});

test('removal undo restores exact imported position, intent metadata and absent overlay across redo and replay',()=>{
 const track=imported('middle'),initial={...initialState(),tracks:[{id:'before',features:[]},track,{id:'after',features:[]}],trackIntents:[{id:'before',extra:'unrelated'}, {id:'middle',enabled:false,source:'User import',customIntent:{keep:'exact'},features:['legacy intent metadata']},{id:'after',extra:'also retained'}]};
 const events=[];let state=record(initial,events,{id:'remove',type:'removeTrack',payload:{id:'middle'}});const removed=structuredClone(state);
 state=record(state,events,{id:'undo-remove',...prepareUndo(events,'owner')});assert.deepEqual(state,initial);
 state=record(state,events,{id:'redo-remove',...prepareUndo(events,'owner',{redo:true})});assert.deepEqual(state,removed);
 state=record(state,events,{id:'undo-remove-again',...prepareUndo(events,'owner')});assert.deepEqual(state,initial);
 assert.deepEqual(replay(initial,JSON.parse(JSON.stringify(events))),state);
});

const replacement=id=>({id:'collaborator-batch',userId:'collaborator',type:'batch',payload:{actions:[{type:'batch',payload:{actions:[{type:'track',payload:{...imported(id),label:'New collaborator record'}}]}}]}});
test('undo creation cannot delete a collaborator replacement hidden in nested batch',()=>{
 const events=[];let state=record(initialState(),events,{id:'import',type:'track',payload:imported('target')});
 state=record(state,events,replacement('target'));assert.throws(()=>prepareUndo(events,'owner'),/conflicts/);assert.equal(state.tracks[0].label,'New collaborator record');
});
test('undo removal and direct restoration cannot overwrite a collaborator replacement',()=>{
 const initial={...initialState(),tracks:[imported('target')],trackIntents:[{id:'target'}]},events=[];
 let state=record(initial,events,{id:'remove',type:'removeTrack',payload:{id:'target'}});const inverse=structuredClone(events[0].inverse);
 state=record(state,events,replacement('target'));assert.throws(()=>prepareUndo(events,'owner'),/conflicts/);assert.throws(()=>applyAction(state,inverse),/conflicts/);assert.equal(state.tracks[0].label,'New collaborator record');
});
for(const operation of ['creation','removal'])test(`redo ${operation} cannot overwrite or delete a nested collaborator replacement`,()=>{
 const initial=operation==='creation'?initialState():{...initialState(),tracks:[imported('target')],trackIntents:[{id:'target'}]},events=[];
 let state=record(initial,events,{id:'original',type:operation==='creation'?'track':'removeTrack',payload:operation==='creation'?imported('target'):{id:'target'}});
 state=record(state,events,{id:'undo',...prepareUndo(events,'owner')});state=record(state,events,replacement('target'));
 assert.throws(()=>prepareUndo(events,'owner',{redo:true}),/conflicts/);assert.equal(state.tracks[0].label,'New collaborator record');
});
test('restoration validates metadata and keeps unrelated later tracks intact',()=>{
 const initial={...initialState(),tracks:[imported('target')],trackIntents:[{id:'target',special:true}],overlays:{...initialState().overlays,target:false}},remove={type:'removeTrack',payload:{id:'target'}},inverse=inverseAction(initial,remove),removed=applyAction(initial,remove);
 for(const patch of [{index:-1},{index:2},{intentIndex:2},{intent:{id:'other'}},{intentsPresent:false},{overlayValue:'false'},{schema:2}])assert.throws(()=>applyAction(removed,{...inverse,importRestore:{...inverse.importRestore,...patch}}),/Invalid/);
 const withOther=applyAction(removed,{type:'track',payload:{id:'other',features:[],label:'Keep me'}}),restored=applyAction(withOther,inverse);
 assert.deepEqual(restored.tracks.map(track=>track.id),['target','other']);assert.deepEqual(restored.trackIntents[0],initial.trackIntents[0]);assert.equal(restored.overlays.target,false);assert.equal(restored.tracks[1].label,'Keep me');
});
