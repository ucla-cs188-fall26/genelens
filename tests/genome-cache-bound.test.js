import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

test('UCSC warm disk hydration is bounded; expired replacements preserve other retained entries and pending coalescing', async () => {
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-cache-bound-'));
  const priorData=process.env.BIOLENS_DATA, priorFetch=globalThis.fetch;
  const endpoint='getData/sequence',params=i=>({genome:'hg38',chrom:'chr1',start:i*4,end:i*4+4});
  const file=i=>path.join(directory,'cache',crypto.createHash('sha256').update('https://api.genome.ucsc.edu/'+endpoint+'?'+Object.entries(params(i)).map(([k,v])=>k+'='+encodeURIComponent(v)).join(';')).digest('hex')+'.json');
  const value=(i,version)=>({...params(i),dna:'ACGT',version});
  const write=(i,version,time=Date.now())=>fs.writeFile(file(i),JSON.stringify({time,value:value(i,version)}));
  process.env.BIOLENS_DATA=directory;
  let upstream=0;
  globalThis.fetch=async()=>{upstream++;return {ok:true,status:200,json:async()=>value(129,'network')};};
  let flush=async()=>{};
  try {
    await fs.mkdir(path.join(directory,'cache'));
    const oldTime=Date.now()-60000;
    await Promise.all(Array.from({length:130},(_,i)=>write(i,'original',oldTime)));
    const {ucsc,flushReferenceCacheWrites}=await import('../server/genome.js?disk-bound-regression');flush=flushReferenceCacheWrites;
    for(let i=0;i<130;i++) assert.deepEqual(await ucsc(endpoint,params(i)),value(i,'original'));
    assert.equal(upstream,0);
    // All disk files change: the first two must have been evicted, while recent
    // keys remain the original exact cached payload. No cache internals exported.
    await Promise.all(Array.from({length:130},(_,i)=>write(i,'disk-new')));
    assert.equal((await ucsc(endpoint,params(129))).version,'original');
    assert.equal((await ucsc(endpoint,params(0))).version,'disk-new');
    assert.equal((await ucsc(endpoint,params(1))).version,'disk-new');
    // At capacity, replacing expired key129 through disk must not evict key4,
    // the oldest retained key after the two preceding hydration insertions.
    assert.equal((await ucsc(endpoint,params(129),10000)).version,'disk-new');
    assert.equal((await ucsc(endpoint,params(4))).version,'original');
    assert.equal(upstream,0);
    // Replace the same resident key through upstream as well. Concurrent misses
    // must still share one fetch; ttl -1 intentionally expires both cache tiers.
    const results=await Promise.all([ucsc(endpoint,params(129),-1),ucsc(endpoint,params(129),-1)]);
    assert.equal(upstream,1);
    assert.deepEqual(results,[value(129,'network'),value(129,'network')]);
    assert.equal(results[0],results[1]);
    assert.equal((await ucsc(endpoint,params(4))).version,'original');
    assert.deepEqual(await ucsc(endpoint,params(129)),value(129,'network'));
  } finally {
    await flush();
    globalThis.fetch=priorFetch;
    if(priorData===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=priorData;
    await fs.rm(directory,{recursive:true,force:true});
  }
});
