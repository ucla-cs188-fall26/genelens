import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';

for(const panel of ['optimization','research'])for(const recordedHash of [null,'a'.repeat(64)])test(panel+' original accepted historical manifest '+(recordedHash?'with':'without')+' input hash remains inspectable/exportable',async()=>{
 const kind=panel==='optimization'?'motif':'rare',input=panel==='optimization'?{sequence:'AACCGGTT',pattern:'CC'}:{policy:'greedy',config:{cases:10,months:1,seed:42}},result=panel==='optimization'?{status:'Recorded original',pattern:'CC',hits:[]}:{status:'Recorded original simulation',metrics:{}},manifest={id:'legacy-original',module:kind,status:'completed',inputs:input,valueKind:'simulated',unknown:{retained:[7,false]},...(recordedHash?{inputHash:recordedHash}:{})},record={id:'legacy-row',kind,input,result,manifest},state={...applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-legacy-header',start:0,sequence:'AACCGGTT',tracks:[]}}),[panel==='optimization'?'analyses':'researchRuns']:[record]},exports=[];
 assert.doesNotThrow(()=>validateProjectBundle({state,initial:state,events:[],revision:0}),'original importer accepts this inert historical record');
 const file=panel==='optimization'?'OptimizationPanel.jsx':'ResearchPanel.jsx';
 await mountedProviderUI(file,{workspaceId:'legacy-header-'+panel+'-'+!!recordedHash,actorId:'legacy-owner',annotationUserId:'legacy-owner',state,readOnly:true,replayRevision:0,onRecord(){assert.fail('inspection cannot compute');},onError(message){assert.fail(message);},onInspectRun(){}},{realWorkspaceFields:true,api:async()=>[],download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async ui=>{
  const statuses=ui.all(node=>node.props?.role==='status').map(text).join(' ');
  if(recordedHash)assert.ok(statuses.includes(recordedHash.slice(0,16)));else assert.match(statuses,/(?:hash|SHA-256).*(?:not recorded|unavailable)/i,'missing original hash must be explicit rather than inferred');
  await ui.act(async()=>ui.find(node=>node.props?.['aria-label']===(panel==='optimization'?'Export solution':'Export research result')).props.onClick());
  assert.equal(exports.length,1);const packet=JSON.parse(exports[0][1]);assert.deepEqual(packet.manifest,manifest);assert.deepEqual(packet.input,input);assert.deepEqual(packet.result,result);assert.equal(Object.hasOwn(packet.manifest,'inputHash'),!!recordedHash);
 });
});

