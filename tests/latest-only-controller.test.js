import test from 'node:test';
import assert from 'node:assert/strict';
import {createLatestOnlyController} from '../shared/latest-only-controller.js';
function fixture(){const sent=[],shown=[];return {sent,shown,queue:createLatestOnlyController({send:task=>sent.push(task),publish:value=>shown.push(value)})};}
test('busy queue retains only newest request and consumes stale completion',()=>{
  const {queue,sent,shown}=fixture();queue.submit({key:'a',input:'a'});for(let i=0;i<100;i++)queue.submit({key:'b'+i,input:i});assert.equal(sent.length,1);assert.equal(queue.snapshot().pending,101);
  queue.complete({id:1,key:'a',result:'old'});assert.equal(shown.length,0);assert.equal(sent.length,2);assert.equal(sent[1].input,99);
  queue.complete({id:101,key:'b99',result:'new'});assert.equal(shown[0].result,'new');assert.equal(queue.snapshot().active,null);
});
test('repeated identical scientific keys still honor latest request token',()=>{
  const {queue,sent,shown}=fixture();queue.submit({key:'same'});queue.submit({key:'same'});queue.complete({id:1,key:'same'});assert.equal(shown.length,0);assert.equal(sent.length,2);queue.complete({id:2,key:'same'});assert.equal(shown.length,1);
});
test('pause drops pending work and old response; resumed job never overlaps transport',()=>{
  const {queue,sent,shown}=fixture();queue.submit({key:'a'});queue.submit({key:'b'});queue.invalidate();queue.submit({key:'c'});assert.equal(sent.length,1);queue.complete({id:1});assert.equal(sent[1].key,'c');assert.equal(shown.length,0);queue.complete({id:3,key:'c'});assert.equal(shown.length,1);
});
test('unmount disposes all future requests and completions',()=>{
  const {queue,sent,shown}=fixture();queue.submit({key:'a'});queue.submit({key:'b'});queue.dispose();assert.equal(queue.submit({key:'c'}),null);assert.equal(queue.complete({id:1}),false);queue.fail(new Error('late'));queue.reset();assert.equal(sent.length,1);assert.equal(shown.length,0);assert.equal(queue.snapshot().disposed,true);
});
test('transport failure reports latest pending request and reset rejects old completion',()=>{
  const {queue,sent,shown}=fixture();queue.submit({key:'a'});queue.submit({key:'b'});queue.fail(new Error('worker failed'));assert.deepEqual(shown,[{id:2,key:'b',error:'worker failed'}]);queue.reset();queue.submit({key:'c'});assert.equal(queue.complete({id:1}),false);queue.complete({id:3,key:'c',result:1});assert.equal(sent.length,2);assert.equal(shown.at(-1).result,1);
});
test('analysis errors complete a task and advance pending without publishing stale errors',()=>{
  const {queue,sent,shown}=fixture();queue.submit({key:'a'});queue.submit({key:'b'});queue.complete({id:1,error:'bad old input'});assert.equal(shown.length,0);assert.equal(sent.length,2);queue.complete({id:2,key:'b',error:'bad current input'});assert.equal(shown[0].error,'bad current input');
});
test('synchronous transport exceptions do not strand active slot',()=>{
  const shown=[],queue=createLatestOnlyController({send(){throw new Error('clone failure');},publish:item=>shown.push(item)});queue.submit({key:'bad'});assert.equal(queue.snapshot().active,null);assert.equal(shown[0].error,'clone failure');
});
