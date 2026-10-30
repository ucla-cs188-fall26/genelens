import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';

for(const kind of ['population-crispr','ancestry'])for(const value of [null,'0.5',0,.5])test('accepted original '+kind+' percentage '+JSON.stringify(value)+' keeps unavailable distinct from zero',async()=>{
 const unavailable=typeof value!=='number',input={original:'retained'},result=kind==='ancestry'?{status:'Recorded original',scores:[{population:'Original group',relativeLikelihood:value}],unknown:{retained:[17,false]}}:{status:'Recorded original',populationCoverage:value,requiredPopulationCoverage:value,unknown:{retained:[17,false]}},manifest={id:kind+'-'+JSON.stringify(value),module:kind,inputs:input},record={id:manifest.id,kind,input,result,manifest},state={...applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-percentage',start:0,sequence:'AACCGGTT',tracks:[]}}),analyses:[record]},exports=[];
 const imported=validateProjectBundle(JSON.parse(JSON.stringify({state,initial:state,events:[],revision:0})));
 assert.deepEqual(imported.state.analyses[0],record,'actual project import accepts and preserves original percentage fields');
 await mountedProviderUI('OptimizationPanel.jsx',{workspaceId:manifest.id,actorId:'percentage-owner',annotationUserId:'percentage-owner',state:imported.state,readOnly:true,replayRevision:0,onRecord(){assert.fail('inspection cannot compute');},onError(message){assert.fail(message);},onInspectRun(){}},{realWorkspaceFields:true,api:async()=>[],download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async ui=>{
  const row=ui.find(node=>node.props?.className===(kind==='ancestry'?'ancestry-row':'result-metric'));
  const displayed=text(row);
  if(unavailable)assert.match(displayed,/Unavailable/,'accepted missing/textual original value must not be coerced into a numerical percentage');
  else assert.match(displayed,new RegExp((value*100).toFixed(1).replace('.','\\.')+'\\s*%'));
  await ui.act(async()=>ui.find(node=>node.props?.['aria-label']==='Export solution').props.onClick());assert.equal(exports.length,1);assert.deepEqual(JSON.parse(exports[0][1]).result,result,'exact original null/string/numeric result is exported unchanged');
 });
});
