import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction,transformEdit} from '../shared/model.js';
import {canonicalHistoryEdit} from '../shared/canonical-history-edit.js';

function fixture(payload={start:2,end:4,sequence:'T'}){
 const initial=initialState(),load={id:'load',revision:1,type:'load',payload:{genome:'custom',chrom:'history',start:100,sequence:'AACCGGTT',source:'SIMULATED'}};
 const before=applyAction(initial,load),event={id:'edit',revision:2,userId:'actor',type:'edit',payload};event.inverse=inverseAction(before,event);
 return {initial,events:[load,event],eventId:'edit'};
}

for(const strand of ['+','-'])test(`${strand}: history uses exact canonical event prefix and inverse, not transient intended-edit coordinates`,()=>{
 const f=fixture(),original=JSON.stringify(f),result=canonicalHistoryEdit({...f,strand});
 assert.equal(result.status,'ready');assert.equal(result.schema,'biolens-canonical-history-edit/1');assert.equal(result.operationId,'edit');assert.equal(result.revision,2);
 assert.deepEqual(result.before.workingInterval,{start:102,end:104});assert.deepEqual(result.after.workingInterval,{start:102,end:103});
 assert.equal(result.before.changed,strand==='-'?'GG':'CC');assert.equal(result.after.changed,strand==='-'?'A':'T');
 assert.deepEqual(result.counts,{removed:2,inserted:1,delta:-1});assert.equal(result.persistence,'recorded-event');
 assert.equal(Object.hasOwn(result,'draftGeneration'),false);assert.equal(Object.hasOwn(result,'mapping'),false);assert.equal(JSON.stringify(f),original);
});

test('historical insertion boundary and deletion are exact even in repeated bases',()=>{
 for(const payload of [{start:2,end:2,sequence:'AA'},{start:2,end:4,sequence:''}]){
  const result=canonicalHistoryEdit(fixture(payload));assert.equal(result.status,'ready');assert.equal(result.before.workingInterval.start,102);assert.equal(result.before.workingInterval.end,100+payload.end);assert.equal(result.counts.inserted,payload.sequence.length);
 }
});

test('changed earlier prefix, duplicate event IDs, invalid payload and conflicting recorded inverse fail closed',()=>{
 const f=fixture();
 for(const input of [
  {...f,eventId:'absent'}, {...f,events:[...f.events,f.events[1]]},
  {...f,events:[f.events[0],{...f.events[1],payload:{start:2,end:99,sequence:'A'}}]},
  {...f,events:[f.events[0],{...f.events[1],inverse:{type:'edit',payload:{start:2,end:3,sequence:'AA'}}}]},
  {...f,events:[{...f.events[0],payload:{...f.events[0].payload,sequence:'AATTGGTT'}},f.events[1]]},
 ])assert.equal(canonicalHistoryEdit(input).status,'unavailable');
});

test('absent historical orientation/revision/inverse remain explicitly absent, not fabricated draft metadata',()=>{
 const f=fixture(),event={...f.events[1]};delete event.inverse;delete event.revision;delete event.payload.strand;
 const result=canonicalHistoryEdit({...f,events:[f.events[0],event]});assert.equal(result.status,'ready');assert.equal(result.revision,null);assert.equal(result.recordedStrand,null);assert.equal(result.inverseEvidence,'reconstructed-from-prefix');assert.equal(result.strand,'+');
});

test('canonical transformed event is explained at its actual prefix location, not original local intent',()=>{
 const f=fixture(),remote={id:'remote',revision:2,type:'edit',payload:{start:0,end:0,sequence:'AA'}},before=applyAction(applyAction(f.initial,f.events[0]),remote);
 const event={...f.events[1],revision:3,payload:transformEdit(f.events[1].payload,[remote])};event.inverse=inverseAction(before,event);
 const result=canonicalHistoryEdit({...f,events:[f.events[0],remote,event]});assert.equal(result.status,'ready');assert.equal(result.revision,3);assert.deepEqual(result.before.workingInterval,{start:104,end:106});assert.equal(result.before.changed,'CC');
});
