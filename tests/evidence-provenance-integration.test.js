import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {mergeEvidenceTiles} from '../shared/evidence-viewport.js';
import {evidenceDisplayStatus} from '../shared/evidence-display-status.js';

test('actual trackData preserves subdivided row origins, unknown coverage versions and conflict fallback',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-provenance-'));
 const original={data:process.env.BIOLENS_DATA,fetch:globalThis.fetch,now:Date.now,timer:globalThis.setTimeout};
 let clock=1700000000000;const calls=[],times=new Map();
 process.env.BIOLENS_DATA=directory;
 globalThis.setTimeout=(callback,_delay,...args)=>original.timer(callback,0,...args);
 Date.now=()=>clock;
 globalThis.fetch=async input=>{
  const url=new URL(input),params=new URLSearchParams(url.search.slice(1).replaceAll(';','&')),track=params.get('track'),start=Number(params.get('start')),end=Number(params.get('end'));calls.push(url.href);clock+=2000;
  if(url.pathname.endsWith('list/chromosomes'))return {ok:true,json:async()=>({chromosomes:{chr1:1000}})};
  if(url.pathname.endsWith('list/tracks'))return {ok:true,json:async()=>({hg38:Object.fromEntries(['same','conflict','unknown'].map(id=>[id,{type:'bigWig',shortLabel:id}]))})};
  assert.ok(url.pathname.endsWith('getData/track'),'No unmocked endpoint');
  const parent=end-start===10,version=track==='same'?'v1':parent||track==='unknown'&&start===5?null:track==='conflict'&&start===5?'v2':'v1';
  const row={start:parent?0:start+1,end:parent?10:start+2,name:parent?'parent':start===0?'left':'right',value:3};
  times.set(`${track}:${start}:${end}`,new Date(clock).toISOString());
  return {ok:true,json:async()=>({[track]:track==='unknown'&&!parent&&start===5?[]:[row],...(version?{dataTime:version}:{}),maxItemsLimit:parent})};
 };
 let flush=async()=>{};
 try{
  const {trackData,flushReferenceCacheWrites}=await import('../server/genome.js?subdivision-provenance-integration');flush=flushReferenceCacheWrites;
  const same=await trackData('hg38','chr1',0,10,'same');assert.equal(same.status,'ready');assert.equal(same.versionStatus,'consistent');assert.equal(same.features.length,2);
  for(const [index,start]of [0,5].entries()){const feature=same.features[index];assert.equal(feature.provenance.fetchedAt,times.get(`same:${start}:${start+5}`));assert.equal(feature.provenance.sourceVersion,'v1');assert.equal(feature.anchor.revision,'v1');assert.deepEqual(feature.provenance.retrievals,[{start,end:start+5,sourceVersion:'v1',fetchedAt:times.get(`same:${start}:${start+5}`)}]);}
  assert.notEqual(same.features[0].provenance.fetchedAt,same.fetchedAt);assert.equal(same.retrievals.length,3);
  const count=calls.length,cached=await trackData('hg38','chr1',0,10,'same');assert.equal(calls.length,count);assert.deepEqual(cached.features,same.features);
  const conflict=await trackData('hg38','chr1',0,10,'conflict');assert.equal(conflict.status,'partial');assert.equal(conflict.versionStatus,'conflicting');assert.deepEqual(conflict.sourceVersions,['v1','v2']);assert.equal(conflict.features[0].name,'parent');assert.equal(conflict.features[0].provenance.fetchedAt,times.get('conflict:0:10'));assert.match(conflict.completionError,/Source version changed/);
  const unknown=await trackData('hg38','chr1',0,10,'unknown');assert.equal(unknown.status,'ready');assert.equal(unknown.sourceVersion,'not supplied');assert.equal(unknown.versionStatus,'unverified');assert.equal(unknown.features[0].provenance.sourceVersion,'v1');
  for(const track of [unknown,conflict]){const merged=mergeEvidenceTiles({id:track.id},[{start:0,end:10}],[track],{start:0,end:10});assert.equal(merged.versionStatus,track.versionStatus);assert.deepEqual(merged.retrievals[0].retrievals,track.retrievals);assert.match(evidenceDisplayStatus(merged),track===unknown?/source version unverified/:/conflicting source versions/);}
 }finally{await flush();globalThis.fetch=original.fetch;globalThis.setTimeout=original.timer;Date.now=original.now;if(original.data===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=original.data;await fs.rm(directory,{recursive:true,force:true});}
});
