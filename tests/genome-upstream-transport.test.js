import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';

// The actual registered root error boundary, without importing index.js and
// opening a server. This establishes the caller-visible status, not just an
// assertion about an unconsumed error property.
const index=await fs.readFile(new URL('../server/index.js',import.meta.url),'utf8');
const boundary=index.match(/app\.use\((\(err, req, res, next\) => \{[\s\S]*?\n\})\);\r?\n(?:markStartupStage\('listen-request'\);\r?\n)?server\.listen/);
assert.ok(boundary,'exact root error boundary is available');
const rootErrorBoundary=vm.runInNewContext(`(${boundary[1]})`,{console:{error(){}}});
function rootResponse(error){let status,body;const response={status(value){status=value;return this;},json(value){body=value;return this;}};rootErrorBoundary(error,{path:'/api/track'},response,()=>assert.fail('terminal error boundary'));return {status,body};}

async function fixture(run){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-upstream-transport-'));
 const prior={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,now:Date.now,data:process.env.BIOLENS_DATA};
 const waits=[],requests=[];
 let responder,flush=async()=>{};
 try{
  process.env.BIOLENS_DATA=directory;
  // Execute real dispatch-time eligibility, including cancellation of an older
  // scheduled wake. Advancing the clock is required: an instant callback at an
  // unchanged Date.now() is not an elapsed provider pacing/backoff interval.
  let virtualNow=prior.now(),timerId=0;const timers=new Map();Date.now=()=>virtualNow;
  globalThis.setTimeout=(callback,delay,...args)=>{waits.push(delay);const id=++timerId,at=virtualNow+delay;timers.set(id,true);queueMicrotask(()=>{if(timers.delete(id)){virtualNow=Math.max(virtualNow,at);callback(...args);}});return id;};
  globalThis.clearTimeout=id=>timers.delete(id);
  globalThis.fetch=async(url,options)=>{requests.push({url,options});return responder(requests.length,options);};
  const {ucsc,flushReferenceCacheWrites}=await import(`../server/genome.js?transport=${crypto.randomUUID()}`);flush=flushReferenceCacheWrites;
  const params={genome:'hg38',chrom:'chr1',start:0,end:4};
  const read=()=>ucsc('getData/sequence',params);
  const cacheFiles=async()=>{await flush();try{return await fs.readdir(path.join(directory,'cache'));}catch(error){if(error.code==='ENOENT')return [];throw error;}};
  const seedCache=async value=>{const url='https://api.genome.ucsc.edu/getData/sequence?genome=hg38;chrom=chr1;start=0;end=4';await fs.mkdir(path.join(directory,'cache'),{recursive:true});await fs.writeFile(path.join(directory,'cache',crypto.createHash('sha256').update(url).digest('hex')+'.json'),JSON.stringify({time:Date.now(),value}));};
  await run({read,requests,waits,cacheFiles,seedCache,respond(fn){responder=fn;}});
 }finally{
  await flush();
  globalThis.fetch=prior.fetch;globalThis.setTimeout=prior.setTimeout;globalThis.clearTimeout=prior.clearTimeout;Date.now=prior.now;
  if(prior.data===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=prior.data;
  await fs.rm(directory,{recursive:true,force:true});
 }
}
const success=()=>({ok:true,status:200,json:async()=>({dna:'ACGT'})});
const brokenBody=(status=200,ErrorType=TypeError)=>({ok:status<400,status,headers:{get:()=>null},json:async()=>{throw new ErrorType('upstream body terminated');}});

test('actual UCSC successful-status body transport failure retries within coalesced request and caches only success',()=>fixture(async f=>{
 f.respond(attempt=>attempt===1?brokenBody():success());
 const [first,duplicate]=await Promise.all([f.read(),f.read()]);
 assert.deepEqual(first,{dna:'ACGT'});assert.equal(first,duplicate);assert.equal(f.requests.length,2);
 assert.ok(f.waits[1]>=1900,'retry still crosses upstream backoff/pacing');
 assert.equal((await f.cacheFiles()).length,1);await f.read();assert.equal(f.requests.length,2,'successful response is cached');
}));

for(const mode of ['fetch','body','timeout'])test(`actual UCSC exhausted ${mode} transport is finite, uncached and gateway-classified by root`,()=>fixture(async f=>{
 f.respond(()=>{if(mode==='fetch')throw TypeError('fetch failed');if(mode==='timeout')throw new DOMException('upstream deadline','TimeoutError');return brokenBody();});
 let failure;try{await f.read();assert.fail('failed transport must reject');}catch(error){failure=error;}
 assert.equal(f.requests.length,3);assert.deepEqual(await f.cacheFiles(),[]);
 assert.equal(rootResponse(failure).status,mode==='timeout'?504:502);
 assert.match(rootResponse(failure).body.error,/UCSC transport/);
 assert.ok(f.waits.some(delay=>delay>=3900),'final attempt retains bounded backoff');
 // A failed pending identity is removed, not cached as successful evidence.
 f.respond(success);assert.deepEqual(await f.read(),{dna:'ACGT'});assert.equal(f.requests.length,4);
}));

test('malformed successful JSON is one nonretryable provider-data failure, never cached or mislabeled invalid request',()=>fixture(async f=>{
 f.respond(()=>brokenBody(200,SyntaxError));let failure;
 try{await f.read();assert.fail('malformed JSON must reject');}catch(error){failure=error;}
 assert.equal(f.requests.length,1);assert.equal(rootResponse(failure).status,422);assert.match(failure.message,/malformed JSON/);assert.deepEqual(await f.cacheFiles(),[]);
}));

for(const status of [400,403,429,503,504])test(`non-JSON upstream HTTP${status} preserves request/access or gateway classification`,()=>fixture(async f=>{
 f.respond(()=>brokenBody(status,SyntaxError));let failure;
 try{await f.read();assert.fail('upstream error must reject');}catch(error){failure=error;}
 assert.equal(f.requests.length,[429,503,504].includes(status)?3:1);
 assert.equal(rootResponse(failure).status,status<500?status:status===504?504:502);
 assert.deepEqual(await f.cacheFiles(),[]);
}));

for(const value of [null,false,0,'primitive',[],[{}]])test(`successful ${JSON.stringify(value)} JSON cannot become cached evidence`,()=>fixture(async f=>{
 f.respond(()=>({ok:true,status:200,json:async()=>value}));let failure;
 try{await f.read();assert.fail('invalid envelope must reject');}catch(error){failure=error;}
 assert.equal(f.requests.length,1);assert.equal(rootResponse(failure).status,422);assert.match(failure.message,/invalid JSON envelope/);assert.deepEqual(await f.cacheFiles(),[]);
 f.respond(success);assert.deepEqual(await f.read(),{dna:'ACGT'});assert.equal(f.requests.length,2,'invalid value never enters memory or pending success cache');
}));

for(const value of [null,[],42])test(`invalid disk JSON envelope ${JSON.stringify(value)} is ignored instead of hydrated`,()=>fixture(async f=>{
 await f.seedCache(value);f.respond(success);assert.deepEqual(await f.read(),{dna:'ACGT'});assert.equal(f.requests.length,1);
}));

for(const value of [{chromosomes:{chr1:248956422}},{hg38:{track:{type:'bigBed'}}},{fields:[{name:'chrom'}]},{track:[{start:0,end:4}],dataTime:'v1'},{search:[]}])test('named-field provider envelopes preserve nested arrays/maps without endpoint-specific reinterpretation',()=>fixture(async f=>{
 f.respond(()=>({ok:true,status:200,json:async()=>value}));assert.deepEqual(await f.read(),value);assert.equal((await f.cacheFiles()).length,1);
}));

for(const status of [400,403])test(`primitive JSON upstream HTTP${status} remains the actual access/request error`,()=>fixture(async f=>{
 f.respond(()=>({ok:false,status,json:async()=>null}));await assert.rejects(f.read(),error=>rootResponse(error).status===status);assert.equal(f.requests.length,1);assert.deepEqual(await f.cacheFiles(),[]);
}));
