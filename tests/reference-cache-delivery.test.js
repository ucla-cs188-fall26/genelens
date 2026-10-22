import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as genome from '../server/genome.js';

test('actual UCSC memory delivery does not await disposable disk-cache writes',async()=>{
 const original={readFile:fs.readFile,mkdir:fs.mkdir,writeFile:fs.writeFile,fetch:globalThis.fetch};
 let release,entered;const held=new Promise(resolve=>{release=resolve;}),writing=new Promise(resolve=>{entered=resolve;});
 fs.readFile=async()=>{throw Object.assign(Error('no cache'),{code:'ENOENT'});};
 fs.mkdir=async()=>{};
 fs.writeFile=async()=>{entered();await held;};
 globalThis.fetch=async()=>({ok:true,json:async()=>({dna:'NR',genome:'hg38',chrom:'chr1',start:0,end:2})});
 let pending;
 try{
  const module=genome;
  let delivered=false;
  pending=module.ucsc('getData/sequence',{genome:'hg38',chrom:'chr1',start:0,end:2}).then(value=>{delivered=true;return value;});
  await writing;await new Promise(resolve=>setImmediate(resolve));
  assert.equal(delivered,true,'validated upstream read must be delivered while optional cache persistence is held');
  const result=await pending;assert.equal(result.dna,'NR');
  assert.equal(await module.ucsc('getData/sequence',{genome:'hg38',chrom:'chr1',start:0,end:2}),result,'immediate memory hit');
 }finally{
  release();await pending?.catch(()=>{});await genome.flushReferenceCacheWrites();
  Object.assign(fs,{readFile:original.readFile,mkdir:original.mkdir,writeFile:original.writeFile});globalThis.fetch=original.fetch;
 }
});

for(const mode of ['miss','stale-hydration'])test(`late disk ${mode} cannot duplicate or replace a completed shared upstream read`,async()=>{
 const original={readFile:fs.readFile,mkdir:fs.mkdir,writeFile:fs.writeFile,fetch:globalThis.fetch};
 let reads=0,calls=0,release;const held=new Promise(resolve=>{release=resolve;});
 fs.readFile=async()=>{if(++reads===1)throw Error('absent');await held;if(mode==='miss')throw Error('absent');return JSON.stringify({time:Date.now()-1000,value:{dna:'OLD'}});};
 fs.mkdir=async()=>{};fs.writeFile=async()=>{};
 globalThis.fetch=async()=>{calls++;return {ok:true,json:async()=>({dna:'NR'})};};
 const params={genome:'hg38',chrom:'chr1',start:mode==='miss'?20:30,end:mode==='miss'?22:32};
 let first,second;
 try{
  first=genome.ucsc('getData/sequence',params);second=genome.ucsc('getData/sequence',params);
  const result=await first;release();assert.equal(await second,result);assert.equal(calls,1);assert.equal(result.dna,'NR');
 }finally{release();await Promise.allSettled([first,second]);await genome.flushReferenceCacheWrites();Object.assign(fs,{readFile:original.readFile,mkdir:original.mkdir,writeFile:original.writeFile});globalThis.fetch=original.fetch;}
});

test('actual optional disk failure is reported without rejecting or evicting the delivered read',async()=>{
 const original={readFile:fs.readFile,mkdir:fs.mkdir,writeFile:fs.writeFile,fetch:globalThis.fetch};
 const failures=genome.stats.cacheWriteFailures;let calls=0;
 fs.readFile=async()=>{throw Error('absent');};fs.mkdir=async()=>{throw Error('disk unavailable');};fs.writeFile=async()=>assert.fail('mkdir failed');
 globalThis.fetch=async()=>{calls++;return {ok:true,json:async()=>({dna:'NRYA'})};};
 const params={genome:'hg38',chrom:'chr1',start:40,end:44};
 try{
  const result=await genome.ucsc('getData/sequence',params);assert.equal(result.dna,'NRYA');await genome.flushReferenceCacheWrites();
  assert.equal(genome.stats.cacheWriteFailures,failures+1);assert.equal(await genome.ucsc('getData/sequence',params),result);assert.equal(calls,1);
 }finally{await genome.flushReferenceCacheWrites();Object.assign(fs,{readFile:original.readFile,mkdir:original.mkdir,writeFile:original.writeFile});globalThis.fetch=original.fetch;}
});

test('forced refresh consumers coalesce before disk lookup, not only before upstream dispatch',async()=>{
 const original={readFile:fs.readFile,mkdir:fs.mkdir,writeFile:fs.writeFile,fetch:globalThis.fetch};
 let release,reads=0,calls=0;const held=new Promise(resolve=>{release=resolve;});
 fs.readFile=async()=>{reads++;await held;throw Error('absent');};fs.mkdir=async()=>{};fs.writeFile=async()=>{};
 globalThis.fetch=async()=>{calls++;return {ok:true,json:async()=>({dna:'NN'})};};
 const params={genome:'hg38',chrom:'chr1',start:50,end:52};let first,second;
 try{
  first=genome.ucsc('getData/sequence',params,-1);second=genome.ucsc('getData/sequence',params,-1);
  await Promise.resolve();assert.equal(reads,1,'one live acquisition owns disk lookup as well as provider demand');
  release();const [a,b]=await Promise.all([first,second]);assert.equal(a,b);assert.equal(calls,1);
 }finally{release();await Promise.allSettled([first,second]);await genome.flushReferenceCacheWrites();Object.assign(fs,{readFile:original.readFile,mkdir:original.mkdir,writeFile:original.writeFile});globalThis.fetch=original.fetch;}
});
