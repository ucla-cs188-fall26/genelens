import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';

for(const mode of ['editor','viewer','replay'])test(`actual sequencing result identifies individual and depth units in ${mode}`,async()=>{
 const prior=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
 const actor='sequencing-result-units-'+mode,workspaceId=actor,kind='sequencing',input={individuals:[{id:'sample-A',cost:1,variants:{v:1}}],depths:[{depth:12.5}],budget:20},result={status:'Optimal',feasible:true,selected:[{id:'sample-A',depth:12.5,cost:12.5,information:0.7,expectedCoverage:{v:0.7}}],solver:'SIMULATED recorded output; no solver execution'},manifest=finishAnalysisRun(await createAnalysisRun({module:kind,input,workspaceId,scope:'scenario'})),state={...initialState(),analyses:[{id:'record',kind,input,result,manifest}]},downloads=[];
 activateWorkspaceFieldActor(actor);for(const [field,value] of Object.entries({input:JSON.stringify(input),result,resultInput:input,resultSource:null,runManifest:manifest}))workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,field,null),value);
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state,readOnly:mode==='replay',replayRevision:mode==='replay'?1:null,mutationsAllowed:mode!=='viewer',onError(){throw Error('Unexpected result error');}},{initialFields:{kind},download:(...args)=>downloads.push(args),api:async(_path,body)=>{assert.equal(body,undefined,'Result inspection must not submit science');return {runs:[]};},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  const header=f.find(node=>node.type==='div'&&node.props.className==='table-row header');assert.deepEqual(header.children.map(text),['Selected individual','Sequencing depth (×)']);const row=f.find(node=>node.type==='div'&&node.props.className==='table-row');assert.deepEqual(row.children.map(text),['sample-A','12.5×']);
  await f.act(async()=>f.find(node=>node.type==='button'&&node.props['aria-label']==='Export solution').props.onClick());const artifact=JSON.parse(downloads.at(-1)[1]);assert.deepEqual(artifact.input,input);assert.deepEqual(artifact.result,result);assert.equal(artifact.manifest.id,manifest.id);
 });}finally{activateWorkspaceFieldActor(null);if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});
