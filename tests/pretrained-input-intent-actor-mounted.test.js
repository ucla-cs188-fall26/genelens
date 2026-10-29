import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
for(const entry of ['prompt','mode','clear','inspection','same-account-reader'])test(`actual retired pretrained ${entry} entry cannot own replacement result inspection`,async()=>{
 const actor='pretrained-intent-'+entry,workspaceId=actor,priorWindow=globalThis.window;globalThis.window=new EventTarget();activateWorkspaceFieldActor(actor);
 workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'training','pretrainedMessages',[]),[{role:'user',content:'Original turn'},{role:'assistant',content:'Original reply'}]);
 try{await mountedProviderUI('TrainingPanel.jsx',{actorId:actor,userId:actor,work:{id:workspaceId,state:initialState()},onError:error=>assert.fail(error),onCreate(){assert.fail('No DNA creation');}},{realWorkspaceFields:true,api:async(_path,body)=>{assert.equal(body,undefined,'Inspection must not submit computation');return [];},download(){},workspaceJobs:{ensure(){},async refresh(){}},useWorkspaceJobs:()=>({models:[],computations:[]})},async f=>{
  const recovered=()=>f.find(node=>typeof node.type==='function'&&node.type.name==='RecoveredComputationRuns'&&node.props.action==='pretrained');
  if(entry==='same-account-reader'){
   const original=recovered().props.onInspectStart();assert.equal(original(),true);
   await f.act(async()=>{activateWorkspaceFieldActor(null);activateWorkspaceFieldActor(actor);});
   assert.equal(original(),false,'Same-account reentry must not revive an inspection reader from a retired actor epoch.');
   assert.equal(recovered().props.onInspectStart()(),true);return;
  }
  const old=entry==='prompt'?()=>f.find(node=>node.props?.id==='pretrained-prompt').props.onChange:entry==='mode'?()=>f.find(node=>node.props?.id==='pretrained-mode').props.onChange:entry==='clear'?()=>f.find(node=>node.type==='button'&&text(node)==='Clear pretrained conversation').props.onClick:()=>recovered().props.onInspectStart;
  const stale=old();assert.equal(typeof stale,'function');
  await f.act(async()=>activateWorkspaceFieldActor(actor+'-replacement'));await f.render({actorId:actor+'-replacement',userId:actor+'-replacement'});
  const current=recovered().props.onInspectStart();assert.equal(current(),true);
  await f.act(async()=>stale({target:{value:entry==='mode'?'base':'Retired prompt'}}));
  assert.equal(current(),true,'Retired entry must not invalidate the replacement original-result inspection.');
  const output={text:'Current recorded result',manifest:{id:'current-original'}};await f.act(async()=>recovered().props.onRestore({output},{inspectionCurrent:current}));
  assert.deepEqual(workspaceFieldStore.inspectDeclaredField(workspaceId,'training','pretrainedResult').value,output);
  const next=recovered().props.onInspectStart();await f.act(async()=>f.find(node=>node.props?.id==='pretrained-prompt').props.onChange({target:{value:'Current local prompt'}}));assert.equal(next(),false,'An actual current prompt edit must still retire its pending inspection.');
 });}finally{activateWorkspaceFieldActor(null);if(priorWindow===undefined)delete globalThis.window;else globalThis.window=priorWindow;}
});
