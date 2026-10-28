import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';

for(const feasible of [true,false,undefined])test(`actual empty knockout selection reports declared feasibility ${feasible} without changing exported result`,async()=>{
 const prior=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
 const actor='empty-selection-'+feasible,workspaceId=actor,kind='knockout',input={genes:[{id:'essential',cost:1}],pathways:[{genes:['essential'],logic:'AND',active:true}]},result={status:feasible===true?'Optimal':feasible===false?'Infeasible':'Recorded',selected:[],...(feasible===undefined?{}:{feasible}),solver:'SIMULATED recorded result; no solver execution'},manifest=finishAnalysisRun(await createAnalysisRun({module:kind,input,workspaceId,scope:'scenario'})),downloads=[],before=structuredClone({input,result,manifest});
 activateWorkspaceFieldActor(actor);for(const [field,value] of Object.entries({input:JSON.stringify(input),result,resultInput:input,resultSource:null,runManifest:manifest}))workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,field,null),value);
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state:{...initialState(),genome:'custom',chrom:'workspace',sequence:'ACGT',reference:'ACGT',analyses:[]},onError(){throw Error('Unexpected display error');}},{initialFields:{kind},download:(...args)=>downloads.push(args),api:async(_path,body)=>{assert.equal(body,undefined,'Display must not submit a scientific job');return {runs:[]};},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  const expected=feasible===true?'Feasible solution: no candidates selected.':feasible===false?'No feasible selection.':'No candidates selected; feasibility is not declared.';
  assert.ok(f.find(node=>node.type==='p'&&text(node)===expected),expected);
  if(feasible!==false)assert.equal(f.find(node=>node.type==='p'&&text(node)==='No feasible selection.'),undefined);
  await f.act(async()=>f.find(node=>node.type==='button'&&node.props['aria-label']==='Export solution').props.onClick());const exported=JSON.parse(downloads.at(-1)[1]);assert.deepEqual(exported.input,input);assert.deepEqual(exported.result,result);assert.equal(exported.manifest.id,manifest.id);
 });assert.deepEqual({input,result,manifest},before);}finally{activateWorkspaceFieldActor(null);if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});
