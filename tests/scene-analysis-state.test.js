import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {hasPendingWorkingDraft,currentSceneAnalyses,sceneAnalyses} from '../shared/scene-analysis-state.js';
import {displayedGuideComplexes} from '../shared/guide-presentation.js';
import {resultLayers} from '../shared/result-layers.js';

test('private inspected scene alias cannot cross actor or authentication-session lifetime',async()=>{
 const state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'fixture',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}}),result={selected:[{id:'private-guide',position:20,sequence:state.sequence.slice(20,40),strand:'+'}]},manifest=finishAnalysisRun(await createAnalysisRun({module:'population-crispr',input:{sequence:state.sequence},state,workspaceId:'A'}),'completed',{output:result}),session={phase:'verified',userId:'u'},activeAnalysis={manifest,result,actorId:'u',actorSession:session},shared={manifest:{...manifest,id:'shared-run'},result:{selected:[]}},document={...state,analyses:[shared]};
 assert.equal(sceneAnalyses(document,{activeAnalysis,workspaceId:'A',actorId:'u',actorSession:session})[0].result,result);
 for(const owner of [{actorId:'other',actorSession:{phase:'verified',userId:'other'}},{actorId:'u',actorSession:{phase:'verified',userId:'u'}},{actorId:null,actorSession:{phase:'pending',userId:null}}])assert.deepEqual(sceneAnalyses(document,{activeAnalysis,workspaceId:'A',...owner}),[shared]);
});

test('pending native DNA immediately suppresses saved complexes before ack while preserving runs and measured evidence',async()=>{
  const state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'fixture',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[{id:'measured',kind:'genes',features:[{id:'gene',start:0,end:90}]}]}});
  const result={selected:[{id:'g1',position:20,sequence:state.sequence.slice(20,40),strand:'+',chrom:'fixture'}]};
  const manifest=finishAnalysisRun(await createAnalysisRun({module:'population-crispr',input:{sequence:state.sequence},state,workspaceId:'A'}),'completed',{output:result});
  state.analyses=[{manifest,result}];const work={id:'A',state},before=structuredClone(work);
  const draft={owner:'A',genome:state.genome,chrom:state.chrom,start:0,sequence:'T'+state.sequence.slice(1)};
  const project=(draft,historyIndex=null)=>({...state,analyses:currentSceneAnalyses(state.analyses,state,{draftPending:hasPendingWorkingDraft(draft,work),historyIndex})});
  assert.equal(displayedGuideComplexes(project(null),0,96).displayed.length,1);
  const pending=project(draft);assert.equal(displayedGuideComplexes(pending,0,96).displayed.length,0);
  assert.equal(pending.tracks,state.tracks);assert.equal(state.analyses.length,1);assert.deepEqual(work,before);
  assert.equal(displayedGuideComplexes(project({...draft,status:'failed'}),0,96).displayed.length,0);
  assert.equal(displayedGuideComplexes(project({...draft,sequence:state.sequence}),0,96).displayed.length,1);
  for(const different of [{owner:'B'},{chrom:'other'},{genome:'other'},{start:10}])assert.equal(displayedGuideComplexes(project({...draft,...different}),0,96).displayed.length,1);
  assert.equal(displayedGuideComplexes(project(draft,0),0,96).displayed.length,1,'historical snapshot ignores live unpublished draft');
  const acknowledged=applyAction(state,{id:'edit',type:'edit',payload:{start:0,end:1,sequence:'T'}});
  assert.equal(currentSceneAnalyses(state.analyses,acknowledged).length,0,'acknowledgment does not resurrect now-stale run');
});

test('replay ignores a later live inspected run even when DNA and revision match',async()=>{
  const state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'fixture',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
  const result={selected:[{id:'future-guide',position:20,sequence:state.sequence.slice(20,40),strand:'+'}]};
  const manifest=finishAnalysisRun(await createAnalysisRun({module:'population-crispr',input:{sequence:state.sequence},state,workspaceId:'A'}),'completed',{output:result});
  const activeAnalysis={manifest,result};
  assert.equal(sceneAnalyses(state,{activeAnalysis,workspaceId:'A'}).length,1);
  assert.deepEqual(sceneAnalyses(state,{activeAnalysis,workspaceId:'B'}),[]);
  assert.deepEqual(sceneAnalyses(state,{activeAnalysis,workspaceId:'A',historyIndex:0}),[]);
  const historical={manifest:{...manifest,id:'historical-run'},result:{selected:[{...result.selected[0],id:'past-guide'}]}};
  const records=sceneAnalyses({...state,analyses:[historical]},{activeAnalysis,workspaceId:'A',historyIndex:2,draftPending:true});
  assert.deepEqual(records,[historical]);assert.equal(records[0].result.selected[0].id,'past-guide');
});

test('specialized complexes share confirmed scientific-output eligibility with typed result layers',async()=>{
  const state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'fixture',start:0,sequence:'A'.repeat(96),source:'SIMULATED',tracks:[]}});
  const selected=[{id:'g',position:20,guideInterval:{start:20,end:40},pamInterval:{start:40,end:43},pam:'AAA',sequence:'A'.repeat(20),strand:'+',chrom:'fixture'}];
  const manifest=await createAnalysisRun({module:'crispr',input:{sequence:state.sequence},state,workspaceId:'A'});
  for(const [status,result] of [
    ...['failed','unknown','running','cancelled','queued'].map(status=>[status,{selected}]),
    ['completed',{selected,feasible:false}],
    ...['failed','cancelled','unknown','running','queued'].map(status=>['completed',{selected,status}]),
  ]) {
    const record={manifest:{...manifest,status},result},before=structuredClone(record);
    assert.equal(currentSceneAnalyses([record],state).length,0,`${status}/${result.status}`);
    assert.equal(resultLayers(record,state).length,0);
    assert.equal(displayedGuideComplexes({...state,analyses:currentSceneAnalyses([record],state)},0,96).displayed.length,0);
    assert.deepEqual(record,before);
  }
  for(const status of [undefined,'completed','optimal','feasible','ready','success','succeeded','complete']) {
    const record={manifest:{...manifest,status:'completed'},result:{selected,...(status?{status}:{})}};
    assert.equal(currentSceneAnalyses([record],state).length,1);
    assert.equal(displayedGuideComplexes({...state,analyses:currentSceneAnalyses([record],state)},0,96).displayed.length,1);
    assert.ok(resultLayers(record,state).length>0);
  }
});
