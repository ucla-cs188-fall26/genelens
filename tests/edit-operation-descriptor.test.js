import test from 'node:test';
import assert from 'node:assert/strict';

const module=()=>import('../shared/edit-operation-descriptor.js');
const input=patch=>({operationId:'op',transactionId:'typing',actorId:'actor',workspaceId:'work',source:{genome:'custom',chrom:'construct',start:1000,source:'SIMULATED',sourceVersion:'v1'},baseline:{acknowledgedRevision:7,sequenceRevision:'before'},beforeSequence:'AACGTA',splice:{start:1,end:3,sequence:'AG'},strand:'+',draftGeneration:3,mapping:{status:'mapped',beforeRevision:'before',afterRevision:'draft:op',provenance:{kind:'canonical-working-splice'}},...patch});

test('explicit repeated-base target is retained exactly without comparison inference',async()=>{
 const {createEditDescriptor,describeEdit}=await module();
 const descriptor=createEditDescriptor(input({beforeSequence:'A'.repeat(100),splice:{start:73,end:74,sequence:'T'}}));
 assert.deepEqual(descriptor.target,{domain:'working',start:73,end:74});assert.equal(descriptor.removed,'A');assert.equal(descriptor.inserted,'T');assert.equal(descriptor.lengthDelta,0);
 assert.match(describeEdit(descriptor),/Replace working base 1074 A → T/);assert.match(describeEdit(descriptor),/length unchanged/);
 assert.equal(descriptor.operationId,'op');assert.equal(descriptor.actorId,'actor');assert.equal(descriptor.workspaceId,'work');assert.equal(descriptor.draftGeneration,3);assert.equal(descriptor.persistence.state,'local-change');
});

for(const strand of ['+','-'])test(`${strand}: display orientation converts sequence presentation without converting canonical splice twice`,async()=>{
 const {createEditDescriptor,editComparison}=await module(),original=input({strand}),snapshot=structuredClone(original);
 const descriptor=createEditDescriptor(original),comparison=editComparison(descriptor);
 assert.deepEqual(descriptor.target,{domain:'working',start:1,end:3});assert.equal(descriptor.removed,'AC');assert.equal(descriptor.inserted,'AG');
 assert.equal(descriptor.display.removed,strand==='+'?'AC':'GT');assert.equal(descriptor.display.inserted,strand==='+'?'AG':'CT');
 assert.equal(comparison.strand,strand);assert.equal(comparison.before.changed,descriptor.display.removed);assert.equal(comparison.after.changed,descriptor.display.inserted);
 assert.deepEqual(original,snapshot,'builder must not mutate producer evidence');assert.ok(Object.isFrozen(descriptor));assert.ok(Object.isFrozen(descriptor.mapping.provenance));
});

test('insertions and deletions describe actual boundaries and delta including empty DNA',async()=>{
 const {createEditDescriptor,describeEdit}=await module();
 for(const [splice,phrase]of [[{start:0,end:0,sequence:'GG'},/before working base 1001/],[{start:2,end:2,sequence:'GG'},/between working bases 1002 and 1003/],[{start:6,end:6,sequence:'GG'},/after working base 1006/]]){
  const descriptor=createEditDescriptor(input({splice}));assert.equal(descriptor.lengthDelta,2);assert.match(describeEdit(descriptor),phrase);assert.match(describeEdit(descriptor),/plus 2 bases/);
 }
 const deleted=createEditDescriptor(input({splice:{start:1,end:4,sequence:''}}));assert.equal(deleted.removed,'ACG');assert.equal(deleted.lengthDelta,-3);assert.match(describeEdit(deleted),/Delete working bases 1002–1004/);assert.match(describeEdit(deleted),/minus 3 bases/);
 const empty=createEditDescriptor(input({beforeSequence:'',splice:{start:0,end:0,sequence:'AC'}}));assert.match(describeEdit(empty),/empty working sequence at origin 1000/);
});

test('comparison flanks are bounded but changed sequences and original coordinate labels remain exact',async()=>{
 const {createEditDescriptor,editComparison,EDIT_CONTEXT_BASES}=await module();
 const descriptor=createEditDescriptor(input({beforeSequence:'A'.repeat(1000),splice:{start:400,end:600,sequence:'C'.repeat(300)}}));
 const comparison=editComparison(descriptor);
 assert.equal(comparison.before.changed.length,200);assert.equal(comparison.after.changed.length,300);
 assert.equal(comparison.before.left.length,EDIT_CONTEXT_BASES);assert.equal(comparison.before.right.length,EDIT_CONTEXT_BASES);
 assert.deepEqual(comparison.before.workingInterval,{start:1400,end:1600});assert.deepEqual(comparison.after.workingInterval,{start:1400,end:1700});
 assert.equal(descriptor.inserted.length,300);assert.equal(descriptor.removed.length,200);
});

test('unknown mapping stays unavailable and local status cannot manufacture saved acknowledgment',async()=>{
 const {createEditDescriptor,withEditStatus}=await module();
 const descriptor=createEditDescriptor(input({mapping:null}));assert.equal(descriptor.mapping.status,'unavailable');assert.match(descriptor.mapping.reason,/not supplied/);
 for(const state of ['saving','sync-paused','outcome-unconfirmed','conflict']){
  const next=withEditStatus(descriptor,state);assert.equal(next.persistence.state,state);assert.deepEqual(next.target,descriptor.target);assert.equal(next.operationId,descriptor.operationId);assert.equal(descriptor.persistence.state,'local-change');
 }
 assert.throws(()=>withEditStatus(descriptor,'saved'),/acknowledg/i);assert.throws(()=>withEditStatus(descriptor,'online'),/state/i);
});

test('invalid exact splice or owner fails instead of normalizing raw input or inventing provenance',async()=>{
 const {createEditDescriptor}=await module();
 for(const patch of [{actorId:null},{workspaceId:''},{draftGeneration:-1},{splice:{start:0,end:99,sequence:'A'}},{splice:{start:2,end:1,sequence:'A'}},{splice:{start:0,end:1,sequence:'u'}},{beforeSequence:'aACGTA'},{source:{genome:'custom',chrom:'x',start:NaN}},{source:{genome:'custom',chrom:'x',start:Number.MAX_SAFE_INTEGER}},{baseline:{acknowledgedRevision:Infinity,sequenceRevision:'x'}},{mapping:{status:'mapped',beforeRevision:'different',afterRevision:'next',provenance:{kind:'splice'}}}])assert.throws(()=>createEditDescriptor(input(patch)));
});

test('minus comparison reverses and complements flanks without relabeling working coordinates as reference',async()=>{
 const {createEditDescriptor,editComparison}=await module(),descriptor=createEditDescriptor(input({beforeSequence:'AACGTT',splice:{start:1,end:3,sequence:'T'},strand:'-'})),comparison=editComparison(descriptor);
 assert.deepEqual(comparison.before,{left:'AAC',changed:'GT',right:'T',workingInterval:{start:1001,end:1003}});
 assert.deepEqual(comparison.after,{left:'AAC',changed:'A',right:'T',workingInterval:{start:1001,end:1002}});assert.equal(comparison.coordinateDomain,'working');
});
