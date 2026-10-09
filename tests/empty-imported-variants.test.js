import test from 'node:test';
import assert from 'node:assert/strict';
import {collectImportedVariants} from '../shared/variant-consequences.js';
test('empty variant collections share only frozen empty values; enabled nonempty order/source stays exact',()=>{
 const empty=collectImportedVariants([]);assert.ok(Object.isFrozen(empty));assert.ok(Object.isFrozen(empty.records));assert.ok(Object.isFrozen(empty.samples));
 const a={id:'a',genotype:{sample:'z'}},b={id:'b',genotype:{sample:'a'}},tracks=[{id:'first',kind:'variants',features:[{details:{variantRecords:[a,b,a]}}]}];
 for(const track of [{...tracks[0],enabled:false},{...tracks[0],visible:false},{id:'none',features:[{start:0,end:1}]}])assert.equal(collectImportedVariants([track]),empty);
 assert.equal(collectImportedVariants(tracks,{first:false}),empty);assert.equal(collectImportedVariants(tracks,{variants:false}),empty);
 const full=collectImportedVariants(tracks);assert.deepEqual(full.records,[a,b,a].map(v=>({...v,sourceTrack:'first'})));assert.deepEqual(full.samples,['a','z']);assert.notEqual(full,empty);assert.notEqual(collectImportedVariants(tracks),full);assert.deepEqual(a,{id:'a',genotype:{sample:'z'}});
 assert.equal(collectImportedVariants([]),empty);assert.throws(()=>empty.records.push(a));
});
