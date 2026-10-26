import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshotRecordIndex,snapshotRecordPage} from '../src/snapshot-record-pages.js';

test('index aliases original arrays without reading occurrences; page seeks only100 requested positions',()=>{
 let reads=0;const original=Array.from({length:1001},(_,index)=>({id:'duplicate',index})),features=new Proxy(original,{get(target,key,receiver){if(/^(0|[1-9][0-9]*)$/.test(String(key)))reads++;return Reflect.get(target,key,receiver);}}),track={id:'original',features},index=snapshotRecordIndex([{features:[]},track,{features:[]}]);assert.equal(reads,0);assert.ok(index.entries[1].features===features);assert.equal(index.count,1001);const page=snapshotRecordPage(index,5);assert.equal(reads,100);assert.equal(page.length,100);assert.ok(page[0].feature===original[500]);assert.ok(page[99].feature===original[599]);const last=snapshotRecordPage(index,10);assert.equal(reads,101);assert.ok(last[0].feature===original[1000]);
});
test('empty sources and duplicate original references are neither fabricated nor deduplicated',()=>{
 assert.deepEqual(snapshotRecordPage(snapshotRecordIndex([]),0),[]);const repeated={id:'same'},features=[repeated,repeated],index=snapshotRecordIndex([{id:'same',features},{id:'same',features}]);assert.equal(index.count,4);const page=snapshotRecordPage(index,0);assert.deepEqual(page.map(row=>row.position),[0,1,2,3]);assert.ok(page.every(row=>row.feature===repeated));assert.deepEqual(page.map(row=>row.entry.trackIndex),[0,0,1,1]);
});
