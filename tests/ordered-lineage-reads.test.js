import test from 'node:test';
import assert from 'node:assert/strict';
import {orderedLineageReads} from '../server/ordered-lineage-reads.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('a held first file retains bounded read-ahead without changing hash consumption order',async()=>{
 const names=Array.from({length:20},(_,index)=>String(index)),started=[],consumed=[];let release,active=0,maximum=0;
 const first=new Promise(resolve=>release=resolve);
 const task=orderedLineageReads(names,async name=>{started.push(name);active++;maximum=Math.max(maximum,active);try{if(name==='0')await first;else await Promise.resolve();return Buffer.from(name);}finally{active--;}},(name,value)=>consumed.push([name,value.toString()]));
 await tick();assert.deepEqual(started,names.slice(0,8),'read-ahead must stop at eight unconsumed results');assert.deepEqual(consumed,[]);assert.equal(maximum,4);
 release();await task;assert.deepEqual(consumed,names.map(name=>[name,name]));assert.equal(active,0);
});

test('read failures preserve original error, stop bounded work and settle outstanding readers',async()=>{
 const failure=Error('SIMULATED source read failure'),started=[],consumed=[];let active=0;
 await assert.rejects(orderedLineageReads(Array.from({length:40},(_,i)=>i),async index=>{started.push(index);active++;try{await tick();if(index===0)throw failure;return index;}finally{active--;}},(...args)=>consumed.push(args)),error=>error===failure);
 assert.equal(active,0);assert.deepEqual(consumed,[]);assert.ok(started.length<=8);
});

test('hash callback failure stops dispatch and empty input performs no read',async()=>{
 const failure=Error('SIMULATED hash failure');let active=0,reads=0;
 await assert.rejects(orderedLineageReads([0,1,2,3,4,5,6,7,8],async index=>{active++;reads++;try{await tick();return index;}finally{active--;}},()=>{throw failure;}),error=>error===failure);
 assert.equal(active,0);assert.ok(reads<=8);await orderedLineageReads([],()=>{throw Error('unexpected read');},()=>{throw Error('unexpected consume');});
});
