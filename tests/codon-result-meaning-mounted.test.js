import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';

test('actual codon result explains objective coefficients without rewriting native assumptions or export',async()=>{
 const prior=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
 const actor='codon-result-meaning',workspaceId=actor,kind='codon',input={protein:'A',frequencies:{GCC:20}},result={status:'Optimal',feasible:true,optimal:true,sequence:'GCC',objective:Math.log(20),solver:'Dynamic programming',assumptions:'Maximize sum log codon frequencies while preserving the amino-acid sequence, enforcing GC bounds, and forbidding motifs. Uniform frequencies are used for unspecified codons.'},manifest=finishAnalysisRun(await createAnalysisRun({module:kind,input,workspaceId,scope:'scenario'})),downloads=[],before=structuredClone({input,result,manifest});
 activateWorkspaceFieldActor(actor);for(const [field,value] of Object.entries({input:JSON.stringify(input),result,resultInput:input,resultSource:null,runManifest:manifest}))workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,field,null),value);
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state:{...initialState(),genome:'custom',chrom:'workspace',sequence:'GCT',reference:'GCT',analyses:[]},onError(){throw Error('Unexpected display error');}},{initialFields:{kind},download:(...args)=>downloads.push(args),api:async(_path,body)=>{assert.equal(body,undefined,'Display must not submit a scientific job');return {runs:[]};},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  assert.ok(f.find(node=>node.type==='p'&&text(node).includes('Codon objective interpretation: supplied coefficients are preferences, not measured organism frequencies or normalized probabilities.')));
  assert.ok(f.find(node=>node.type==='p'&&text(node).includes('log(max(1e-9, coefficient)); omitted codons use coefficient 1.')));
  await f.act(async()=>f.find(node=>node.type==='button'&&node.props['aria-label']==='Export solution').props.onClick());const exported=JSON.parse(downloads.at(-1)[1]);assert.deepEqual(exported.input,input);assert.deepEqual(exported.result,result);assert.equal(exported.manifest.id,manifest.id);
 });assert.deepEqual({input,result,manifest},before);}finally{activateWorkspaceFieldActor(null);if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});
