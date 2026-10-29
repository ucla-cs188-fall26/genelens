import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI} from './helpers/provider-ui-mounted.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';

test('actual recorded Research timeline has owned one-based precision without editing private draft',async()=>{
 const workspaceId='timeline-precision',actorId=workspaceId,input={policy:'greedy',config:{cases:10,months:1,seed:42}},result={synthetic_reference:{sequence:'ACGT'},reads:[{time:0,accepted:true},{time:1,accepted:false},{time:2,accepted:true}],hypotheses:[]},manifest=finishAnalysisRun(await createAnalysisRun({module:'nanopore',input,workspaceId,scope:'scenario',valueKind:'simulated'})),record={id:'timeline-record',kind:'nanopore',input,result,manifest};
 const intents=[];
 await mountedProviderUI('ResearchPanel.jsx',{workspaceId,actorId,state:{...initialState(),researchRuns:[record]},onInputIntent:()=>intents.push('intent'),onInspectRun(){},onError(){}},{realWorkspaceFields:true,download(){},api:async()=>[],useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  const open=async()=>f.act(async()=>f.find(node=>node.type==='button'&&node.props.key===record.id).props.onClick());await open();
  const field=()=>f.find(node=>node.props?.['aria-label']==='Simulation read number'),type=async value=>f.act(async()=>field().props.onChange({target:{value}})),key=async(key,extra={})=>{const node=field();await f.act(async()=>node.props.onKeyDown({target:node,currentTarget:node,key,preventDefault(){},...extra}));},index=()=>workspaceFieldStore.inspectDeclaredField(workspaceId,'research','recordInspection').value.readIndex;
  assert.ok(field(),'MENU10 direct read precision must exist');assert.equal(field().props.value,'1');
  for(const raw of ['','-','0','4','1.5']){await type(raw);await key('Enter');assert.equal(index(),0);assert.equal(field().props.value,raw);await key('Escape');assert.equal(field().props.value,'1');}
  await type('3');for(const extra of [{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{isComposing:true},{nativeEvent:{keyCode:229}}])await key('Enter',extra);assert.equal(index(),0);await key('Enter');assert.equal(index(),2);assert.equal(field().props.value,'3');
  await f.act(async()=>f.find(node=>node.props?.['aria-label']==='Simulation read timeline').props.onChange({target:{value:'1'}}));assert.equal(field().props.value,'2');
  await type('3');const old=field(),held=old.props.onKeyDown;await open();await f.act(async()=>held({target:old,currentTarget:old,key:'Enter',preventDefault(){}}));assert.equal(index(),0,'same record inspection replacement cannot revive old precision');
  assert.equal(workspaceFieldStore.inspectDeclaredField(workspaceId,'research:tool:rare','readIndex').value,0,'original private preparation read index stays unchanged');
  await type('2');const actorField=field(),actorKey=actorField.props.onKeyDown;intents.length=0;
  await f.act(async()=>activateWorkspaceFieldActor('replacement-timeline-actor'));await f.act(async()=>activateWorkspaceFieldActor(actorId));
  await f.act(async()=>actorKey({target:actorField,currentTarget:actorField,key:'Enter',preventDefault(){}}));assert.deepEqual(intents,[],'actor A-B-A rejects held navigation before notifying original intent');
 });
});
