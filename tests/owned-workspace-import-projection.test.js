import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {initialState,applyAction} from '../shared/model.js';
import {projectImportedTracks} from '../shared/import-source-context.js';
import {createWorkspacePublicationOwner,workspacePublicationScope} from '../src/owned-workspace-publication.js';
import {prepareOwnedWorkspaceImportProjection} from '../src/owned-reference-import-projection.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';

const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
function importedTrack(id){
 if(arguments.length===0)id='original';
 return {id:'import-original',kind:'genes',assembly:'custom',contig:'seq',source:'User import',importDataset:{id:'dataset',context:{assembly:'custom',coordinatePolicy:'resolved',format:'bed'},recordCount:1,contigs:['seq']},overflow:{retained:'all original metadata'},features:[{...(id===undefined?{}:{id}),start:1,end:7,anchor:{assembly:'custom',contig:'seq',kind:'interval',start0:1,end0:7},details:{retained:['exact','original']}}]};
}
async function fixture(run,{track=importedTrack(),deep=false}={}){
 const initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'seq',start:0,sequence:'ACGTACGT',tracks:[track],source:'Custom sequence'}}),state=applyAction(initial,{id:'insert',type:'edit',payload:{start:4,end:4,sequence:'AA'}});
 if(deep){let value={retained:'tail'};for(let n=0;n<100;n++)value={next:value};state.tracks[0].deepMetadata=value;}
 const raw={id:'A',owner:'u',members:[{id:'u'}],revision:2,initial,state,events:[]},policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A',revision:1}},loadRef={current:0},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),originalFetch=globalThis.fetch;
 let cap;
 try{
  cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const text=JSON.stringify(raw);globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const workspace=await api('/workspaces/A',undefined,{workspacePublication:cap}),token=owner.prepareAccept(workspace);workRef.current=workspace;assert.equal(token.commit(),true);owner.finishRead(cap);cap=null;
  await run({workspace,track:workspace.state.tracks[0],owner,scope,governor,policy,authRef,workRef});
 }finally{if(cap)owner.finishRead(cap);owner.retire();governor.dispose();globalThis.fetch=originalFetch;}
}

test('actual native saved import constructor retains every mapped fragment, metadata alias and legacy ID form',async()=>{
 for(const id of ['original',7,0,[],[1,[2,{}]],undefined])await fixture(async f=>{
  const expected=projectImportedTracks([f.track],f.workspace.state),result=await prepareOwnedWorkspaceImportProjection(f.track,f.workspace,{scope:f.scope,readState:()=>f.workspace.state,isCurrent:()=>true,schedule:()=>Promise.resolve()});
  try{assert.deepEqual(result.tracks,expected);assert.equal(result.tracks[0].features.length,2);assert.equal(result.tracks[0].importDataset,f.track.importDataset);assert.equal(result.tracks[0].overflow,f.track.overflow);assert.equal(result.tracks[0].features[0].details,f.track.features[0].details);assert.equal(result.counts.outputRows,2);assert.ok(result.counts.generatedUnits>=result.tracks[0].features.reduce((sum,feature)=>sum+feature.id.length,0));assert.equal(result.isCurrent(),true);assert.equal(Object.isFrozen(result.tracks[0].features[1].mappedSegments[0]),true);}
  finally{result.release();}
 },{track:importedTrack(id)});
});

test('native ordinary nonimported tracks preserve original null and primitive feature occurrences without new validation',()=>fixture(async f=>{
 const expected=projectImportedTracks([f.track],f.workspace.state),result=await prepareOwnedWorkspaceImportProjection(f.track,f.workspace,{scope:f.scope,readState:()=>f.workspace.state,isCurrent:()=>true});
 try{assert.deepEqual(result.tracks,expected);assert.equal(result.tracks[0],f.track);assert.equal(result.counts.outputRows,4);assert.deepEqual(result.tracks[0].features,[null,4,'text',{id:'tail',mappedSegments:[],mappingStatus:'unmapped'}]);}finally{result.release();}
},{track:{id:'ordinary',kind:'genes',features:[null,4,'text',{id:'tail'}]}}));

