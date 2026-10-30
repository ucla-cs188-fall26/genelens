import test from 'node:test';
import assert from 'node:assert/strict';
import {createClearableDirectStateQueue,captureClearableDirectStateWitness,readLatestClearableDirectStateWitness} from '../src/clearable-direct-state-queue.js';

test('queued raw payload is cleared before cleanup and an old action retains no payload',()=>{
 const queue=createClearableDirectStateQueue();let released=0,a;
 const original={unknown:{raw:'original'}};
 a=queue.enqueue(original,()=>{assert.equal(queue.read(a),null);released++;});
 const oldAction=queue.action(a),b=queue.enqueue({raw:'B'});
 assert.equal(queue.read(a),null);assert.equal(released,1);
 assert.equal(oldAction(b),b);assert.equal(queue.read(b).raw,'B');queue.close();
});

test('committed A survives queued B, and old A commit cannot clear future published B',()=>{
 const queue=createClearableDirectStateQueue();let aReleased=0,bReleased=0;
 const a=queue.enqueue({raw:'A'},()=>aReleased++);assert.equal(queue.commit(a),true);
 const b=queue.enqueue({raw:'B'},()=>bReleased++);
 assert.equal(queue.read(a).raw,'A');assert.equal(queue.commit(a),false);
 assert.equal(queue.read(b).raw,'B');assert.equal(bReleased,0);
 assert.equal(queue.commit(b),true);assert.equal(queue.read(a),null);assert.equal(aReleased,1);
 queue.close();assert.equal(bReleased,1);
});

test('skipped B clears exactly B while committed A and future C remain independently held',()=>{
 const queue=createClearableDirectStateQueue(),released=[];
 const a=queue.enqueue({raw:'A'},()=>released.push('A'));queue.commit(a);
 const b=queue.enqueue({raw:'B'},()=>released.push('B')),oldB=queue.action(b);
 const c=queue.enqueue({raw:'C'},()=>released.push('C'));
 assert.deepEqual(released,['B']);assert.equal(oldB(a),a);
 assert.equal(queue.commit(b),false);assert.equal(queue.read(a).raw,'A');assert.equal(queue.read(c).raw,'C');
 queue.commit(c);assert.deepEqual(released,['B','A']);queue.close();assert.deepEqual(released,['B','A','C']);
});

test('failed exact cleanup leaves no payload alias and remains retryable on close',()=>{
 const queue=createClearableDirectStateQueue();let attempts=0;
 const a=queue.enqueue({raw:'A'},()=>{if(++attempts===1)throw Error('cleanup pending');});queue.commit(a);
 assert.throws(()=>queue.close(),/cleanup pending/);
 assert.equal(queue.read(a),null);assert.equal(attempts,1);
 queue.close();assert.equal(attempts,2);queue.close();assert.equal(attempts,2);
});

test('failed superseded A cleanup cannot strand or reject the transferred B cell',()=>{
 const queue=createClearableDirectStateQueue();let attempts=0;
 const a=queue.enqueue({raw:'A'},()=>{if(++attempts===1)throw Error('A still held');});
 const b=queue.enqueue({raw:'B'});
 assert.equal(queue.read(a),null);assert.equal(queue.read(b).raw,'B');
 assert.equal(queue.hasPendingCleanup(),true);assert.equal(queue.commit(b),true);
 queue.retryCleanup();assert.equal(attempts,2);assert.equal(queue.hasPendingCleanup(),false);queue.close();
});

test('failed committed A cleanup cannot crash legitimate C commit or refund A debt',()=>{
 const queue=createClearableDirectStateQueue();let attempts=0;
 const a=queue.enqueue({raw:'A'},()=>{if(++attempts===1)throw Error('A still held');});queue.commit(a);
 const c=queue.enqueue({raw:'C'});assert.equal(queue.commit(c),true);
 assert.equal(queue.read(a),null);assert.equal(queue.read(c).raw,'C');assert.equal(queue.hasPendingCleanup(),true);
 queue.retryCleanup();assert.equal(queue.hasPendingCleanup(),false);queue.close();
});

test('exact two-queue witness rejects older empty commits and any future publication in either field',()=>{
 const preview=createClearableDirectStateQueue(),local=createClearableDirectStateQueue();
 const empty=preview.enqueue(null),a=local.enqueue({raw:'A'}),old=captureClearableDirectStateWitness(empty,a);
 assert.ok(readLatestClearableDirectStateWitness(old,preview,local));
 const b=preview.enqueue({raw:'B'});assert.equal(readLatestClearableDirectStateWitness(old,preview,local),null);
 const current=captureClearableDirectStateWitness(b,a);assert.ok(readLatestClearableDirectStateWitness(current,preview,local));
 local.enqueue({raw:'C'});assert.equal(readLatestClearableDirectStateWitness(current,preview,local),null);
 assert.equal(readLatestClearableDirectStateWitness({},preview,local),null);assert.equal(readLatestClearableDirectStateWitness(old,local,preview),null);
 preview.close();local.close();
});
