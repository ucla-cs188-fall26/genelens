import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

async function fixture(run){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-provider-demand-')),prior={fetch:globalThis.fetch,data:process.env.BIOLENS_DATA},jobs=[],requests=[];let complete,bodyStarted=false,module;
 try{
  process.env.BIOLENS_DATA=directory;
  globalThis.fetch=async(url,{signal})=>{requests.push({url,signal});return {ok:true,status:200,json:async()=>{bodyStarted=true;return new Promise(resolve=>{complete=()=>resolve({dna:'ACGT'});});}};};
  module=await import('../server/genome.js?demand='+crypto.randomUUID());
  const read=signal=>{const job=module.ucsc('getData/sequence',{genome:'hg38',chrom:'chr1',start:0,end:4},-1,{principal:'account:canonical-fixture',kind:'foreground',signal});job.catch(()=>{});jobs.push(job);return job;};
  const waitBody=async()=>{const deadline=Date.now()+4000;while(!bodyStarted&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));assert.equal(bodyStarted,true,'actual UCSC JSON body decode reached');};
  await run({read,requests,waitBody,complete:()=>complete(),module,directory});
 }finally{
  complete?.();await Promise.allSettled(jobs);await module?.flushReferenceCacheWrites();globalThis.fetch=prior.fetch;if(prior.data===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=prior.data;
  await fs.rm(directory,{recursive:true,force:true});
 }
}
test('actual UCSC acquisition aborts one subscriber without aborting another exact-resource reader',()=>fixture(async f=>{
 const a=new AbortController(),b=new AbortController(),first=f.read(a.signal),second=f.read(b.signal);await f.waitBody();a.abort();f.complete();
 await assert.rejects(first,{name:'AbortError'});assert.deepEqual(await second,{dna:'ACGT'});assert.equal(f.requests.length,1);assert.equal(f.requests[0].signal.aborted,false);
}));
test('actual UCSC ignored-abort body cannot publish or persist after its last subscriber releases',()=>fixture(async f=>{
 const a=new AbortController(),b=new AbortController(),first=f.read(a.signal),second=f.read(b.signal);await f.waitBody();a.abort();b.abort();f.complete();
 await assert.rejects(first,{name:'AbortError'});await assert.rejects(second,{name:'AbortError'});assert.equal(f.requests[0].signal.aborted,true);
 const deadline=Date.now()+4000;while(f.module.referenceProviderStats().tasks&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));assert.equal(f.module.referenceProviderStats().tasks,0,'ignored-abort callback fully retired before inspecting persistence');
 await f.module.flushReferenceCacheWrites();let files=[];try{files=await fs.readdir(path.join(f.directory,'cache'));}catch(error){if(error.code!=='ENOENT')throw error;}assert.deepEqual(files,[],'obsolete decoded DNA must not enter optional persistence');assert.equal(f.module.stats.upstream,1);
}));
