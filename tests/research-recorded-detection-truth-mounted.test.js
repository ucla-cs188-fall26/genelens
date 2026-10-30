import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {mountedProviderUI,text,nodes} from './helpers/provider-ui-mounted.js';

for(const value of [null,'0.5',-.1,1.1,false,true,{},0,.5,1])test('accepted recorded tissue detection '+JSON.stringify(value)+' preserves available probability truth and exact original export',async()=>{
 const input={original:'retained'},result={status:'Recorded original tissue result',per_gene:{'Original gene':value,'Valid companion':.5},unknown:{retained:[17,false]}},manifest={id:'tissue-'+JSON.stringify(value),module:'tissue',status:'completed',inputs:input,valueKind:'simulated'},record={id:manifest.id,kind:'tissue',input,result,manifest};
 const state={...applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-research-probability',start:0,sequence:'AACCGGTT',tracks:[]}}),researchRuns:[record]},exports=[];
 const imported=validateProjectBundle(JSON.parse(JSON.stringify({state,initial:state,events:[],revision:0})));
 assert.deepEqual(imported.state.researchRuns[0],record,'original project importer accepts and preserves these recorded result fields');
 await mountedProviderUI('ResearchPanel.jsx',{workspaceId:manifest.id,actorId:'probability-owner',state:imported.state,readOnly:true,replayRevision:0,onRecord(){assert.fail('recorded inspection cannot compute');},onError(message){assert.fail(message);},onInspectRun(){}},{realWorkspaceFields:true,api:async()=>[],download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async ui=>{
  const rows=ui.all(node=>node.props?.className==='ancestry-row');
  const original=rows.find(row=>text(nodes(row,node=>node.type==='span')[0])==='Original gene');
  assert.ok(original,'original supplied gene remains visible');
  const available=Number.isFinite(value)&&value>=0&&value<=1;
  assert.equal(text(nodes(original,node=>node.type==='strong')[0]).replace(/\s+/g,''),available?(value*100).toFixed(1)+'%detectionprobability':'Detectionprobabilityunavailable');
  assert.equal(nodes(original,node=>node.type==='div'&&node.props?.style&&Object.hasOwn(node.props.style,'width')).length,available?1:0,'an unavailable original has no quantitative bar');
  const companion=rows.find(row=>text(nodes(row,node=>node.type==='span')[0])==='Valid companion');
  assert.equal(text(nodes(companion,node=>node.type==='strong')[0]).replace(/\s+/g,''),'50.0%detectionprobability','each gene retains independent availability');
  await ui.act(async()=>ui.find(node=>node.props?.['aria-label']==='Export research result').props.onClick());assert.equal(exports.length,1);
  const packet=JSON.parse(exports[0][1]);assert.deepEqual(packet.result,result);assert.deepEqual(packet.input,input);assert.deepEqual(packet.manifest,manifest);
 });
});
for(const value of [null,'0.5',[.5],false,0])test('accepted recorded tissue whole probability shape '+JSON.stringify(value)+' retains originals without inventing gene rows',async()=>{
 const input={original:'retained'},result={status:'Recorded original tissue result',per_gene:value,unknown:{retained:[17,false]}},manifest={id:'tissue-shape-'+JSON.stringify(value),module:'tissue',status:'completed',inputs:input,valueKind:'simulated'},record={id:manifest.id,kind:'tissue',input,result,manifest};
 const state={...applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-research-probability',start:0,sequence:'AACCGGTT',tracks:[]}}),researchRuns:[record]},exports=[];
 const imported=validateProjectBundle(JSON.parse(JSON.stringify({state,initial:state,events:[],revision:0})));
 assert.deepEqual(imported.state.researchRuns[0],record);
 await mountedProviderUI('ResearchPanel.jsx',{workspaceId:manifest.id,actorId:'probability-owner',state:imported.state,readOnly:true,replayRevision:0,onRecord(){assert.fail('recorded inspection cannot compute');},onError(message){assert.fail(message);},onInspectRun(){}},{realWorkspaceFields:true,api:async()=>[],download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async ui=>{
  assert.equal(ui.all(node=>node.props?.className==='ancestry-row').length,0,'unsupported shape cannot invent gene labels from string/array indices');
  assert.ok(ui.all(node=>node.props?.role==='status').some(node=>text(node).includes('Recorded detection-probability preview unavailable')));
  await ui.act(async()=>ui.find(node=>node.props?.['aria-label']==='Export research result').props.onClick());assert.equal(exports.length,1);const packet=JSON.parse(exports[0][1]);assert.deepEqual(packet.result,result);assert.deepEqual(packet.input,input);assert.deepEqual(packet.manifest,manifest);
 });
});
