import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';

test('job publication visits a resubscribing listener only once',()=>{
  const service=createWorkspaceJobService({request:async()=>[]});
  let calls=0,unsubscribe;
  const listener=()=>{
    if(++calls>5)throw new Error('Repeated job notification without another publication');
    unsubscribe();unsubscribe=service.subscribe('a',listener);
  };
  unsubscribe=service.subscribe('a',listener);
  try{service.stop('a');assert.equal(calls,1);assert.equal(service.snapshot('a').status,'paused');}
  finally{service.dispose();}
});

test('replay suspension visits each workspace once even when listeners read its snapshot',()=>{
  const service=createWorkspaceJobService({request:async()=>[]});
  const calls={a:0,b:0};
  for(const id of Object.keys(calls))service.subscribe(id,()=>{
    if(++calls[id]>5)throw new Error('Suspension revisited an LRU-reordered workspace');
    assert.equal(service.snapshot(id).status,'paused');
  });
  try{service.suspend();assert.deepEqual(calls,{a:1,b:1});assert.equal(service.diagnostics().monitors,0);}
  finally{service.dispose();}
});
