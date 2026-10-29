import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
const services=downloads=>({realWorkspaceFields:true,download:(...args)=>downloads.push(args),api:async()=>[],useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}});
async function records(workspaceId){const input={sequence:'GCT',protein:'A',geneticCode:1},result={status:'Original output',sequence:'GCC'};return Promise.all(['codon','assembly'].map(async(kind,index)=>({id:'record-'+index,kind,input,result,manifest:finishAnalysisRun(await createAnalysisRun({module:kind,input,workspaceId,scope:'scenario'}))})));}
test('actual old mode-strip callback cannot switch private draft or emit input intent after another recorded display mode replaces it',async()=>{
 const actor='retained-inspection-mode',workspaceId=actor,analyses=await records(workspaceId),intents=[],downloads=[];
 await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state:{...initialState(),analyses},onInputIntent:(...args)=>intents.push(args),onError(){}},services(downloads),async f=>{
  await f.act(async()=>f.find(node=>node.props?.key===analyses[0].id).props.onClick());const stale=f.find(node=>node.type==='button'&&node.props.key==='motif').props.onClick;
  await f.act(async()=>f.find(node=>node.props?.key===analyses[1].id).props.onClick());const original=workspaceFieldStore.inspectDeclaredField(workspaceId,'optimization','recordInspection').value,before=intents.length;
  await f.act(async()=>stale());assert.equal(workspaceFieldStore.inspectDeclaredField(workspaceId,'optimization','kind').value,'crispr');assert.equal(workspaceFieldStore.inspectDeclaredField(workspaceId,'optimization','recordInspection').value,original);assert.equal(intents.length,before);
 });
});
test('actual original child comparison export retires with replaced recorded display mode but same-owner stale-DNA artifact remains exportable',async()=>{
 const actor='retained-inspection-comparison',workspaceId=actor,analyses=await records(workspaceId),state={...initialState(),sequence:'GCT',reference:'GCT',analyses},downloads=[];
 await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state,onError(){}},services(downloads),async parent=>{
  await parent.act(async()=>parent.find(node=>node.props?.key===analyses[0].id).props.onClick());const child=parent.find(node=>typeof node.type==='function'&&node.type.name==='SequenceProposal');assert.ok(child);
  await parent.act(async()=>{await mountedProviderUI('SequenceProposal.jsx',{...child.props,annotationUserId:actor},services(downloads),async f=>{
   const retained=f.find(node=>node.type==='button'&&text(node)==='Export proposal comparison').props.onClick;retained();assert.equal(downloads.length,1);const original=JSON.parse(downloads[0][1]);
   parent.renderSync({state:{...state,sequence:'TTT',reference:'TTT'}});retained();assert.equal(downloads.length,2,'Same owner stale-DNA original artifact export stays available');assert.deepEqual(JSON.parse(downloads[1][1]),original);
   parent.renderSync({state});await parent.act(async()=>parent.find(node=>node.props?.key===analyses[1].id).props.onClick());retained();assert.equal(downloads.length,2,'Replaced recorded display comparison must not export from retired child');
  });});
 });
});

test('actual retained original JSON import cannot announce intent or read private file while recorded output is inspected',async()=>{
 const actor='retained-inspection-import',workspaceId=actor,analyses=await records(workspaceId),intents=[],downloads=[];let reads=0;
 await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state:{...initialState(),analyses},onInputIntent:()=>intents.push('intent'),onError(){}},services(downloads),async f=>{
  const label=f.find(node=>node.type==='label'&&text(node).trim()==='Import JSON'),retained=label.children.find(node=>node?.type==='input').props.onChange;
  await f.act(async()=>f.find(node=>node.props?.key===analyses[0].id).props.onClick());const before=intents.length;
  await f.act(async()=>retained({target:{files:[{size:2,text:async()=>{reads++;return '{}';}}]}}));assert.equal(reads,0);assert.equal(intents.length,before);
 });
});

test('actual retained Use open sequence button cannot emit input intent after recorded displays replace its draft surface',async()=>{
 const actor='retained-inspection-open-sequence',workspaceId=actor,analyses=await records(workspaceId),intents=[],downloads=[];
 await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state:{...initialState(),analyses},onInputIntent:()=>intents.push('intent'),onError(){}},services(downloads),async f=>{
  const retained=f.find(node=>node.type==='button'&&text(node).includes('Use open sequence')).props.onClick;
  await f.act(async()=>f.find(node=>node.props?.key===analyses[0].id).props.onClick());await f.act(async()=>f.find(node=>node.props?.key===analyses[1].id).props.onClick());const before=intents.length,inspection=workspaceFieldStore.inspectDeclaredField(workspaceId,'optimization','recordInspection').value;
  await f.act(async()=>retained());assert.equal(intents.length,before,'Retired draft preparation must not invalidate current recorded inspection intent');assert.equal(workspaceFieldStore.inspectDeclaredField(workspaceId,'optimization','recordInspection').value,inspection);
 });
});
