import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
for(const mode of ['editor','viewer','replay'])test(`actual population CRISPR description respects supplied nondefault coverage in ${mode}`,async()=>{
 const actor='population-description-'+mode,workspaceId=actor,kind='population-crispr',input={targets:['A'],candidates:[{id:'g',targets:['A'],efficiency:1,offTarget:0}],individuals:[{id:'p',compatibility:{g:true}},{id:'q',compatibility:{g:false}}],populationCoverage:0.5},result={status:'Recorded UI fixture',feasible:true,selected:[{id:'g'}],populationCoverage:0.5,requiredPopulationCoverage:0.5,solver:'SIMULATED recorded output; no solver execution'},manifest=finishAnalysisRun(await createAnalysisRun({module:kind,input,workspaceId,scope:'scenario'})),state={...initialState(),analyses:[{id:'record',kind,input,result,manifest}]},downloads=[];
 activateWorkspaceFieldActor(actor);for(const [field,value] of Object.entries({input:JSON.stringify(input),result,resultInput:input,resultSource:null,runManifest:manifest}))workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,field,null),value);
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state,readOnly:mode==='replay',replayRevision:mode==='replay'?1:null,mutationsAllowed:mode!=='viewer',onError:error=>assert.fail(error)},{initialFields:{kind},download:(...args)=>downloads.push(args),api:async(_path,body)=>{assert.equal(body,undefined);return {runs:[]};},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  const description=f.find(node=>node.type==='p'&&text(node).includes('Minimize a guide library'));assert.ok(description);
  assert.doesNotMatch(text(description),/99%/,'The default coverage must not be described as every supplied scenario.');assert.match(text(description),/supplied cohort coverage requirement/);
  const metric=f.find(node=>node.type==='div'&&node.props.className==='result-metric'&&text(node).includes('COHORT COVERED'));assert.match(text(metric),/50\.0\s*%/);
  await f.act(async()=>f.find(node=>node.type==='button'&&node.props['aria-label']==='Export solution').props.onClick());const artifact=JSON.parse(downloads.at(-1)[1]);assert.deepEqual(artifact.input,input);assert.deepEqual(artifact.result,result);assert.equal(artifact.manifest.id,manifest.id);
 });}finally{activateWorkspaceFieldActor(null);}
});
