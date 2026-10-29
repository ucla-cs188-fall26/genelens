import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
for(const [file,kind,collection,exportLabel] of [['OptimizationPanel.jsx','knockout','analyses','Export solution'],['ResearchPanel.jsx','rare','researchRuns','Export research result']])test(file+' historical inspection names the actual older selected saved event',async()=>{
 const actor='historical-inspection-'+kind,workspaceId=actor,input={config:{cases:10,months:1}},manifest=finishAnalysisRun(await createAnalysisRun({module:kind,input,workspaceId,scope:'scenario'})),older={id:'older-event',kind,input:{...input,opaque:'retained-original-record-field'},result:{status:'Original older output',metrics:{}},manifest},newer={id:'newer-event',kind,input,result:{status:'Newer output',metrics:{}},manifest},exports=[];
 await mountedProviderUI(file,{workspaceId,actorId:actor,annotationUserId:actor,state:{...initialState(),[collection]:[older,newer]},readOnly:true,replayRevision:17,onInspectRun(){},onError(){}},{download:(...args)=>exports.push(args),realWorkspaceFields:true,api:async()=>[],useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  await f.act(async()=>f.find(node=>node.type==='button'&&node.props.key===older.id).props.onClick());
  const identity=f.all(node=>node.type==='p'&&node.props.role==='status').map(text).find(value=>value.startsWith('Historical saved event'));
  assert.match(identity,/Historical saved event older-event at revision 17/);assert.deepEqual(JSON.parse(f.find(node=>node.type==='textarea').props.value),older.input,'Original saved row input fields remain inspectable even when manifest input is separately retained');
  await f.act(async()=>f.find(node=>node.props?.['aria-label']===exportLabel).props.onClick());const packet=JSON.parse(exports[0][1]);assert.equal(packet.result.status,'Original older output');assert.deepEqual(packet.input,file==='OptimizationPanel.jsx'?manifest.inputs:older.input);
 });
});
