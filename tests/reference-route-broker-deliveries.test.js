import test from 'node:test';
import assert from 'node:assert/strict';
import {referenceRouteBrokerFixture,flush} from './helpers/reference-route-broker-fixture.js';

test('three real route purpose demands share exact canonical source and one actual provider start',async()=>{
 const f=referenceRouteBrokerFixture();try{f.broker.deferUntil(f.clock.now()+1000);const prefetch=f.get('prefetch'),background=f.get('motif-halo'),visible=f.get('visible-sequence',{principal:'spoof',priority:'999',account:'other'});await flush();
  assert.equal(f.acquisitions.length,3);assert.equal(new Set(f.acquisitions.map(x=>x.key)).size,1);assert.deepEqual(f.acquisitions.map(x=>x.kind),['prefetch','background','foreground']);assert.ok(f.acquisitions.every(x=>x.principal==='account:canonical'));assert.equal(f.requests.length,0);
  await f.clock.advance(999);assert.equal(f.requests.length,0);await f.clock.advance(1);assert.equal(f.requests.length,1);assert.equal(f.starts.filter(x=>x.event==='start')[0].kind,'foreground');
  f.requests[0].complete();await Promise.all([prefetch.done,background.done,visible.done]);assert.ok([prefetch,background,visible].every(x=>x.res.writes[0]?.sequence==='NNNN'));assert.equal(f.stats.upstream,1);assert.equal(f.receipts.length,1);
 }finally{await f.close();}
});

test('visible route release demotes queued server demand to remaining real prefetch, without bypassing backoff',async()=>{
 const f=referenceRouteBrokerFixture();try{f.broker.deferUntil(f.clock.now()+1000);const prefetch=f.get('prefetch'),visible=f.get('visible-sequence');await flush();visible.close();await visible.done;const ordinary=f.get('transcript-flank',{chrom:'chr2'});await flush();await f.clock.advance(999);assert.equal(f.requests.length,0);await f.clock.advance(1);
  assert.equal(f.requests.length,1);assert.match(f.requests[0].url,/chrom=chr2/);assert.equal(f.starts.filter(x=>x.event==='start')[0].kind,'background');f.requests[0].complete();await ordinary.done;
  await f.clock.advance(1050);assert.equal(f.requests.length,2);assert.equal(f.starts.filter(x=>x.event==='start')[1].kind,'prefetch');f.requests[1].complete();await prefetch.done;assert.deepEqual(visible.res.writes,[]);
 }finally{await f.close();}
});

test('dropping only foreground HTTP demand never aborts still-needed shared upstream body; warm second route does not refetch',async()=>{
 const f=referenceRouteBrokerFixture();try{const background=f.get('motif-halo'),visible=f.get('visible-sequence');await f.clock.advance();assert.equal(f.requests.length,1);visible.close();await visible.done;assert.equal(f.requests[0].signal.aborted,false);f.requests[0].complete();await background.done;assert.equal(background.res.writes[0].sequence,'NNNN');assert.deepEqual(visible.res.writes,[]);
  const warm=f.get('visible-sequence');await warm.done;assert.equal(f.requests.length,1);assert.equal(f.stats.upstream,1);assert.equal(warm.res.writes[0].sourceVersion,undefined);assert.equal(warm.res.writes[0].source,'UCSC');
 }finally{await f.close();}
});

test('different exact source loci do not coalesce and arbitrary purpose cannot create trusted demand',async()=>{
 const f=referenceRouteBrokerFixture();try{const one=f.get('visible-sequence'),two=f.get('visible-sequence',{chrom:'chr2'}),invalid=f.get('priority:999');await assert.rejects(invalid.done,error=>error.status===400);await flush();assert.equal(f.acquisitions.length,2);assert.equal(new Set(f.acquisitions.map(x=>x.key)).size,2);
  one.close();two.close();await Promise.all([one.done,two.done]);assert.equal(f.requests.length,0);
 }finally{await f.close();}
});
