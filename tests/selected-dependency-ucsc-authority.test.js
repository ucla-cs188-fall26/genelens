import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {installGenomeReferenceRoutes} from '../server/genome-reference-routes.js';
import {createWorkspaceRequestAccess} from '../server/workspace-request-access.js';
test('actual full UCSC transport forwards private currentness so revoked contextual catalog cannot start source fetch',{timeout:10000},async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-context-')),prior={fetch:globalThis.fetch,data:process.env.BIOLENS_DATA,now:Date.now,setTimer:globalThis.setTimeout,clearTimer:globalThis.clearTimeout},requests=[],timers=new Set();let module,job,now=Date.now(),serial=0;
 const token='a'.repeat(64),db={users:{viewer:{id:'viewer'}},sessions:{[token]:{userId:'viewer',expires:now+100000}},workspaces:{work:{id:'work',owner:'other',members:['viewer'],roles:{viewer:'viewer'}}}},access=createWorkspaceRequestAccess({getDatabase:()=>db}),routes=new Map();
 try{
  process.env.BIOLENS_DATA=directory;Date.now=()=>now;globalThis.setTimeout=(fn,delay,...args)=>{const id=++serial;timers.add(id);queueMicrotask(()=>{if(timers.delete(id)){now+=delay;fn(...args);}});return id;};globalThis.clearTimeout=id=>timers.delete(id);
  globalThis.fetch=async input=>{const url=new URL(input);requests.push(url.pathname);return {ok:true,status:200,json:async()=>{if(url.pathname==='/list/chromosomes')return {chromosomes:{chr1:100}};if(url.pathname==='/list/tracks'){db.workspaces.work.members=[];return {hg38:{providerTrack:{type:'bed',shortLabel:'Actual controlled public catalog'}}};}assert.equal(url.pathname,'/getData/track');return {providerTrack:[]};}};};
  module=await import('../server/genome.js?dependency-currentness='+randomUUID());
  installGenomeReferenceRoutes({get:(name,handler)=>routes.set(name,handler)},{...module,session:access.session,readDependencyWorkspace:(req,identity,id)=>access.workspace({...req,method:'GET',params:{id},auth:identity})});
  const req=Object.assign(new EventEmitter(),{method:'GET',headers:{cookie:'biolens='+token},params:{},query:{genome:'hg38',chrom:'chr1',start:'0',end:'16',id:'providerTrack',context:'selected-evidence',workspaceId:'work'}}),res=Object.assign(new EventEmitter(),{writes:[],json(value){this.writes.push(value);this.emit('finish');}});
  job=routes.get('/api/track')(req,res);await assert.rejects(job,{name:'AbortError'});assert.deepEqual(requests,['/list/chromosomes','/list/tracks']);assert.deepEqual(res.writes,[]);assert.equal(req.listenerCount('aborted'),0);assert.equal(res.listenerCount('close'),0);
 }finally{
  try{if(job)await Promise.allSettled([job]);await module?.flushReferenceCacheWrites();for(let n=0;module?.referenceProviderStats().tasks&&n<40;n++)await new Promise(resolve=>setImmediate(resolve));if(module){const stats=module.referenceProviderStats();assert.equal(stats.tasks,0);assert.equal(stats.active,0);assert.equal(stats.subscribers,0);assert.equal(stats.principals,0);}assert.equal(timers.size,0);}
  finally{globalThis.fetch=prior.fetch;Date.now=prior.now;globalThis.setTimeout=prior.setTimer;globalThis.clearTimeout=prior.clearTimer;if(prior.data===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=prior.data;await fs.rm(directory,{recursive:true,force:true});}
 }
});
