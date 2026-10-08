import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkpointDirectory} from '../server/training.js';
test('checkpoint paths reject traversal and non-UUID identities',()=>{
 const id='66563b69-a063-4248-b0d0-ee537bf9cac8';
 assert.match(checkpointDirectory(id,id),new RegExp(id));
 for(const bad of ['../../outside','..\\outside','', 'a/b',undefined]){
  assert.throws(()=>checkpointDirectory(id,bad),/identity/);
  assert.throws(()=>checkpointDirectory(bad,id),/identity/);
 }
});
