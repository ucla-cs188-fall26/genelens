import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';

const storage={getItem:()=>null,setItem:()=>{}};
test('field notifications do not revisit subscribers that resubscribe during delivery',()=>{
  const store=createWorkspaceFieldStore({storage:()=>storage});
  const entry=store.acquire('workspace','training','pretrainedBusy',true);
  let calls=0,unsubscribe;
  function listener(){
    if(++calls>5)throw new Error('Live subscriber iteration repeated without another write');
    unsubscribe();unsubscribe=store.subscribe(entry,listener);
  }
  unsubscribe=store.subscribe(entry,listener);
  store.set(entry,false);
  assert.equal(calls,1);
  assert.equal(store.value(entry),false);
  unsubscribe();
});

test('status notifications do not revisit subscribers that resubscribe during delivery',()=>{
  const store=createWorkspaceFieldStore({storage:()=>storage});
  const entry=store.acquire('workspace','training','pretrainedPrompt','draft');
  const unsubscribeOther=store.subscribeStatus('workspace',()=>{});
  let calls=0,unsubscribe;
  function listener(){
    if(++calls>5)throw new Error('Live status subscriber iteration repeated without another write');
    unsubscribe();unsubscribe=store.subscribeStatus('workspace',listener);
  }
  unsubscribe=store.subscribeStatus('workspace',listener);
  store.set(entry,'retained draft');
  assert.equal(calls,1);
  assert.equal(store.status('workspace').state,'saved');
  unsubscribe();
  unsubscribeOther();
});
