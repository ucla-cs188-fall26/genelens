import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI} from './helpers/provider-ui-mounted.js';
import {initialState} from '../shared/model.js';
import {researchProjects} from '../shared/research-examples.js';
import {workspaceFieldStore as store,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {createOwnedToolDraftInventory} from '../src/owned-tool-draft-inventory.js';
for(const [kind]of researchProjects)test('actual '+kind+' raw producer classifies only a deliberate edit and keeps original input inventory/export',async()=>{
 const previous=globalThis.localStorage,values=new Map();globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};const actor='research-intent-'+kind,workspace='research-intent-work-'+kind,requests=[];activateWorkspaceFieldActor(actor);
 try{await mountedProviderUI('ResearchPanel.jsx',{actorId:actor,workspaceId:workspace,state:{...initialState(),genome:'custom',chrom:'SIMULATED',sequence:'ACGT',reference:'ACGT'},onError:error=>{throw error;}},{initialFields:{kind},api:(path,body)=>{requests.push({path,body});assert.equal(body,undefined,'no research run or mutation');return Promise.resolve(path.endsWith('/computation-policies')?{runs:[]}:[]);},download(){},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  const reader=createOwnedToolDraftInventory({identity:{userId:actor,workspaceId:workspace},isCurrent:()=>true}),entry=store.acquire(workspace,'research:tool:'+kind,'input','');assert.equal(store.draftIntent(entry),'automatic');assert.equal(reader.read().records.length,0);
  const raw='{"unknown":9007199254740993,"duplicate":1,"duplicate":2,';await f.act(async()=>f.find(node=>node.type==='textarea'&&node.props.id==='research-input').props.onChange({target:{value:raw}}));assert.equal(store.draftIntent(entry),'user-edit');assert.equal(store.value(entry),raw);
  const row=reader.read().records.find(row=>row.panel==='research'&&row.tool===kind);assert.ok(row);assert.equal(row.status,'user-edit');assert.equal(JSON.parse(reader.exportOriginal(row.token).text).value,raw);assert.equal(requests.filter(request=>request.body!==undefined).length,0);
  if(kind==='tissue'){
   const child=f.find(node=>node.type?.name==='TissuePreparationPreview'),receipt=child.props.readInputReceipt(raw);assert.ok(receipt);let accepted;await f.act(async()=>{accepted=child.props.writeCandidateInput('deliberately accepted candidate',receipt);});assert.equal(accepted.accepted,true);assert.equal(store.receiptCurrent(accepted.receipt),true);assert.equal(store.draftIntent(entry),'user-edit');assert.equal(store.value(entry),'deliberately accepted candidate');const rejected=child.props.writeCandidateInput('stale candidate',receipt);assert.equal(rejected.accepted,false);assert.equal(store.value(entry),'deliberately accepted candidate');
  }
 });}finally{activateWorkspaceFieldActor(null);if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
