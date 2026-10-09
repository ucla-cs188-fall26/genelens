import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completeEvidence } from '../server/evidence-completion.js';
import { coreTrackPreset } from '../server/genome.js';
test('core preset includes reference context but never chooses a tissue assay or array measurement', () => {
  const tracks = ['ncbiRefSeqCurated','phastCons100way','wgEncodeReg4MarkH3k27acAllHeart','epicV2illuminaMethylation'].map(id => ({ id, compatibility: { state: 'available' } }));
  assert.deepEqual(coreTrackPreset(tracks).map(track => track.id), ['ncbiRefSeqCurated', 'phastCons100way']);
});
test('capped source completes with distinct co-located records and overlapping records deduplicated', async () => {
  const shared = { start: 1, end: 9, name: 'across' };
  const result = await completeEvidence(0, 10, async (start, end) => end - start === 10 ? { rows: [shared], truncated: true } : { rows: [shared, { start: 2, end: 3, name: start ? 'second' : 'first' }], truncated: false });
  assert.equal(result.truncated, false);
  assert.equal(result.rows.length, 3);
  assert.equal(result.completionRequests, 3);
});
test('persistent cap stays explicitly partial within bounded budget; failed child retains retrieved parent', async () => {
  let calls = 0;
  const result = await completeEvidence(0, 1000, async () => { calls++; return { rows: [{ start: 1, end: 2 }], truncated: true }; });
  assert.equal(calls, 7); assert.equal(result.truncated, true);
  let requests = 0;
  const failed = await completeEvidence(0, 10, async () => { if (requests++) throw new Error('network unavailable'); return { rows: [{ start: 1, end: 2 }], truncated: true }; });
  assert.equal(failed.rows.length, 1); assert.equal(failed.truncated, true); assert.match(failed.completionError, /network/);
});

test('unknown parent cannot conceal conflicting known child snapshots',async()=>{
 const parent={start:0,end:10,name:'original'};
 const result=await completeEvidence(0,10,async(start,end)=>({response:end-start===10?{}:{dataTime:start===0?'v1':'v2'},fetchedAt:'time-'+start+'-'+end,rows:[end-start===10?parent:{start,end}],truncated:end-start===10}));
 assert.deepEqual(result.rows,[parent]);assert.equal(result.truncated,true);assert.match(result.completionError,/Source version changed/);assert.equal(result.versionStatus,'conflicting');assert.equal(result.sourceVersion,null);assert.deepEqual(result.sourceVersions,['v1','v2']);assert.equal(result.rowProvenance[0].fetchedAt,'time-0-10');assert.equal(result.completionRequests,3);
});

test('nested unknown parents propagate all observed versions and preserve original fallback',async()=>{
 let calls=0;
 const result=await completeEvidence(0,16,async(start,end)=>{calls++;return {response:end-start>4?{}:{dataTime:start<8?'v1':'v2'},rows:[{start,end}],truncated:end-start>4,fetchedAt:'retrieved-'+calls};});
 assert.equal(calls,7);assert.equal(result.completionRequests,7);assert.equal(result.truncated,true);assert.equal(result.versionStatus,'conflicting');assert.deepEqual(result.rows,[{start:0,end:16}]);assert.deepEqual(result.sourceVersions,['v1','v2']);assert.equal(result.rowProvenance[0].fetchedAt,'retrieved-1');
});

test('same-version child rows retain separate times and duplicate occurrence provenance',async()=>{
 const across={start:1,end:9,name:'across'},left={start:1,end:2,name:'left'},right={start:8,end:9,name:'right'};
 const result=await completeEvidence(0,10,async(start,end)=>({response:{dataTime:'v1'},fetchedAt:end-start===10?'parent':start===0?'left-time':'right-time',rows:end-start===10?[across]:start===0?[across,across,left]:[across,right],truncated:end-start===10}));
 assert.equal(result.truncated,false);assert.equal(result.versionStatus,'consistent');assert.equal(result.rows.length,4);assert.equal(result.rows.filter(row=>row.name==='across').length,2);
 const origins=result.rows.map((row,index)=>({name:row.name,...result.rowProvenance[index]}));
 assert.equal(origins.find(row=>row.name==='left').fetchedAt,'left-time');assert.equal(origins.find(row=>row.name==='right').fetchedAt,'right-time');
 const duplicates=origins.filter(row=>row.name==='across');assert.deepEqual(duplicates[0].retrievals.map(item=>item.fetchedAt),['left-time','right-time']);assert.deepEqual(duplicates[1].retrievals.map(item=>item.fetchedAt),['left-time']);
 assert.ok(origins.every(origin=>origin.sourceVersion==='v1'));assert.deepEqual(result.retrievals.map(item=>item.fetchedAt),['parent','left-time','right-time']);
});

test('unknown snapshots remain explicitly unverified; failed child counts and retains parent provenance',async()=>{
 const result=await completeEvidence(0,10,async(start,end)=>({response:{},rows:[{start,end}],fetchedAt:'time-'+start,truncated:end-start===10}));
 assert.equal(result.versionStatus,'unverified');assert.equal(result.sourceVersion,null);assert.equal(result.truncated,false);assert.ok(result.rowProvenance.every(origin=>origin.sourceVersion===null));
 let calls=0;const failed=await completeEvidence(0,10,async()=>{if(calls++)throw Error('offline');return {response:{dataTime:'v1'},rows:[{start:0,end:10}],fetchedAt:'original-time',truncated:true};});
 assert.equal(failed.completionRequests,2);assert.equal(failed.truncated,true);assert.equal(failed.rowProvenance[0].fetchedAt,'original-time');assert.equal(failed.rowProvenance[0].sourceVersion,'v1');assert.match(failed.completionError,/offline/);
});
