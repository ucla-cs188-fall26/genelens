import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createTrainingCompletionOwner} from '../server/training-completion.js';
import {startTraining,waitForTrainingCompletion} from '../server/training.js';
import {createServerShutdown} from '../server/server-shutdown.js';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
async function bounded(promise){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Harness deadline')),2000);})]);}finally{clearTimeout(timer);}}
test('actual training completion callback settles before shutdown final capture',{timeout:6000},async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'biolens-training-drain-')),result=deferred(),entered=deferred(),release=deferred(),captures=[];let recorded=false,flight;
 try{
  await startTraining('shutdown-training',{pairs:[{function:'first',dna:'ACGT'},{function:'second',dna:'TGCA'}]},async()=>{entered.resolve();await release.promise;recorded=true;},undefined,{directory,processJob:()=>result.promise});
  result.resolve({status:'complete'});await bounded(entered.promise);
  const owner=createServerShutdown({server:{close:fn=>fn()},peers:new Map(),stopWorkers:async()=>{},drainBackground:waitForTrainingCompletion,save:async()=>captures.push(recorded),exit:()=>{},report:()=>{}});
  flight=owner.start();for(let i=0;i<15;i++)await Promise.resolve();assert.deepEqual(captures,[]);
  release.resolve();assert.equal(await bounded(flight),0);assert.deepEqual(captures,[true]);
 }finally{result.resolve({status:'complete'});release.resolve();await bounded(waitForTrainingCompletion());if(flight)await bounded(flight);await rm(directory,{recursive:true,force:true});}
});
test('completion rejection stays owned and makes later drain fail without unhandled rejection',async()=>{
 const errors=[],owner=createTrainingCompletionOwner({report:error=>errors.push(error)}),failure=new Error('record/save failed');
 owner.track(Promise.reject(failure));await assert.rejects(owner.wait(),error=>error===failure);await assert.rejects(owner.wait(),error=>error===failure);assert.deepEqual(errors,[failure]);
});
test('drain includes additional completion registered while awaiting existing one',async()=>{
 const a=deferred(),b=deferred(),owner=createTrainingCompletionOwner({report:()=>{}});let done=false;
 owner.track(a.promise);const drain=owner.wait().then(()=>{done=true;});owner.track(b.promise);a.resolve();for(let i=0;i<8;i++)await Promise.resolve();assert.equal(done,false);b.resolve();await drain;assert.equal(done,true);
});
