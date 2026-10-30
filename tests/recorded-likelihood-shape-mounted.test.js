import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';

for(const scores of ['Legacy diagnostic text',{originalRows:2},[null],[{population:{recorded:'group'},relativeLikelihood:.5}]])test('accepted original likelihood shape '+JSON.stringify(scores)+' stays inspectable and exports unchanged',async()=>{
 const kind='ancestry',input={original:'SIMULATED recorded diagnostics'},result={status:'Recorded diagnostic',scores,unknown:{retained:[17,false]}},manifest={id:'original-shape-'+JSON.stringify(scores),module:kind,inputs:input},record={id:manifest.id,kind,input,result,manifest};
 const state={...applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-record-shape',start:0,sequence:'AACCGGTT',tracks:[]}}),analyses:[record]},exports=[];
 const imported=validateProjectBundle(JSON.parse(JSON.stringify({state,initial:state,events:[],revision:0})));assert.deepEqual(imported.state.analyses[0],record);
 await mountedProviderUI('OptimizationPanel.jsx',{workspaceId:manifest.id,actorId:'record-shape-owner',annotationUserId:'record-shape-owner',state:imported.state,readOnly:true,replayRevision:0,onRecord(){assert.fail('inspection cannot compute');},onError(message){assert.fail(message);},onInspectRun(){}},{realWorkspaceFields:true,api:async()=>[],download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async ui=>{
  assert.ok(ui.find(node=>text(node).includes('Recorded relative-likelihood preview unavailable.')),'unrecognized shape is unavailable, never a fabricated empty score list');
  assert.equal(ui.find(node=>node.props?.className==='ancestry-row'),undefined);
  await ui.act(async()=>ui.find(node=>node.props?.['aria-label']==='Export solution').props.onClick());assert.equal(exports.length,1);assert.deepEqual(JSON.parse(exports[0][1]).result,result);
 });
});
