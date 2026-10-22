import test from 'node:test';
import assert from 'node:assert/strict';
import {createDisposableCacheWrites} from '../server/disposable-cache-writes.js';
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};

test('one optional writer owns active and queued entry/byte budgets and snapshots immutable payloads',async()=>{
 const hold=deferred(),started=deferred(),calls=[],reports=[];
 const writer=createDisposableCacheWrites({maxEntries:2,maxBytes:100,report:value=>reports.push(value),write:async(key,payload)=>{calls.push([key,payload]);if(key==='a'){started.resolve();await hold.promise;}}});
 const value={v:1};assert.equal(writer.enqueue('a',value),true);value.v=2;
 await started.promise;assert.equal(writer.snapshot().entries,1);
 assert.equal(writer.enqueue('b',{v:3}),true);assert.equal(writer.enqueue('c',{}),false);
 assert.equal(writer.snapshot().entries,2);assert.equal(calls.length,1);
 const idle=writer.idle();let settled=false;idle.then(()=>{settled=true;});await Promise.resolve();assert.equal(settled,false);
 hold.resolve();await idle;
 assert.deepEqual(calls,[['a','{"v":1}'],['b','{"v":3}']]);assert.deepEqual(reports,['dropped']);assert.equal(writer.snapshot().bytes,0);assert.equal(writer.snapshot().running,false);
});

test('oversized optional writes drop without displacing admitted work; multibyte and string memory count',async()=>{
 const calls=[],reports=[],writer=createDisposableCacheWrites({maxBytes:12,write:async(...args)=>calls.push(args),report:kind=>reports.push(kind)});
 assert.equal(writer.enqueue('small','AB'),true);assert.equal(writer.snapshot().bytes,8);
 assert.equal(writer.enqueue('too-large','中文中文'),false);assert.equal(writer.snapshot().bytes,8);
 await writer.idle();assert.equal(calls.length,1);assert.deepEqual(reports,['dropped']);
});

test('write, serialization and infrastructure reporter failures never throw into reads and queue continues',async()=>{
 const calls=[],reports=[],writer=createDisposableCacheWrites({write:async key=>{calls.push(key);if(key==='bad')throw Error('disk unavailable');},report:kind=>{reports.push(kind);throw Error('reporter unavailable');}});
 const circular={};circular.self=circular;
 assert.equal(writer.enqueue('circular',circular),false);assert.equal(writer.enqueue('bad',{}),true);assert.equal(writer.enqueue('good',{}),true);
 await writer.idle();assert.deepEqual(calls,['bad','good']);assert.deepEqual(reports,['failed','failed']);assert.equal(writer.snapshot().entries,0);
 assert.equal(writer.enqueue('later',{}),true);await writer.idle();assert.deepEqual(calls,['bad','good','later']);
});

test('invalid policies reject construction rather than creating an unbounded writer',()=>{
 for(const policy of [{maxEntries:0},{maxBytes:Infinity},{maxEntries:1.5}])assert.throws(()=>createDisposableCacheWrites({write:async()=>{},...policy}));
});
