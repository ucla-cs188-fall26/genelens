import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';

const services=downloads=>({download:(...args)=>downloads.push(args),api:async(_path,body)=>{assert.equal(body,undefined,'Comparison export must not run science');return {runs:[]};},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}});
for(const retirement of ['actor','workspace','kind','readonly-current','stale-current'])test(`actual parent-owned proposal export refuses retired ${retirement} callback`,async()=>{
 const prior=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
 const actor='proposal-export-'+retirement,workspaceId=actor,kind='codon',input={sequence:'GCT',protein:'A',geneticCode:1},result={status:'Optimal',sequence:'GCC'},manifest=finishAnalysisRun(await createAnalysisRun({module:kind,input,workspaceId,scope:'scenario'})),state={...initialState(),genome:'custom',sequence:'GCT',reference:'GCT'},downloads=[];
 state.analyses=[{id:'record',kind,input,result,manifest}];activateWorkspaceFieldActor(actor);for(const [field,value] of Object.entries({input:JSON.stringify(input),result,resultInput:input,resultSource:null,runManifest:manifest}))workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,field,null),value);
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state,readOnly:retirement==='readonly-current',replayRevision:retirement==='readonly-current'?1:null,onError(){throw Error('Unexpected export error');}},{...services(downloads),initialFields:{kind}},async parent=>{
  const child=parent.find(node=>typeof node.type==='function'&&node.type.name==='SequenceProposal');assert.ok(child);
  await parent.act(async()=>{await mountedProviderUI('SequenceProposal.jsx',{...child.props,annotationUserId:actor},services(downloads),async f=>{
   const retained=f.find(node=>node.type==='button'&&text(node)==='Export proposal comparison').props.onClick;retained();assert.equal(downloads.length,1);const original=JSON.parse(downloads[0][1]);assert.deepEqual(original.manifest,manifest);assert.equal(original.proposal.original,'GCT');assert.equal(original.proposal.candidate,'GCC');
   if(retirement==='readonly-current'||retirement==='stale-current'){if(retirement==='stale-current')parent.renderSync({state:{...state,sequence:'TTT',reference:'TTT'}});retained();assert.equal(downloads.length,2,'Current-owner readonly/stale comparison remains exportable');assert.deepEqual(JSON.parse(downloads[1][1]),original);return;}
   if(retirement==='actor')await parent.act(async()=>activateWorkspaceFieldActor('other-proposal-actor'));else if(retirement==='workspace')parent.renderSync({workspaceId:'other-proposal-workspace'});else {await parent.act(async()=>parent.find(node=>node.type==='button'&&text(node)==='Genome assembly').props.onClick());parent.renderSync({});}
   retained();assert.equal(downloads.length,1,'Retired parent export must not download original private scientific inputs');
  });});
 });}finally{activateWorkspaceFieldActor(null);if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});

test('actual proposal permits mounted readonly and stale comparison exports but retires after unmount',async()=>{
 const input={sequence:'GCT',protein:'A',geneticCode:1},result={sequence:'GCC'},manifest=finishAnalysisRun(await createAnalysisRun({module:'codon',input,workspaceId:'proposal-readonly-export',scope:'scenario'})),downloads=[];let retained;
 await mountedProviderUI('SequenceProposal.jsx',{manifest,result,state:{...initialState(),genome:'custom',sequence:'TTT',reference:'TTT'},readOnly:true},services(downloads),async f=>{retained=f.find(node=>node.type==='button'&&text(node)==='Export proposal comparison').props.onClick;retained();assert.equal(downloads.length,1);const original=JSON.parse(downloads[0][1]);assert.deepEqual(original.manifest,manifest);assert.equal(original.proposal.original,'GCT');assert.equal(original.proposal.candidate,'GCC');await f.render({state:{...initialState(),genome:'custom',sequence:'AAA',reference:'AAA'}});f.find(node=>node.type==='button'&&text(node)==='Export proposal comparison').props.onClick();assert.equal(downloads.length,2);});
 retained();assert.equal(downloads.length,2,'Unmounted comparison export must not download captured private inputs');
});
