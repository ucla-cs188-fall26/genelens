import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';
import {captureWorkingTarget,advanceWorkingTarget,resolveWorkingTarget} from '../shared/working-target.js';
const initial=initialState();
function event(work,type,payload,id='e'+(work.revision+1),userId='remote'){const entry={id,type,payload,userId,revision:work.revision+1};return {...work,state:applyAction(work.state,entry),revision:entry.revision,events:[...work.events,entry]};}
function workspace(){return event({id:'work',initial,state:initial,revision:0,events:[]},'load',{genome:'hg38',chrom:'chrA',start:1000,sequence:'ACGTACGTACGT',source:'UCSC'},'load','u');}
const selected={kind:'Selection',name:'Selected sequence',start:1002,end:1004};
const capture=(work,record=selected)=>captureWorkingTarget(work,'u',record,{start:2,end:4});
test('cached working range maps remote and own accepted edits once at nonzero origin',()=>{
 for(const actor of ['remote','u']){const before=workspace(),record=capture(before),next=event(before,'edit',{start:0,end:0,sequence:'AAA'},'insert',actor),mapped=advanceWorkingTarget(record,before,next);
  const result=resolveWorkingTarget(mapped,next,'u');assert.deepEqual(result.range,{start:5,end:7});assert.equal(result.selected.start,1005);assert.equal(result.selected.end,1007);assert.equal(advanceWorkingTarget(mapped,next,next),mapped);
 }
});
test('cached ordinary reference evidence retains immutable coordinates, not mistaken for project selection',()=>{
 const before=workspace(),feature={id:'same',kind:'genes',start:1002,end:1004,assembly:'hg38',chrom:'chrA',source:'UCSC'},next=event(before,'edit',{start:0,end:0,sequence:'AAA'});
 const result=resolveWorkingTarget(advanceWorkingTarget(capture(before,feature),before,next),next,'u');assert.deepEqual(result.range,{start:5,end:7});assert.deepEqual(result.selected,feature);
});
test('cached marked annotation re-resolves project and reference identities rather than generic id matching',()=>{
 for(const reference of [false,true]){
  let before=workspace();before=event(before,'annotation',reference?{kind:'highlight',anchor:{domain:'reference',kind:'interval',assembly:'hg19',contig:'chr11',start:500,end:520},label:'Reference'}:{kind:'highlight',start:2,end:4,label:'Project'},'annotation');
  const marker=markAnnotationInspection(before.state.annotations[0],'work'),next=event(before,'edit',{start:0,end:0,sequence:'AAA'});
  const result=resolveWorkingTarget(advanceWorkingTarget(capture(before,marker),before,next),next,'u');
  assert.equal(result.selected.inspectionTarget.annotationId,'annotation');assert.equal(result.selected.start,reference?500:1005);assert.equal(result.selected.chrom,reference?'chr11':'chrA');assert.equal(result.selected.genome,reference?'hg19':'hg38');
 }
});
test('cached target maps real batch then inverse undo and redo without cumulative remapping',()=>{
 const before=workspace(),record=capture(before),batch={id:'batch',type:'batch',payload:{actions:[{type:'edit',payload:{start:0,end:0,sequence:'AA'}},{type:'edit',payload:{start:1,end:1,sequence:'T'}}]},userId:'remote'};
 const next=event(before,batch.type,batch.payload,batch.id),mapped=advanceWorkingTarget(record,before,next);assert.deepEqual(resolveWorkingTarget(mapped,next,'u').range,{start:5,end:7});
 const inverse=inverseAction(before.state,batch),undone=event(next,inverse.type,inverse.payload,'undo'),restored=advanceWorkingTarget(mapped,next,undone);assert.deepEqual(resolveWorkingTarget(restored,undone,'u').range,{start:2,end:4});
 const redone=event(undone,batch.type,batch.payload,'redo');assert.deepEqual(resolveWorkingTarget(advanceWorkingTarget(restored,undone,redone),redone,'u').range,{start:5,end:7});
});
test('deleted/replaced cached targets require an explicit new choice, not guessed endpoints',()=>{
 const before=workspace(),record=capture(before);
 for(const next of [event(before,'edit',{start:2,end:4,sequence:''}),event(before,'load',{genome:'custom',chrom:'new',start:0,sequence:'AAAA',source:'Custom'}),event(before,'restore',{state:before.state,revision:before.revision})])assert.equal(advanceWorkingTarget(record,before,next).status,'unavailable');
});
test('cached target recovers skipped inactive-workspace history through verified original prefix and rejects other owners',()=>{
 const before=workspace(),next=event(before,'edit',{start:0,end:0,sequence:'AAA'}),record=capture(before);
 assert.deepEqual(resolveWorkingTarget(record,next,'u').range,{start:5,end:7});assert.equal(resolveWorkingTarget(record,next,'other').status,'unavailable');
 const replaced={...next,events:[{...next.events[0],id:'different-prefix'},next.events[1]]};assert.equal(resolveWorkingTarget(record,replaced,'u').status,'unavailable');
});
test('unequal interior replacement cannot turn a disjoint surviving target into an editable bounding interval',()=>{
 const before=workspace(),record=captureWorkingTarget(before,'u',selected,{start:2,end:8}),next=event(before,'edit',{start:4,end:6,sequence:'TTT'});
 assert.equal(resolveWorkingTarget(advanceWorkingTarget(record,before,next),next,'u').status,'unavailable');
 const inserted=event(before,'edit',{start:4,end:4,sequence:'TTT'}),included=resolveWorkingTarget(advanceWorkingTarget(record,before,inserted),inserted,'u');assert.deepEqual(included.range,{start:2,end:11},'Established affinity includes interior insert');
 const removed=event(before,'edit',{start:4,end:6,sequence:''}),joined=resolveWorkingTarget(advanceWorkingTarget(record,before,removed),removed,'u');assert.deepEqual(joined.range,{start:2,end:6},'Deleted source gaps may still join contiguously in project space');
});
test('capture accepts actual pending editor strand without adopting stale saved view or invalid override',()=>{
 const work=workspace(),record=captureWorkingTarget(work,'u',selected,{start:2,end:4},{strand:'-'});
 assert.equal(record.selection.strand,'-');assert.equal(record.strand,'-');assert.equal(work.state.view.strand,undefined);
 assert.equal(captureWorkingTarget(work,'u',selected,{start:2,end:4},{strand:'invalid'}).status,'unavailable');
 const unresolved=captureWorkingTarget(work,'u',selected,{start:-1,end:4},{strand:'-'});
 assert.equal(unresolved.status,'unavailable');assert.equal(unresolved.strand,'-');assert.equal(unresolved.workspaceId,work.id);
});
