import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {advanceEvidenceScaleReceipt,evidenceScaleReceiptEpoch} from '../shared/evidence-scale-receipt-epoch.js';
const track={id:'SIMULATED',label:'SIMULATED source',type:'bigWig',source:'SIMULATED',features:[],units:'SIMULATED units',scaleLock:[-2,4]};
const make=()=>{const state=applyAction(initialState(),{type:'track',payload:track});return {id:'SIMULATED',initial:structuredClone(state),state,revision:0,events:[]};};
const append=(work,type,payload,id='event-'+(work.revision+1))=>{const event={id,type,payload,revision:work.revision+1};return {...work,state:applyAction(work.state,event),events:[...work.events,event],revision:event.revision};};
test('receipt prefix validates all earlier IDs/types, duplicates, truncation and history bounds',()=>{
 const work=append(append(make(),'view',{center:10}),'overlay',{key:track.id,enabled:false});assert.equal(evidenceScaleReceiptEpoch(work),work.events[1].id);
 for(const invalid of [{...work,events:[{type:'view'},work.events[1]]},{...work,events:[{...work.events[0],id:work.events[1].id},work.events[1]]},{...work,events:[work.events[1]]},{...work,revision:-1}])assert.equal(advanceEvidenceScaleReceipt(null,invalid),null);
 assert.equal(evidenceScaleReceiptEpoch(work,3),null);assert.equal(evidenceScaleReceiptEpoch(work,-1),null);
});
test('visibility/source ABA latches while same-header materialization/scale receipts preserve enabled intent',()=>{
 let work=make(),anchor=advanceEvidenceScaleReceipt(null,work);const first=anchor.epoch;
 work=append(work,'track',{...track,scaleLock:[-3,8],features:[{id:'new',value:0}],status:'partial',completeness:{complete:false},fetchedAt:'SIMULATED'});let next=advanceEvidenceScaleReceipt(anchor,work);assert.equal(next.epoch,first);anchor=next;
 work=append(append(work,'overlay',{key:track.id,enabled:false}),'overlay',{key:track.id,enabled:true});next=advanceEvidenceScaleReceipt(anchor,work);assert.notEqual(next.epoch,first);anchor=next;
 work=append(append(work,'removeTrack',{id:track.id}),'track',track);next=advanceEvidenceScaleReceipt(anchor,work);assert.notEqual(next.epoch,anchor.epoch);
});
test('canonical head mismatch or changed immutable initial source cannot masquerade as a view-only receipt',()=>{
 const work=make(),anchor=advanceEvidenceScaleReceipt(null,work),view=append(work,'view',{center:10});
 assert.ok(advanceEvidenceScaleReceipt(anchor,JSON.parse(JSON.stringify(view))));assert.equal(advanceEvidenceScaleReceipt(anchor,{...view,state:{...view.state,tracks:[{...track,units:'OTHER'}]}}),null);
 assert.equal(advanceEvidenceScaleReceipt(anchor,{...view,initial:{...view.initial,sequence:'T'}}),null);
});
