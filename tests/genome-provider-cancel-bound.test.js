import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';

async function turns(count=40){for(let i=0;i<count;i++)await new Promise(resolve=>setImmediate(resolve));}
async function fixture(run){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-provider-cancel-bound-'));
 const prior={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,now:Date.now,timeout:AbortSignal.timeout,data:process.env.BIOLENS_DATA};
 const deadlines=[],requests=[];let module,releaseCancel,cancelEntered;
 const cancelStarted=new Promise(resolve=>{cancelEntered=resolve;}),heldCancel=new Promise(resolve=>{releaseCancel=resolve;});
 let job;
 try{
  process.env.BIOLENS_DATA=directory;let now=prior.now(),serial=0;const timers=new Set();
  Date.now=()=>now;
  globalThis.setTimeout=(callback,delay,...args)=>{const id=++serial,at=now+delay;timers.add(id);queueMicrotask(()=>{if(timers.delete(id)){now=Math.max(now,at);callback(...args);}});return id;};
  globalThis.clearTimeout=id=>timers.delete(id);
  AbortSignal.timeout=delay=>{assert.equal(delay,20000,'the ORIGINAL attempt deadline must remain exactly20s');const controller=new AbortController();deadlines.push(controller);return controller.signal;};
  globalThis.fetch=async(url,{signal})=>{
   requests.push({url,signal});
   return requests.length===1?{ok:false,status:429,headers:{get:()=> '2'},body:{cancel(){cancelEntered();return heldCancel;}},json:async()=>({error:'limited'})}:{ok:true,status:200,json:async()=>({dna:'ACGT'})};
  };
  module=await import('../server/genome.js?cancel-bound='+crypto.randomUUID());
  const controller=new AbortController();job=module.ucsc('getData/sequence',{genome:'hg38',chrom:'chr1',start:0,end:4},-1,{principal:'canonical-fixture',kind:'foreground',signal:controller.signal});job.catch(()=>{});
  await cancelStarted;
  await run({module,job,controller,deadlines,requests,directory});
 }finally{
  releaseCancel();await Promise.allSettled([job]);await turns();await module?.flushReferenceCacheWrites();
  globalThis.fetch=prior.fetch;globalThis.setTimeout=prior.setTimeout;globalThis.clearTimeout=prior.clearTimeout;Date.now=prior.now;AbortSignal.timeout=prior.timeout;
  if(prior.data===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=prior.data;
  await fs.rm(directory,{recursive:true,force:true});
 }
}

test('actual UCSC retry cleanup cannot outlive its original20s attempt signal',()=>fixture(async f=>{
 assert.equal(f.deadlines.length,1);assert.equal(f.module.referenceProviderStats().active,1);
 f.deadlines[0].abort(new DOMException('Controlled original deadline','TimeoutError'));await turns();
 assert.equal(f.requests.length,2,'expired body cancellation must release its permit and allow the original retry policy');
 assert.deepEqual(await f.job,{dna:'ACGT'});assert.equal(f.deadlines.length,2);assert.equal(f.module.referenceProviderStats().active,0);assert.equal(f.module.referenceProviderStats().tasks,0);
}));

test('last subscriber abort interrupts held cleanup without retry or optional persistence',()=>fixture(async f=>{
 f.controller.abort();await assert.rejects(f.job,{name:'AbortError'});await turns();
 assert.equal(f.requests.length,1);assert.equal(f.module.referenceProviderStats().active,0,'aggregate cancellation must retire the active permit even if body.cancel never settles');assert.equal(f.module.referenceProviderStats().tasks,0);
 await f.module.flushReferenceCacheWrites();let files=[];try{files=await fs.readdir(path.join(f.directory,'cache'));}catch(error){if(error.code!=='ENOENT')throw error;}assert.deepEqual(files,[]);
}));
