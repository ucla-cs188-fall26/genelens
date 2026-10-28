import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {guidesMatchWorkspace} from '../src/annotation-provenance.js';

for(const mode of ['editor','viewer','replay'])test(`actual verified guide display affordance names shared-overlay permission in ${mode}`,async()=>{
 const prior=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
 const actor='guide-permission-'+mode,workspaceId=actor,kind='crispr',sequence='AC'.repeat(10)+'AGG',state=applyAction(initialState(),{id:'permission-source',type:'load',payload:{genome:'custom',chrom:'construct',start:0,sequence,source:'SIMULATED',tracks:[]}}),guide={id:'verified',position:0,positionMeaning:'site-start',chrom:state.chrom,strand:'+',sequence:sequence.slice(0,20),pam:'AGG'},input={targets:['target'],candidates:[guide]},result={status:'Optimal',feasible:true,selected:[guide],solver:'SIMULATED recorded output'},manifest=finishAnalysisRun(await createAnalysisRun({module:kind,input,state,workspaceId})),source={genome:state.genome,chrom:state.chrom,start:0,sequence,reference:sequence},calls=[],downloads=[];
 assert.equal(guidesMatchWorkspace(result.selected,source,state),true);state.analyses=[{id:'record',kind,input,result,manifest}];
 activateWorkspaceFieldActor(actor);for(const [field,value] of Object.entries({input:JSON.stringify(input),result,resultInput:input,resultSource:source,runManifest:manifest}))workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,field,null),value);
 workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization','ownership:'+kind,{}),{$dataset:'user-supplied'});
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state,readOnly:mode==='replay',replayRevision:mode==='replay'?1:null,mutationsAllowed:mode!=='viewer',onShowGuides:guides=>calls.push(guides),onError(){throw Error('Unexpected display error');}},{initialFields:{kind},download:(...args)=>downloads.push(args),api:async(_path,body)=>{assert.equal(body,undefined,'Viewing must not run a job');return {runs:[]};},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  const button=f.find(node=>node.type==='button'&&text(node).includes('View selected CRISPR guides in 3D'));assert.ok(button);assert.equal(button.props.disabled,mode!=='editor');
  if(mode!=='editor'){assert.equal(typeof button.props['aria-describedby'],'string');const reason=f.find(node=>node.props.id===button.props['aria-describedby']);assert.ok(reason,'Disabled control has a linked visible explanation');assert.match(text(reason),mode==='replay'?/Historical view/:/permission/);assert.match(text(reason),/shared.*overlay/i);}
  await f.act(async()=>button.props.onClick());assert.equal(calls.length,mode==='editor'?1:0);
  await f.act(async()=>f.find(node=>node.type==='button'&&node.props['aria-label']==='Export solution').props.onClick());const artifact=JSON.parse(downloads.at(-1)[1]);assert.deepEqual(artifact.result,result);assert.deepEqual(artifact.input,input);assert.equal(artifact.manifest.id,manifest.id);
 });}finally{activateWorkspaceFieldActor(null);if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});
