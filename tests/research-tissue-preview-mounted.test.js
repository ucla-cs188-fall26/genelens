import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {initialState} from '../shared/model.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';

test('actual ResearchPanel routes tissue original input into actual owned preview and preserves raw export without Run',async()=>{
 const previous=globalThis.localStorage,values=new Map();globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const actor='tissue-parent-user',workspaceId='tissue-parent-preview',raw='{ "patient":{"budget":1500,"candidate_genes":[{"gene":"G1","prior":0.5}]},"config":{"budget":2000.5},"unknown":900719925474099312345 }',requests=[],exports=[];
 activateWorkspaceFieldActor(actor);workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'research:tool:tissue','input',null),raw);
 const props={workspaceId,actorId:actor,state:{...initialState(),genome:'custom',chrom:'SIMULATED',sequence:'ACGT',reference:'ACGT'},onRecord(){throw Error('Readonly preparation must not record science');},onError:error=>{throw error;}};
 const services={initialFields:{kind:'tissue'},api:(path,body)=>{requests.push({path,body});if(body!==undefined)throw Error('Preview cannot submit');return Promise.resolve(path.endsWith('/computation-policies')?{runs:[]}:[]);},download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{async refresh(){}}};
 try{await mountedProviderUI('ResearchPanel.jsx',props,services,async f=>{
  const preview=f.find(n=>n.type?.name==='TissuePreparationPreview');assert.ok(preview,'actual tissue readonly route must exist');assert.equal(preview.props.input,raw);assert.equal(preview.props.sourceContext.actorId,actor);assert.equal(preview.props.sourceContext.kind,'tissue');
  const editor=f.find(n=>n.type==='textarea'&&n.props.id==='research-input');assert.equal(editor.props.value,raw);
  await f.act(async()=>preview.props.onExport(raw));assert.deepEqual(exports,[['tissue-input.json',raw]]);assert.ok(requests.every(r=>r.body===undefined));
  for(const label of ['Rare-disease reanalysis','Tissue & depth design','Adaptive nanopore sampling'])assert.ok(f.find(n=>n.type==='button'&&text(n).includes(label)),label);
 });}finally{activateWorkspaceFieldActor(null);if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
