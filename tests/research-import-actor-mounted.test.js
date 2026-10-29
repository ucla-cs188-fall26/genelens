import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
for(const phase of ['entry','pending-error'])test('actual research JSON import retires original actor at '+phase,async()=>{
 const errors=[],intents=[];let reads=0,resolve,reject;const slow=new Promise((yes,no)=>{resolve=yes;reject=no;});
 await mountedProviderUI('ResearchPanel.jsx',{workspaceId:'research-import-actor-'+phase,actorId:'research-import-original-'+phase,state:initialState(),onInputIntent:()=>intents.push('intent'),onError:message=>errors.push(message)},{realWorkspaceFields:true,api:async()=>[],useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  const label=f.find(node=>node.type==='label'&&text(node).trim()==='Import JSON'),retained=label.children.find(node=>node?.type==='input').props.onChange,event={target:{files:[{size:20,text(){reads++;return slow;}}]}};let operation;
  if(phase==='pending-error')await f.act(async()=>{operation=retained(event);});await f.act(async()=>activateWorkspaceFieldActor('research-import-replacement-'+phase));
  if(phase==='pending-error'){reject(Error('Original actor private parser error'));await f.act(async()=>operation);}else{resolve('{}');await f.act(async()=>retained(event));}
  assert.deepEqual(errors,[],'Original actor file errors must not reach replacement actor');assert.equal(reads,phase==='pending-error'?1:0);assert.equal(intents.length,phase==='pending-error'?1:0);
 });
});
