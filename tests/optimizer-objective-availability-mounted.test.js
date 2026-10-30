import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';

const cases=[
 {name:'finite positive',objective:7,feasible:true,expected:'7.0000'},
 {name:'valid zero',objective:0,feasible:true,expected:'0.0000'},
 {name:'finite negative',objective:-2,feasible:true,expected:'-2.0000'},
 {name:'missing feasible objective',objective:null,feasible:true,expected:'Unavailable'},
 {name:'infeasible null objective',objective:null,feasible:false,expected:'Unavailable'},
 {name:'infeasible finite diagnostic',objective:7,feasible:false,expected:'Unavailable'},
 {name:'numeric-looking legacy text',objective:'0',feasible:true,expected:'Unavailable'},
 {name:'non-finite diagnostic',objective:Infinity,feasible:true,expected:'Unavailable'},
];
for(const scenario of cases)test('original optimizer metric '+scenario.name+' preserves raw result/export',async()=>{
 const kind='regulatory',input={genes:[],steps:1},result={status:scenario.feasible?'Optimal':'Infeasible',solver:'Original supplied solver',objective:scenario.objective,feasible:scenario.feasible,diagnostics:{retained:[17,false]}},manifest={id:'objective-'+scenario.name,module:kind,inputs:input},record={id:manifest.id,kind,input,result,manifest},state={...applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-objective',start:0,sequence:'AACCGGTT',tracks:[]}}),analyses:[record]},exports=[];
 await mountedProviderUI('OptimizationPanel.jsx',{workspaceId:manifest.id,actorId:'objective-owner',annotationUserId:'objective-owner',state,readOnly:true,replayRevision:0,onRecord(){assert.fail('inspection cannot compute');},onError(message){assert.fail(message);},onInspectRun(){}},{realWorkspaceFields:true,api:async()=>[],download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async ui=>{
  const metric=ui.find(node=>node.props?.className==='result-metric'&&text(node).includes('OBJECTIVE VALUE'));
  assert.ok(metric,'original objective row remains present');
  assert.equal(text(metric).replace('OBJECTIVE VALUE','').trim(),scenario.expected);
  await ui.act(async()=>ui.find(node=>node.props?.['aria-label']==='Export solution').props.onClick());
  assert.equal(exports.length,1);assert.deepEqual(JSON.parse(exports[0][1]).result,JSON.parse(JSON.stringify(result)),'original JSON export representation remains unchanged');
  assert.equal(result.objective,scenario.objective,'display never rewrites original objective');
 });
});