test('native saved constructor funds the unchanged legacy ID conversion error instead of relabeling a malformed ID',()=>fixture(async f=>{
 assert.throws(()=>projectImportedTracks([f.track],f.workspace.state),TypeError);
 await assert.rejects(prepareOwnedWorkspaceImportProjection(f.track,f.workspace,{scope:f.scope,readState:()=>f.workspace.state,isCurrent:()=>true}),TypeError);assert.equal(f.governor.diagnostics().used.readers,0);
},{track:importedTrack({toString:1})}));

test('unowned track getters and cloned canonical mapping cannot borrow native saved support',()=>fixture(async f=>{
 let reads=0;const unknown={get features(){reads++;throw Error('unowned feature access');}};
 await assert.rejects(prepareOwnedWorkspaceImportProjection(unknown,f.workspace,{scope:f.scope,readState:()=>f.workspace.state,isCurrent:()=>true}),{name:'UnpreparableInputError'});assert.equal(reads,0);
 await assert.rejects(prepareOwnedWorkspaceImportProjection({...f.track},f.workspace,{scope:f.scope,readState:()=>f.workspace.state,isCurrent:()=>true}),{name:'UnpreparableInputError'});
 const clone=structuredClone(f.workspace.state);await assert.rejects(prepareOwnedWorkspaceImportProjection(f.track,f.workspace,{scope:f.scope,readState:()=>clone,isCurrent:()=>true}),{name:'UnpreparableInputError'});
}));

test('native ordinary metadata deeper than evidence wire64 retains complete original output',()=>fixture(async f=>{
 const result=await prepareOwnedWorkspaceImportProjection(f.track,f.workspace,{scope:f.scope,readState:()=>f.workspace.state,isCurrent:()=>true});try{assert.deepEqual(result.tracks,projectImportedTracks([f.track],f.workspace.state));let value=result.tracks[0].deepMetadata;for(let n=0;n<100;n++)value=value.next;assert.equal(value.retained,'tail');}finally{result.release();}
},{deep:true}));

test('native source retirement at cooperative census denies constructor publication and refunds original support',()=>fixture(async f=>{
 let retired=false;await assert.rejects(prepareOwnedWorkspaceImportProjection(f.track,f.workspace,{scope:f.scope,readState:()=>f.workspace.state,isCurrent:()=>true,workQuantum:1,schedule:async({phase})=>{if(phase==='import-map-count'&&!retired){retired=true;f.owner.forgetCurrent();}}}),{name:'AbortError'});assert.equal(retired,true);assert.deepEqual(f.governor.diagnostics().used,zero);
}));

test('actual native workspace constructor waits for its derived grant and cancellation returns only its own debit',()=>fixture(async f=>{
 const before=f.governor.diagnostics().used,caller=new AbortController(),phases=[];let blocker;
 const pending=prepareOwnedWorkspaceImportProjection(f.track,f.workspace,{scope:f.scope,readState:()=>f.workspace.state,isCurrent:()=>true,signal:caller.signal,workQuantum:1,schedule:async({phase})=>{
  phases.push(phase);if(!blocker){const status=f.scope.ledger.diagnostics(),retainedBytes=status.capacity.retainedBytes-f.policy.evidence.structureReserve.retainedBytes-status.used.retainedBytes;blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,retainedBytes}});await blocker.ready;}
 }});
 const rejected=assert.rejects(pending,{name:'AbortError'});
 try{for(let n=0;n<300&&f.scope.ledger.diagnostics().waiting===0;n++)await Promise.resolve();assert.ok(blocker);assert.ok(f.scope.ledger.diagnostics().waiting>0);assert.equal(phases.includes('import-constructor-admitted'),false);caller.abort();await rejected;}
 finally{caller.abort();await pending.catch(()=>{});if(blocker){blocker.release();blocker.finish();}}
 assert.deepEqual(f.governor.diagnostics().used,before);
}));
