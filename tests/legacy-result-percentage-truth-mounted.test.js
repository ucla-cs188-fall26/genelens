import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {mountedProviderUI,text,nodes} from './helpers/provider-ui-mounted.js';

const cases=['population-crispr','ancestry'].flatMap(kind=>[null,'0.5',0,.5,-.1,1.1].map(value=>({kind,value,required:value}))).concat([{kind:'population-crispr',value:.5,required:null},{kind:'population-crispr',value:null,required:.5}]);
const expected=value=>Number.isFinite(value)&&value>=0&&value<=1?(value*100).toFixed(1)+'%':'Unavailable';
for(const {kind,value,required} of cases)test('accepted original '+kind+' percentage '+JSON.stringify(value)+' required '+JSON.stringify(required)+' keeps unavailable distinct from zero',async()=>{
 const input={original:'retained'},result=kind==='ancestry'?{status:'Recorded original',scores:[{population:'Original group',relativeLikelihood:value}],unknown:{retained:[17,false]}}:{status:'Recorded original',populationCoverage:value,requiredPopulationCoverage:required,unknown:{retained:[17,false]}},manifest={id:kind+'-'+JSON.stringify(value)+'-'+JSON.stringify(required),module:kind,inputs:input},record={id:manifest.id,kind,input,result,manifest},state={...applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-percentage',start:0,sequence:'AACCGGTT',tracks:[]}}),analyses:[record]},exports=[];
 const imported=validateProjectBundle(JSON.parse(JSON.stringify({state,initial:state,events:[],revision:0})));
 assert.deepEqual(imported.state.analyses[0],record,'actual project import accepts and preserves original percentage fields');
 await mountedProviderUI('OptimizationPanel.jsx',{workspaceId:manifest.id,actorId:'percentage-owner',annotationUserId:'percentage-owner',state:imported.state,readOnly:true,replayRevision:0,onRecord(){assert.fail('inspection cannot compute');},onError(message){assert.fail(message);},onInspectRun(){}},{realWorkspaceFields:true,api:async()=>[],download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async ui=>{
  const row=ui.find(node=>node.props?.className===(kind==='ancestry'?'ancestry-row':'result-metric'));
  const numeric=text(nodes(row,node=>node.type==='strong')[0]).replace(/\s+/g,'');
  assert.equal(numeric,expected(value)+(kind==='ancestry'?'relativelikelihood':''),'the achieved value has its own display truth');
  if(kind==='population-crispr')assert.ok(text(nodes(row,node=>node.type==='span')[0]).replace(/\s+/g,'').endsWith(expected(required)),'required coverage is independently available/unavailable');
  else assert.equal(nodes(row,node=>node.type==='div'&&node.props?.style&&Object.hasOwn(node.props.style,'width')).length,expected(value)==='Unavailable'?0:1,'unavailable likelihood has no quantitative bar');
  await ui.act(async()=>ui.find(node=>node.props?.['aria-label']==='Export solution').props.onClick());assert.equal(exports.length,1);assert.deepEqual(JSON.parse(exports[0][1]).result,result,'exact original null/string/numeric result is exported unchanged');
 });
});
