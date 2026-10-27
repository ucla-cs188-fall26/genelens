import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationOwner,workspacePublicationScope} from '../src/owned-workspace-publication.js';
import {prepareOwnedCustomGeneOverview} from '../src/owned-custom-gene-overview.js';
import {customGeneOverview} from '../shared/custom-gene-overview.js';
import {parseImport} from '../shared/import-format.js';
import {partitionImportedRecords} from '../shared/import-source-context.js';
import {initialState,applyAction} from '../shared/model.js';
import React,{act,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {useOwnedCustomGeneOverview,matchesNativeWorkingOverviewState} from '../src/use-owned-custom-gene-overview.js';

const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
function fixture(){const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),workRef={current:{id:'A'}},authRef={current:{phase:'verified',userId:'u'}},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef:{current:{userId:'u'}},workRef,loadRef:{current:0},governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner);return {governor,owner,scope,workRef,authRef};}
async function native(f,state){const original=globalThis.fetch;let cap;try{const raw={id:'A',revision:0,members:['u'],state,events:[]},text=JSON.stringify(raw);globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true});const value=await api('/workspaces/A',undefined,{workspacePublication:cap}),token=f.owner.prepareAccept(value);f.workRef.current=value;assert.equal(token.commit(),true);return value;}finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=original;}}
const state=features=>({genome:'custom',chrom:'local',start:100,sequence:'A'.repeat(200),reference:'A'.repeat(200),overlays:{},tracks:[{id:'genes',kind:'genes',source:'SIMULATED',features}]});

test('actual native custom overview preserves complete scientific metadata, fragments and original coverage oracle',async()=>{
 const f=fixture();let result;try{const raw=state([{id:'one',start:101,end:112,mappedSegments:[{start:101,end:104},{start:109,end:112}],details:{unusual:{deep:[1,2,3]}}},{id:'foreign',start:101,end:104,chrom:'other'},{id:'last',start:115,end:120}]),workspace=await native(f,raw);let admitted=false,yields=0;
  result=await prepareOwnedCustomGeneOverview(workspace,{scope:f.scope,isCurrent:()=>true,onSourceAdmitted:()=>admitted=true,schedule:()=>{yields++;return Promise.resolve();},workQuantum:7});assert.equal(admitted,true);assert.ok(yields>0);assert.deepEqual(result.overview,customGeneOverview(workspace.state));assert.equal(result.completeGenes.length,3);assert.equal(result.completeGenes[0].details,workspace.state.tracks[0].features[0].details);assert.equal(Object.isFrozen(result.completeGenes),true);assert.equal(result.isCurrent(),true);
  f.owner.forgetCurrent();assert.equal(result.isCurrent(),false);assert.ok(f.governor.diagnostics().used.retainedBytes>0);result.release();result=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{result?.release();f.owner.retire();f.governor.dispose();}
});

test('cloned workspace and wrong actor scope cannot mint a custom overview publication',async()=>{
 const f=fixture();try{const workspace=await native(f,state([{id:'one',start:101,end:104}]));await assert.rejects(prepareOwnedCustomGeneOverview(structuredClone(workspace),{scope:f.scope,isCurrent:()=>true}),{name:'UnpreparableInputError'});await assert.rejects(prepareOwnedCustomGeneOverview(workspace,{scope:{...f.scope,actorId:'other'},isCurrent:()=>true}),{name:'UnpreparableInputError'});}finally{f.owner.retire();f.governor.dispose();}
});

test('custom overview cannot publish ready while its derived output grant waits for actual capacity',async()=>{
 const f=fixture(),controller=new AbortController();let blocker,pending,settled=false,admitted=false;
 try{const workspace=await native(f,state([{id:'one',start:101,end:111}])),baseline=f.governor.diagnostics().used;pending=prepareOwnedCustomGeneOverview(workspace,{scope:f.scope,isCurrent:()=>true,signal:controller.signal,workQuantum:1,onSourceAdmitted:()=>admitted=true,schedule:async receipt=>{if(receipt.phase==='working-overview-output-census'&&!blocker){const status=f.scope.ledger.diagnostics();blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,retainedBytes:status.capacity.retainedBytes-status.used.retainedBytes}});await blocker.ready;}}});pending.then(()=>settled=true,()=>settled=true);const rejected=assert.rejects(pending,{name:'AbortError'});for(let n=0;n<500;n++)await Promise.resolve();assert.equal(admitted,true);assert.ok(blocker);assert.equal(settled,false);assert.equal(f.scope.ledger.diagnostics().waiting,1);controller.abort();await rejected;assert.equal(f.scope.ledger.diagnostics().waiting,0);blocker.release();blocker.finish();blocker=null;assert.deepEqual(f.governor.diagnostics().used,baseline);
 }finally{controller.abort();blocker?.release();blocker?.finish();await pending?.catch(()=>{});f.owner.retire();f.governor.dispose();}
});

test('native custom overview retains scientific tail after the original 4000 individual geometry budget',async()=>{
 const f=fixture();let result;try{const workspace=await native(f,state(Array.from({length:5001},(_,i)=>({id:'g'+i,start:101+i%100,end:102+i%100,details:{originalIndex:i}}))));result=await prepareOwnedCustomGeneOverview(workspace,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});assert.equal(result.completeGenes.length,5001);assert.equal(result.overview.genes.length,4000);assert.equal(result.completeGenes.at(-1).details.originalIndex,5000);assert.equal(result.overview.counts.omittedFragments,1001);assert.deepEqual(result.overview,customGeneOverview(workspace.state));result.release();result=null;f.owner.forgetCurrent();assert.deepEqual(f.governor.diagnostics().used,zero);}finally{result?.release();f.owner.retire();f.governor.dispose();}
});

