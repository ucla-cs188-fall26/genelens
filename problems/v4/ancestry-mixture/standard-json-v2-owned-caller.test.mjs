import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {quoteArgument,captureBoundedStream,UPFRONT} from './standard-json-v2-owned-caller.mjs';
test('fixed maximum receipt is lower than original profile ceilings',()=>{
 assert.equal(UPFRONT.total,5831651);assert.equal(UPFRONT.secondary,3603417);assert.ok(UPFRONT.total<128*1024*1024);assert.ok(UPFRONT.secondary<36*1024*1024);
});
test('Windows argument renderer preserves quotes and trailing backslashes',()=>{
 assert.equal(quoteArgument('plain'),'"plain"');assert.equal(quoteArgument('a"b'),'"a\\"b"');assert.equal(quoteArgument('end\\'),'"end\\\\"');
});
test('stream requests one byte and rejects first excess before destination write',()=>{
 const stream=new EventEmitter(),failures=[];let reads=0;
 stream.read=size=>{assert.equal(size,1);reads++;return Buffer.from([65]);};
 const receipt=captureBoundedStream(stream,4,reason=>failures.push(reason));stream.emit('readable');
 assert.equal(reads,5);assert.deepEqual(failures,['STREAM_LIMIT']);assert.equal(receipt().bytes,4);assert.equal(receipt().data.toString(),'AAAA');
});
test('null read requests are finite and limits cannot silently expand',()=>{
 const stream=new EventEmitter(),failures=[];let reads=0;stream.read=size=>{assert.equal(size,1);reads++;return null;};
 captureBoundedStream(stream,2,reason=>failures.push(reason));for(let i=0;i<10;i++)stream.emit('readable');assert.equal(reads,6);assert.deepEqual(failures,['STREAM_REQUEST_LIMIT']);assert.throws(()=>captureBoundedStream(stream,8193,()=>{}));
});
test('caller has no standalone authority and one failed admission cannot be retried',async()=>{
 const module=await import('./standard-json-v2-owned-caller.mjs?admission-fixture');assert.throws(()=>module.runOwnedPrefix({}),/external lifecycle owner/);assert.throws(()=>module.runOwnedPrefix({}),/One caller attempt/);
});
test('invalid pins are refused before any filesystem request even with explicit owner',async()=>{
 const module=await import('./standard-json-v2-owned-caller.mjs?pins-fixture');await assert.rejects(module.runOwnedPrefix({externalOwner:{admit:()=>true,onSpawn:()=>{}},prefixPin:{bytes:true,sha256:'0'.repeat(64)}}),/Exact bounded pin/);
});
