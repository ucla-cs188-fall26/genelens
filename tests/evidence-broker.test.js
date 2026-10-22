import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
test('broker deduplicates concurrent demand, retains unsupported types and terminal partial results',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-evidence-'));
 const previousData=process.env.BIOLENS_DATA,previousFetch=globalThis.fetch;
 process.env.BIOLENS_DATA=directory;const calls=[];
 globalThis.fetch=async url=>{calls.push(String(url));return {ok:true,json:async()=>String(url).includes('list/chromosomes')?{chromosomes:{chr1:1000}}:String(url).includes('list/tracks')?{hg38:{signal:{type:'bigWig',shortLabel:'Signal'},alignment:{type:'bam'}}}:{signal:[{start:10,end:11,value:-2}],maxItemsLimit:true}};};
 let flush=async()=>{};
 try{
  const {catalog,trackData,flushReferenceCacheWrites}=await import('../server/genome.js?evidence-test');flush=flushReferenceCacheWrites;
  const [a,b]=await Promise.all([catalog('hg38'),catalog('hg38')]);
  assert.deepEqual(a,b);assert.equal(calls.length,1);assert.equal(a.length,2);
  const result=await trackData('hg38','chr1',10,11,'signal');
  assert.equal(result.status,'partial');assert.match(result.completeness.limitation,/Minimum-width/);
  assert.equal(result.features[0].value,-2);assert.equal(result.features[0].geometry,'signal');
  const unsupported=await trackData('hg38','chr1',10,11,'alignment');
  assert.equal(unsupported.status,'unsupported');assert.equal(calls.length,3);
 }finally{await flush();globalThis.fetch=previousFetch;if(previousData===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=previousData;await fs.rm(directory,{recursive:true,force:true});}
});
