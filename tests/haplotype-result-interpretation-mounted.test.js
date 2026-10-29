import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
for(const mode of ['editor','viewer','replay'])test(`actual haplotype result explains native assignment indexes in ${mode}`,async()=>{
 const actor='haplotype-interpretation-'+mode,workspaceId=actor,kind='haplotype',input={reads:['00','0-','11'],weights:[7,2,5],loci:2,ploidy:2},result={status:'Recorded UI fixture',feasible:true,haplotypes:['00','11'],assignment:[0,0,1],objective:0,solver:'SIMULATED recorded output; no solver execution'},manifest=finishAnalysisRun(await createAnalysisRun({module:kind,input,workspaceId,scope:'scenario'})),state={...initialState(),analyses:[{id:'record',kind,input,result,manifest}]},downloads=[];
 activateWorkspaceFieldActor(actor);for(const [field,value] of Object.entries({input:JSON.stringify(input),result,resultInput:input,resultSource:null,runManifest:manifest}))workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,field,null),value);
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state,readOnly:mode==='replay',replayRevision:mode==='replay'?1:null,mutationsAllowed:mode!=='viewer',onError:error=>assert.fail(error)},{initialFields:{kind},download:(...args)=>downloads.push(args),api:async(_path,body)=>{assert.equal(body,undefined);return {runs:[]};},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  const explanation=f.find(node=>node.props?.['aria-label']==='Haplotype assignment interpretation');assert.ok(explanation,'Native assignment array needs an explicit read/index interpretation.');
  assert.match(text(explanation),/original reads order/);assert.match(text(explanation),/zero-based indexes into the returned haplotypes/);assert.match(text(explanation),/Missing read alleles \(-\) do not contribute mismatches/);
  const native=f.all(node=>typeof node.type==='function'&&node.type.name==='ToolResultDisclosure').map(node=>node.props.value);assert.ok(native.includes(result.haplotypes));assert.ok(native.includes(result.assignment));
  await f.act(async()=>f.find(node=>node.type==='button'&&node.props['aria-label']==='Export solution').props.onClick());const artifact=JSON.parse(downloads.at(-1)[1]);assert.deepEqual(artifact.input,input);assert.deepEqual(artifact.result,result);assert.equal(artifact.manifest.id,manifest.id);
 });}finally{activateWorkspaceFieldActor(null);}
});