test('retirement during cooperative custom overview construction cannot publish partial evidence or retain scratch',async()=>{
 const f=fixture();try{const workspace=await native(f,state(Array.from({length:21},(_,i)=>({id:'g'+i,start:101+i,end:102+i,metadata:{retained:i}}))));let stopped=false;await assert.rejects(prepareOwnedCustomGeneOverview(workspace,{scope:f.scope,isCurrent:()=>true,workQuantum:2,schedule:receipt=>{if(receipt.phase==='working-overview-output-census'){stopped=true;f.owner.forgetCurrent();}return Promise.resolve();}}),{name:'AbortError'});assert.equal(stopped,true);assert.deepEqual(f.governor.diagnostics().used,zero);}finally{f.owner.retire();f.governor.dispose();}
});

test('actual native imported GFF projection keeps mapped gaps, source hashes and deeply nested metadata',async()=>{
 const f=fixture();let result;try{const text='local\tSIMULATED\tgene\t103\t108\t.\t+\t.\tID=gene1\nlocal\tSIMULATED\tmRNA\t103\t108\t.\t+\t.\tID=tx1;Parent=gene1\nlocal\tSIMULATED\texon\t103\t108\t.\t+\t.\tParent=tx1',parsed=parseImport(text,{format:'gff3',assembly:'custom',contigs:{local:120},minimums:{local:100}}),tracks=partitionImportedRecords(parsed,{assembly:'custom',coordinatePolicy:'declared-assembly',textHash:'SIMULATED_COMPLETE_HASH',name:'original',format:'gff3'},'original');let deep={tail:'unchanged'};for(let n=0;n<110;n++)deep={next:deep};tracks[0].features[0].deepMetadata=deep;
  const loaded=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'local',start:100,sequence:'A'.repeat(20),tracks}}),edited=applyAction(loaded,{id:'edit',type:'edit',payload:{start:4,end:6,sequence:'TTT'}}),workspace=await native(f,edited);result=await prepareOwnedCustomGeneOverview(workspace,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve(),workQuantum:31});assert.deepEqual(result.overview,customGeneOverview(workspace.state));assert.equal(workspace.state.tracks[0].importDataset.context.textHash,'SIMULATED_COMPLETE_HASH');assert.ok(result.completeGenes.length);assert.equal(result.completeGenes.find(item=>item.deepMetadata)?.deepMetadata,workspace.state.tracks[0].features[0].deepMetadata);
 }finally{result?.release();f.owner.retire();assert.deepEqual(f.governor.diagnostics().used,zero);f.governor.dispose();}
});

test('actual App overview expression activates native producer across analysis/view wrappers and retires on source change',async()=>{
 const f=fixture(),prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20});let value,legacyCalls=0,renders=0;
 try{const workspace=await native(f,state([{id:'one',start:101,end:111}])),baseline=f.governor.diagnostics().used,source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),start=source.indexOf('  const ownedWorkingOverviewCandidate='),end=source.indexOf('  const {committedDraftAcceptance',start);assert.ok(start>=0&&end>start);const names=['useMemo','useOwnedCustomGeneOverview','matchesNativeWorkingOverviewState','sceneLevel','state','sceneState','historyIndex','draftPending','work','publicationOwner','customGeneOverview'],actual=new Function(...names,source.slice(start,end)+';return {candidate:ownedWorkingOverviewCandidate,owned:ownedWorkingOverview,overview:workingGeneOverview};'),publicationOwner={readSupport:work=>{const descriptor=work===f.workRef.current?f.owner:null;return descriptor?{scope:f.scope}:null;}};
  function Probe({tick=0,enabled=true,currentWork=workspace}){renders++;const viewState={...currentWork.state,view:{span:1000+tick}},sceneState={...viewState,analyses:[{tick}]},context={useMemo,useOwnedCustomGeneOverview,matchesNativeWorkingOverviewState,sceneLevel:enabled?'chromosome':'sequence',state:viewState,sceneState,historyIndex:null,draftPending:false,work:currentWork,publicationOwner,customGeneOverview:value=>{legacyCalls++;return customGeneOverview(value);}};value=actual(...names.map(name=>context[name]));return null;}
  await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe,{})));assert.equal(value.candidate,true);assert.equal(value.owned.status,'ready');assert.equal(value.owned.sourceAdmitted,true);assert.deepEqual(value.overview,customGeneOverview(workspace.state));const overview=value.overview,calls=legacyCalls;
  for(let tick=1;tick<5;tick++){await act(async()=>root.render(React.createElement(Probe,{tick})));assert.equal(value.overview,overview);assert.equal(legacyCalls,calls,'admitted source cannot invoke synchronous legacy overview again');}assert.ok(renders<14);
  await act(async()=>root.render(React.createElement(Probe,{enabled:false})));assert.equal(value.overview,null);assert.deepEqual(f.governor.diagnostics().used,baseline);assert.equal(matchesNativeWorkingOverviewState(workspace,{...workspace.state,tracks:[...workspace.state.tracks]}),false);assert.equal(matchesNativeWorkingOverviewState(workspace,{...workspace.state,overlays:{}}),false);const replacement=await native(f,state([{id:'replacement',start:121,end:131}]));await act(async()=>root.render(React.createElement(Probe,{currentWork:replacement})));assert.equal(value.owned.status,'ready');assert.notEqual(value.overview,overview);assert.equal(value.overview.genes[0].sourceRecordId,'replacement');assert.equal(value.owned.isCurrent(),true);
 }finally{await act(async()=>root.unmount());f.owner.retire();assert.deepEqual(f.governor.diagnostics().used,zero);f.governor.dispose();if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
