import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
for(const [file,panel,kind,collection] of [['OptimizationPanel.jsx','optimization','codon','analyses'],['ResearchPanel.jsx','research','tissue','researchRuns']])test(file+' original saved inspection resumes after panel remount without retaining old session',async()=>{
 const actor='resume-inspection-'+panel,input={sequence:'GCT',protein:'A',geneticCode:1,config:{cases:10,months:1}},result={status:'Recorded output',metrics:{},per_gene:{}},manifest=finishAnalysisRun(await createAnalysisRun({module:kind,input,workspaceId:actor,scope:'scenario'})),row={id:'original-run',kind,input,result,manifest},state={...initialState(),[collection]:[row]};
 await mountedProviderUI(file,{workspaceId:actor,actorId:actor,annotationUserId:actor,state,onError(){}},{realWorkspaceFields:true,api:async()=>[],useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  await f.act(async()=>f.find(node=>node.props?.key===row.id).props.onClick());
  const entry=workspaceFieldStore.acquire(actor,panel,'recordInspection',null),old=workspaceFieldStore.value(entry);assert.equal(old.recordId,row.id);
  await f.render({key:'returned-panel',state:structuredClone(state)});
  const next=workspaceFieldStore.value(entry);assert.ok(next,'Original selected saved result survives a family switch');assert.notEqual(next,old,'Old transient session is released, never reused');assert.equal(next.recordId,row.id);
  await f.act(async()=>f.find(node=>node.type==='button'&&text(node)==='Return to current draft').props.onClick());assert.equal(workspaceFieldStore.value(entry),null);await f.render({key:'after-explicit-return'});assert.equal(workspaceFieldStore.value(entry),null,'Explicit Return to draft does not auto-reopen saved output');
 });
});
